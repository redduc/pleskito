import { randomUUID, randomBytes } from 'node:crypto'
import type { PoolClient } from 'pg'
import {
  engine,
  list,
  decodeLogs,
  Problem,
  publicName,
  domain,
  prefix,
} from './docker'
import { db, locked, seal, open } from './store'

type Config = {
  image: string
  port: number
  visibility: 'internal' | 'public'
  volume: string
  database: boolean
  env: string[]
  secrets: Record<string, string>
}
type Saved = {
  id: string
  name: string
  config: Config
  previous: { config: Config; container: string } | null
  db_secret: string | null
  archived: boolean
}
type Runtime = Awaited<ReturnType<typeof list>>[number]
const path = (id: string) => '/containers/' + id
const inspect = async (id: string) =>
  JSON.parse((await engine(path(id) + '/json')).toString())

async function adopt(app: Runtime) {
  const details = await inspect(app.id)
  const port =
    app.internal ||
    Number(Object.keys(details.HostConfig.PortBindings || {})[0]?.split('/')[0])
  if (!port)
    throw new Problem('Port der bestehenden App ' + app.name + ' fehlt.')
  const config: Config = {
    image: details.Config.Image,
    port,
    visibility: app.host ? 'public' : 'internal',
    env: [],
    secrets: {},
    volume: '',
    database: false,
  }
  await (
    await db()
  ).query(
    'INSERT INTO apps(id,name,config) VALUES($1,$2,$3) ON CONFLICT(name) DO NOTHING',
    [randomUUID(), app.name, config],
  )
}
export async function inventory() {
  const pool = await db()
  const runtime = await list()
  const known = new Set(
    (await pool.query('SELECT name FROM apps')).rows.map((r) => r.name),
  )
  for (const app of runtime) if (!known.has(app.name)) await adopt(app)
  const records = (
    await pool.query<Saved>(
      'SELECT * FROM apps WHERE NOT archived ORDER BY name',
    )
  ).rows
  return records.map(({ id, name, config, previous }) => {
    const app = runtime.find((a) => a.name === name)
    return {
      ...config,
      id,
      name,
      secrets: Object.keys(config.secrets),
      rollback: !!previous,
      state: app?.state || 'missing',
      status: app?.status || 'Container fehlt',
      host: app?.host || null,
      hostPort: app?.port,
      internal: app?.internal,
    }
  })
}
function lines(value: unknown) {
  if (value === undefined || value === '') return []
  if (typeof value !== 'string' || value.length > 32768 || value.includes('\0'))
    throw new Problem('Ungültige Variablen.')
  return value.split(/\r?\n/).filter(Boolean)
}
function configFor(
  input: Record<string, unknown>,
  id: string,
  name: string,
  old?: Config,
): Config {
  const {
    image,
    port,
    visibility = 'internal',
    volume = '',
    database = false,
  } = input
  if (
    typeof image !== 'string' ||
    image.length > 255 ||
    !/^(?:(?:ghcr\.io|docker\.io)\/)?(?:[a-z0-9]+(?:[_-][a-z0-9]+)*\/)*[a-z0-9]+(?:[_-][a-z0-9]+)*(?::[\w][\w.-]{0,127})?$/.test(
      image,
    )
  )
    throw new Problem('Image von Docker Hub oder GHCR angeben.')
  if (
    typeof port !== 'number' ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Problem('Ungültiger Port.')
  if (visibility !== 'public' && visibility !== 'internal')
    throw new Problem('Ungültige Sichtbarkeit.')
  if (visibility === 'public' && (!publicName(name) || !domain))
    throw new Problem('Ungültige oder reservierte Subdomain.')
  if (
    typeof volume !== 'string' ||
    volume.length > 240 ||
    (volume &&
      (!/^([/][a-zA-Z0-9_.-]+)+$/.test(volume) ||
        volume.split('/').some((v) => v === '..' || v === '.')))
  )
    throw new Problem('Absoluten Mount-Pfad wie /app/data verwenden.')
  if (typeof database !== 'boolean')
    throw new Problem('Datenbankoption ungültig.')
  const env = lines(input.env)
  const secrets = { ...old?.secrets }
  const seen = new Set<string>()
  for (const line of [...env, ...lines(input.secrets)]) {
    const key = line.split('=')[0]
    if (
      !/^[A-Za-z_][A-Za-z_0-9]*=/.test(line) ||
      key === 'DATABASE_URL' ||
      key === '__proto__' ||
      seen.has(key)
    )
      throw new Problem(
        'Pro Zeile ein eindeutiges NAME=WERT. DATABASE_URL ist reserviert.',
      )
    seen.add(key)
    if (env.includes(line)) {
      if (Object.hasOwn(secrets, key))
        throw new Problem('Vorhandenes Secret zuerst entfernen.')
    } else {
      const value = line.slice(key.length + 1)
      if (value) secrets[key] = seal(value, id + ':' + key)
      else delete secrets[key]
    }
  }
  return { image, port, visibility, volume, database, env, secrets }
}
async function provision(c: PoolClient, record: Saved) {
  const role = 'pl_' + record.id.replaceAll('-', '')
  if (!/^pl_[a-f0-9]{32}$/.test(role)) throw new Error()
  // Keep the generated password on retry if DDL was only partly completed.
  if (!record.db_secret) {
    record.db_secret = seal(randomBytes(32).toString('hex'), record.id + ':db')
    await c.query('UPDATE apps SET db_secret=$1 WHERE id=$2', [
      record.db_secret,
      record.id,
    ])
  }
  const password = open(record.db_secret, record.id + ':db')
  if (
    !(await c.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [role])).rowCount
  ) {
    await c.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`)
  }
  await c.query(`GRANT ${role} TO pleskito_mgr WITH SET TRUE, INHERIT FALSE`)
  if (
    !(await c.query('SELECT 1 FROM pg_database WHERE datname=$1', [role]))
      .rowCount
  )
    await c.query(`CREATE DATABASE ${role} OWNER ${role}`)
  await c.query('SET ROLE ' + role)
  try {
    await c.query('REVOKE ALL ON DATABASE ' + role + ' FROM PUBLIC')
  } finally {
    await c.query('RESET ROLE')
  }
  return 'postgresql://' + role + ':' + password + '@pleskito-db:15432/' + role
}
async function pull(image: string) {
  const [repo, tag = 'latest'] = image.split(':')
  const query = new URLSearchParams({ fromImage: repo, tag })
  const result = await engine('/images/create?' + query, 'POST')
  for (const line of result.toString().trim().split('\n')) {
    const event = JSON.parse(line)
    if (event.error || event.errorDetail)
      throw new Problem('Image konnte nicht geladen werden.', 502)
  }
}
async function candidate(c: PoolClient, r: Saved, cfg: Config) {
  await pull(cfg.image)
  const env = [
    ...cfg.env,
    ...Object.entries(cfg.secrets).map(
      ([key, value]) => key + '=' + open(value, r.id + ':' + key),
    ),
  ]
  if (cfg.database) env.push('DATABASE_URL=' + (await provision(c, r)))
  const tcp = cfg.port + '/tcp'
  const result = await engine(
    '/containers/create?name=pleskito-stage-' + randomUUID(),
    'POST',
    {
      Image: cfg.image,
      Env: env,
      Labels: {
        'pleskito.role': 'app',
        'pleskito.id': r.id,
        'pleskito.public-host':
          cfg.visibility === 'public' ? r.name + '.' + domain : '',
      },
      ExposedPorts: { [tcp]: {} },
      HostConfig: {
        Binds: cfg.volume
          ? ['/srv/pleskito/volumes/' + r.id + ':' + cfg.volume]
          : [],
        ExtraHosts: cfg.database ? ['pleskito-db:host-gateway'] : [],
        PortBindings: { [tcp]: [{ HostIp: '127.0.0.1', HostPort: '' }] },
        RestartPolicy: { Name: 'unless-stopped' },
        SecurityOpt: ['no-new-privileges:true'],
        LogConfig: {
          Type: 'json-file',
          Config: { 'max-size': '10m', 'max-file': '3' },
        },
      },
    },
  )
  return JSON.parse(result.toString()).Id as string
}
async function ready(id: string) {
  for (let i = 0; i < 30; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    const { State } = await inspect(id)
    if (
      !State.Running ||
      State.Restarting ||
      State.Health?.Status === 'unhealthy'
    )
      break
    if (State.Health?.Status === 'healthy' || (!State.Health && i >= 2)) return
  }
  throw new Problem('Startprüfung fehlgeschlagen.', 502)
}
const rename = (id: string, name: string) =>
  engine(path(id) + '/rename?name=' + name, 'POST')
const stop = (id: string) => engine(path(id) + '/stop?t=10', 'POST')
const start = (id: string) => engine(path(id) + '/start', 'POST')
async function replace(
  c: PoolClient,
  r: Saved,
  current: Runtime | undefined,
  cfg: Config,
  rollback: boolean,
) {
  const canonical = prefix.slice(1) + r.name
  const previous = r.previous
  if (rollback && !previous) throw new Problem('Kein vorheriger Stand.')
  // Pull and prepare before pausing the live version. Only the canonical name is routable.
  const next = rollback ? previous!.container : await candidate(c, r, cfg)
  const parked = 'pleskito-old-' + randomUUID()
  let moved = false,
    live = false
  try {
    if (current) {
      if (current.state !== 'exited' && current.state !== 'created')
        await stop(current.id)
      await rename(current.id, parked)
      moved = true
    }
    await start(next)
    await ready(next)
    await rename(next, canonical)
    live = true
    await c.query('UPDATE apps SET config=$1,previous=$2 WHERE id=$3', [
      cfg,
      current ? { config: r.config, container: current.id } : null,
      r.id,
    ])
  } catch {
    try {
      if (live) await rename(next, 'pleskito-old-' + randomUUID())
      if (rollback) await stop(next)
      else await engine(path(next) + '?force=1', 'DELETE')
    } catch {}
    try {
      if (moved) await rename(current!.id, canonical)
      if (current?.state === 'running') await start(current.id)
    } catch {
      throw new Problem(
        'Wiederherstellung fehlgeschlagen. Docker auf der VM prüfen.',
        502,
      )
    }
    throw new Problem(
      'Deployment fehlgeschlagen. Bisherige Konfiguration beibehalten.',
      502,
    )
  }
  if (previous && !rollback)
    await engine(path(previous.container), 'DELETE').catch(() => {})
}
export async function execute(input: Record<string, unknown>) {
  const { action, id, name } = input
  if (action === 'create') {
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(name))
      throw new Problem('Ungültiger Name.')
  } else if (
    typeof id !== 'string' ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
  )
    throw new Problem('Ungültige App-ID.')
  return locked('deployments', async (c) => {
    const runtime = await list()
    if (action === 'create') {
      const key = randomUUID()
      const cfg = configFor(input, key, name as string)
      if (
        runtime.some((a) => a.name === name) ||
        (await c.query('SELECT 1 FROM apps WHERE name=$1', [name])).rowCount
      )
        throw new Problem('Name bereits belegt oder archiviert.', 409)
      const r = (
        await c.query<Saved>(
          'INSERT INTO apps(id,name,config) VALUES($1,$2,$3) RETURNING *',
          [key, name, cfg],
        )
      ).rows[0]
      await replace(c, r, undefined, cfg, false)
      return {}
    }
    const r = (
      await c.query<Saved>('SELECT * FROM apps WHERE id=$1 AND NOT archived', [
        id,
      ])
    ).rows[0]
    if (!r) throw new Problem('App nicht gefunden.', 404)
    const app = runtime.find((a) => a.name === r.name)
    if (action === 'redeploy' || action === 'rollback') {
      const cfg =
        action === 'rollback'
          ? r.previous?.config
          : configFor(input, r.id, r.name, r.config)
      if (!cfg) throw new Problem('Kein vorheriger Stand.')
      await replace(c, r, app, cfg, action === 'rollback')
    } else if (action === 'delete') {
      if (app && !['exited', 'created', 'dead'].includes(app.state))
        throw new Problem('App zuerst stoppen.', 409)
      if (app) await engine(path(app.id), 'DELETE')
      if (r.previous)
        await engine(path(r.previous.container), 'DELETE').catch(() => {})
      await c.query('UPDATE apps SET archived=true,previous=NULL WHERE id=$1', [
        id,
      ])
    } else if (!app) throw new Problem('Container fehlt. Erneut bereitstellen.')
    else if (action === 'logs')
      return {
        logs: decodeLogs(
          await engine(
            path(app.id) + '/logs?stdout=1&stderr=1&tail=200&timestamps=1',
          ),
        ),
      }
    else if (action === 'start') await start(app.id)
    else if (action === 'stop') await stop(app.id)
    else throw new Problem('Unbekannte Aktion.')
    return {}
  })
}
