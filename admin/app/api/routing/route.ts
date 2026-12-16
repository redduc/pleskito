import { list } from '../../docker'

// Nginx auth_request accepts 2xx only. Never derive the proxy port from user input.
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  const host = request.headers.get('x-pleskito-host')
  if (!host || request.headers.get('host') !== 'localhost')
    return new Response(null, { status: 403 })
  try {
    const apps = (await list()).filter(
      (app) => app.host === host && app.state === 'running',
    )
    const port = apps[0]?.port
    if (
      apps.length === 1 &&
      port &&
      Number.isInteger(port) &&
      port > 1023 &&
      port <= 65535 &&
      port !== 3000 &&
      port !== 8080
    )
      return new Response(null, {
        status: 204,
        headers: {
          'X-Pleskito-Port': String(port),
          'Cache-Control': 'no-store',
        },
      })
  } catch {
    // Fail closed when the Docker daemon is unavailable.
  }
  return new Response(null, { status: 403 })
}
