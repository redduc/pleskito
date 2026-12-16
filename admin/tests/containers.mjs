// Run with node --test tests/containers.mjs after npm run build. No real Docker access.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'

test('Container API through Next.js', async (t) => {
  const id = 'a'.repeat(64)
  const admin = 'b'.repeat(64)
  let state, config
  const engine = createServer(async (req, res) => {
    const path = req.url
    let body = ''
    for await (const chunk of req) body += chunk
    if (path === '/containers/json?all=1')
      return res.end(
        JSON.stringify([
          {
            Id: admin,
            Names: ['/pleskito-app-private'],
            Labels: { 'pleskito.role': 'admin' },
          },
          ...(state
            ? [
                {
                  Id: id,
                  Names: ['/pleskito-app-test'],
                  Labels: config.Labels,
                  State: state,
                  Ports: [],
                },
              ]
            : []),
        ]),
      )
    if (path.startsWith('/images/create?'))
      return res.end(
        path.includes('missing')
          ? '{"error":"pull failed"}'
          : '{"status":"done"}\n',
      )
    if (path === '/containers/create?name=pleskito-app-test') {
      config = JSON.parse(body)
      state = 'created'
      return res.end(JSON.stringify({ Id: id }))
    }
    const base = '/containers/' + id
    if (path === base + '/start') state = 'running'
    else if (path === base + '/stop') state = 'exited'
    else if (path === base && req.method === 'DELETE') state = undefined
    else if (path.startsWith(base + '/logs?'))
      return res.end(Buffer.from([1, 0, 0, 0, 0, 0, 0, 2, 111, 107]))
    else res.statusCode = 400
    res.end()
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
      env: { ...process.env, MOCK_PORT: String(engine.address().port) },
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
  const endpoint = url + '/api/containers'
  const post = (action, fields = {}, origin = url) =>
    fetch(endpoint, {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action, ...fields }),
    })
  const list = async () => (await fetch(endpoint)).json()
  assert.deepEqual(await list(), [])
  assert.equal((await post('stop', { id: admin })).status, 404)
  assert.equal((await post('start', {}, 'https://example.org')).status, 403)
  const appData = { name: 'test', image: 'nginx:alpine', port: 80 }
  assert.equal(
    (await post('create', { ...appData, image: 'localhost:5000/app' })).status,
    400,
  )
  assert.equal(
    (await post('create', { ...appData, image: 'missing' })).status,
    502,
  )
  assert.equal((await post('create', appData)).status, 200)
  assert.equal(config.HostConfig.PortBindings['80/tcp'][0].HostIp, '127.0.0.1')
  assert.equal((await list())[0].state, 'running')
  assert.equal((await post('delete')).status, 409)
  assert.equal((await (await post('logs')).json()).logs, 'ok')
  for (const action of ['stop', 'start', 'stop', 'delete'])
    assert.equal((await post(action)).status, 200)
  assert.deepEqual(await list(), [])
})
