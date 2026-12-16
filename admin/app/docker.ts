import { request } from 'node:http'

export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

export const domain = process.env.PLESKITO_DOMAIN
export function publicName(name: string) {
  return /^[a-z](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(name) && name !== 'admin'
}

const label = 'pleskito.role'
export const prefix = '/pleskito-app-'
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

export async function engine(path: string, method = 'GET', body?: object) {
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

export function decodeLogs(data: Buffer) {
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
