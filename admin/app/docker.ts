import { request } from 'node:http'

export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

const domain = process.env.PLESKITO_DOMAIN
function publicName(name: string) {
  return /^[a-z](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(name) && name !== 'admin'
}

const label = 'pleskito.role'
const prefix = '/pleskito-app-'
type Container = {
  Id: string
  Names: string[]
  Labels: Record<string, string>
  Image: string
  State: string
  Status: string
  Ports: {
    IP?: string
    PublicPort?: number
    PrivatePort: number
    Type: string
  }[]
}

async function engine(path: string, method = 'GET', body?: object) {
  return new Promise<Buffer>((resolve, reject) => {
    const req = request(
      {
        socketPath: '/var/run/docker.sock',
        path,
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => {
          if ((size += chunk.length) > 8388608)
            res.destroy(new Problem('Antwort von Docker zu gross.', 502))
          else chunks.push(chunk)
        })
        let size = 0
        res.on('error', reject)
        res.on('end', () => {
          const data = Buffer.concat(chunks)
          const code = res.statusCode || 500
          if (code < 300 || code === 304) return resolve(data)
          let message = ''
          try {
            message = JSON.parse(data.toString()).message
          } catch {}
          reject(
            new Problem(
              String(message || 'Docker-Fehler ' + code).slice(0, 500),
              code,
            ),
          )
        })
      },
    )
    req.on('error', reject)
    req.setTimeout(55000, () =>
      req.destroy(new Problem('Docker antwortet nicht.', 504)),
    )
    req.end(body && JSON.stringify(body))
  })
}

export async function list() {
  const data: Container[] = JSON.parse(
    (await engine('/containers/json?all=1')).toString(),
  )
  return data.flatMap((c) => {
    const name = c.Names.find((n) => n.startsWith(prefix))
    if (!name || c.Labels?.[label] !== 'app') return []
    const shortName = name.slice(prefix.length)
    const host =
      domain &&
      publicName(shortName) &&
      c.Labels['pleskito.public-host'] === shortName + '.' + domain
        ? shortName + '.' + domain
        : null
    const port = c.Ports.find((p) => p.IP === '127.0.0.1' && p.Type === 'tcp')
    return [
      {
        id: c.Id,
        name: shortName,
        host,
        image: c.Image,
        state: c.State,
        status: c.Status,
        port: port?.PublicPort,
        internal: port?.PrivatePort,
      },
    ]
  })
}

function decodeLogs(data: Buffer) {
  // Docker multiplexes stdout and stderr with an 8-byte header for non-TTY containers.
  const parts = []
  for (let i = 0; i < data.length;) {
    if (i + 8 > data.length)
      throw new Problem('Unvollständige Docker-Logs.', 502)
    const length = data.readUInt32BE(i + 4)
    i += 8
    if (i + length > data.length)
      throw new Problem('Ungültiges Logformat.', 502)
    parts.push(data.subarray(i, i + length))
    i += length
  }
  return Buffer.concat(parts).toString()
}

export async function execute(input: Record<string, unknown>) {
  const { action, id, name, image, port } = input
  if (action === 'create') {
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(name))
      throw new Problem(
        'Name mit Kleinbuchstaben beginnen, danach Ziffern und Bindestriche erlaubt.',
      )
    if (
      typeof image !== 'string' ||
      image.length > 255 ||
      !/^(?:(?:ghcr\.io|docker\.io)\/)?(?:[a-z0-9]+(?:[_-][a-z0-9]+)*\/)*[a-z0-9]+(?:[_-][a-z0-9]+)*(?::[\w][\w.-]{0,127})?$/.test(
        image,
      )
    )
      throw new Problem(
        'Bitte ein Image von Docker Hub oder ghcr.io mit optionalem Tag angeben.',
      )
    if (
      typeof port !== 'number' ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    )
      throw new Problem('Container-Port muss zwischen 1 und 65535 liegen.')
    if ((await list()).some((c) => c.name === name))
      throw new Problem('Name bereits vergeben.', 409)
    const publish = input.visibility === 'public'
    if (
      input.visibility !== undefined &&
      !publish &&
      input.visibility !== 'internal'
    )
      throw new Problem('Ungültige Sichtbarkeit.')
    if (publish && (!domain || !publicName(name)))
      throw new Problem(
        'Basisdomain fehlt, Name endet mit Bindestrich oder admin ist reserviert.',
      )
    const [repo, tag = 'latest'] = image.split(':')
    const query = new URLSearchParams({ fromImage: repo, tag })
    const pull = await engine('/images/create?' + query, 'POST')
    for (const line of pull.toString().trim().split('\n')) {
      const event = JSON.parse(line)
      if (event.error || event.errorDetail)
        throw new Problem(event.error || event.errorDetail.message, 502)
    }
    const tcp = port + '/tcp'
    const created = await engine(
      '/containers/create?name=' + prefix.slice(1) + name,
      'POST',
      {
        Image: repo + ':' + tag,
        Labels: {
          [label]: 'app',
          'pleskito.public-host': publish ? name + '.' + domain : '',
        },
        ExposedPorts: { [tcp]: {} },
        HostConfig: {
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
    await engine(
      '/containers/' + JSON.parse(created.toString()).Id + '/start',
      'POST',
    )
    return {}
  }
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id))
    throw new Problem('Ungültige Container-ID.')
  const app = (await list()).find((c) => c.id === id)
  if (!app) throw new Problem('Keine verwaltete App mit dieser ID.', 404)
  const path = '/containers/' + id
  switch (action) {
    case 'logs':
      return {
        logs: decodeLogs(
          await engine(path + '/logs?stdout=1&stderr=1&tail=200&timestamps=1'),
        ),
      }
    case 'start':
    case 'stop':
      await engine(path + '/' + action, 'POST')
      break
    case 'delete':
      if (!['created', 'exited', 'dead'].includes(app.state))
        throw new Problem('App zuerst stoppen.', 409)
      await engine(path, 'DELETE')
      break
    default:
      throw new Problem('Unbekannte Aktion.')
  }
  return {}
}
