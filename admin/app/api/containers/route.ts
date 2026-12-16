import { execute, list, Problem } from '../../docker'

function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

async function handle(req: Request) {
  const host = req.headers.get('host')
  if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host))
    return reply({ error: 'SSH-Tunnel verwenden.' }, 403)
  try {
    if (req.method === 'GET') return reply(await list())
    if (
      req.headers.get('origin') !== 'http://' + host ||
      req.headers.get('content-type') !== 'application/json'
    )
      return reply({ error: 'Zugriff verweigert.' }, 403)
    const input = await req.json().catch(() => null)
    if (!input || typeof input !== 'object')
      return reply({ error: 'Ungültige Anfrage.' }, 400)
    return reply(await execute(input))
  } catch (error) {
    if (error instanceof Problem)
      return reply({ error: error.message }, error.status)
    return reply(
      { error: 'Docker nicht erreichbar. Socket und Berechtigungen prüfen.' },
      502,
    )
  }
}
export { handle as GET, handle as POST }
