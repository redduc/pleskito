import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, get } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { TOTP } from 'otpauth'
import { randomBytes } from 'node:crypto'
import { Client } from 'pg'
import { readFileSync } from 'node:fs'

test(
  'Private administration, provisioning and version changes',
  { skip: process.env.PLESKITO_TEST !== '1' },
  async (t) => {
    assert.equal(process.env.PGHOST, '127.0.0.1')
    const rows = new Map()
    const add = (name, config) => {
      const Id = randomBytes(32).toString('hex')
      rows.set(Id, {
        Id,
        Names: ['/' + name],
        Config: config,
        Labels: config.Labels,
        Image: config.Image,
        State: 'created',
        Ports: [],
      })
      return Id
    }
    const old = add('pleskito-app-legacy', {
      Image: 'nginx:alpine',
      Labels: { 'pleskito.role': 'app' },
    })
    rows.get(old).State = 'running'
    rows.get(old).Ports = [
      { IP: '127.0.0.1', PublicPort: 32123, PrivatePort: 80, Type: 'tcp' },
    ]
    let port = 32421
    const engine = createServer(async (req, res) => {
      const url = new URL(req.url, 'http://localhost')
      let body = ''
      for await (const chunk of req) body += chunk
      const json = (value) => res.end(JSON.stringify(value))
      if (url.pathname === '/containers/json') return json([...rows.values()])
      if (url.pathname === '/images/create') return json({ status: 'done' })
      if (url.pathname === '/containers/create')
        return json({ Id: add(url.searchParams.get('name'), JSON.parse(body)) })
      const [, base, id, action] = url.pathname.split('/')
      const row = rows.get(id)
      if (!row) {
        res.statusCode = 404
        return json({ message: 'missing' })
      }
      if (action === 'json')
        return json({
          ...row,
          State: { Running: row.State === 'running' && row.Image !== 'broken' },
        })
      if (action === 'start') {
        row.State = 'running'
        row.Ports = [
          { IP: '127.0.0.1', PublicPort: port++, PrivatePort: 80, Type: 'tcp' },
        ]
      }
      if (action === 'stop') row.State = 'exited'
      if (action === 'rename') row.Names = ['/' + url.searchParams.get('name')]
      if (action === 'logs')
        return res.end(Buffer.from([1, 0, 0, 0, 0, 0, 0, 2, 111, 107]))
      if (req.method === 'DELETE') rows.delete(id)
      return res.end()
    })
    engine.listen(0, '127.0.0.1')
    await once(engine, 'listening')
    const app = spawn(
      process.execPath,
      [
        '--require',
        './tests/mock-socket.cjs',
        'node_modules/next/dist/bin/next',
        'start',
        '-H',
        '127.0.0.1',
        '-p',
        '0',
      ],
      {
        env: {
          ...process.env,
          PLESKITO_DOMAIN: 'example.org',
          MOCK_PORT: String(engine.address().port),
        },
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    )
    t.after(() => {
      app.kill()
      engine.close()
    })
    let url
    for await (const chunk of app.stdout.iterator({ destroyOnReturn: false })) {
      url = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
      if (url) break
    }
    assert.ok(url)
    await delay(500)
    let cookie = ''
    const post = async (path, data, status = 200, origin = url) => {
      const r = await fetch(url + '/api/' + path, {
        method: 'POST',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify(data),
      })
      const value = await r.json()
      assert.equal(r.status, status, JSON.stringify(value.error))
      if (r.headers.has('set-cookie'))
        cookie = r.headers.get('set-cookie').split(';')[0]
      return value
    }
    const auth = (data, status) => post('auth', data, status)
    const run = (action, fields = {}, status) =>
      post('containers', { action, ...fields }, status)
    const list = async () =>
      await (
        await fetch(url + '/api/containers', { headers: { cookie } })
      ).json()
    const lookup = (host = 'test.example.org', path = 'routing') =>
      new Promise((resolve, reject) =>
        get(
          url + '/api/' + path,
          { headers: { Host: 'localhost', 'X-Pleskito-Host': host } },
          (r) => {
            r.resume()
            resolve([r.statusCode, r.headers['x-pleskito-port']])
          },
        ).on('error', reject),
      )
    assert.equal((await fetch(url + '/api/containers')).status, 401)
    assert.equal((await fetch(url + '/api/metrics')).status, 401)
    assert.deepEqual(await lookup('', 'ready'), [403, undefined])
    const { secret, ticket } = await auth({ action: 'begin' })
    const password = randomBytes(16).toString('hex')
    const code = new TOTP({ secret }).generate()
    const { recovery } = await auth({
      action: 'enroll',
      password,
      code,
      ticket,
    })
    assert.equal(recovery.length, 8)
    assert.deepEqual(await lookup('', 'ready'), [204, undefined])
    assert.equal((await list())[0].name, 'legacy')
    await auth({ action: 'logout' })
    await auth({ action: 'login', password, code }, 401)
    await auth({ action: 'login', password, code: recovery[0] })
    await auth({ action: 'logout' })
    await auth({ action: 'login', password, code: recovery[0] }, 401)
    await auth({ action: 'login', password, code: recovery[1] })
    await post('containers', { action: 'stop' }, 403, 'https://other.test')
    const data = {
      name: 'test',
      image: 'nginx:alpine',
      port: 80,
      volume: '/app/data',
      database: true,
      env: 'MODE=demo',
      secrets: 'TOKEN=secret-text',
      visibility: 'public',
    }
    await run('create', { ...data, name: 'admin' }, 400)
    await run('create', { ...data, env: 'DATABASE_URL=x' }, 400)
    await run('create', data)
    const target = () =>
      [...rows.values()].find((r) => r.Names[0] === '/pleskito-app-test')
    const current = target()
    const vars = current.Config.Env
    assert.ok(vars.includes('TOKEN=secret-text'))
    const databaseUrl = vars
      .find((v) => v.startsWith('DATABASE_URL='))
      .slice(13)
    const db = new Client({
      connectionString: databaseUrl.replace(
        'pleskito-db:15432',
        '127.0.0.1:' + process.env.PGPORT,
      ),
    })
    await db.connect()
    await db.query('CREATE TABLE sample(id integer)')
    await db.end()
    const forbidden = new Client({
      connectionString: databaseUrl
        .replace('pleskito-db:15432', '127.0.0.1:' + process.env.PGPORT)
        .replace(/\/pl_[a-f0-9]+$/, '/pleskito'),
    })
    await assert.rejects(forbidden.connect(), { code: '28000' })
    await forbidden.end()
    const apps = await list()
    assert.ok(!JSON.stringify(apps).includes('secret-text'))
    const { id } = apps.find((r) => r.name === 'test')
    const mgr = new Client({
      user: 'pleskito_mgr',
      database: 'pleskito',
      password: readFileSync(process.env.PLESKITO_KEYS + '/pg', 'utf8').trim(),
    })
    await mgr.connect()
    const stored = await mgr.query(
      'SELECT config,db_secret FROM apps WHERE id=$1',
      [id],
    )
    assert.ok(!JSON.stringify(stored.rows).includes('secret-text'))
    await mgr.end()
    assert.deepEqual(await lookup(), [204, '32421'])
    assert.deepEqual(await lookup('legacy.example.org'), [403, undefined])
    assert.equal((await run('logs', { id })).logs, 'ok')
    await run('delete', { id }, 409)
    const update = { ...data, id, image: 'nginx:latest', secrets: '' }
    await run('redeploy', update)
    assert.equal(target().Image, 'nginx:latest')
    assert.deepEqual(target().Config.Env, vars)
    assert.deepEqual(
      target().Config.HostConfig.Binds,
      current.Config.HostConfig.Binds,
    )
    await run('rollback', { id })
    assert.equal(target().Id, current.Id)
    await run('redeploy', { ...update, image: 'broken' }, 502)
    assert.equal(target().Id, current.Id)
    assert.equal(target().State, 'running')
    await run('stop', { id })
    assert.deepEqual(await lookup(), [403, undefined])
    await run('start', { id })
    await run('stop', { id })
    await run('delete', { id })
    assert.equal((await list()).length, 1)
  },
)
