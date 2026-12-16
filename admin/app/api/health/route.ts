import { db } from '../../store'
import { list } from '../../docker'
export async function GET(req: Request) {
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.get('host') || ''))
    return new Response(null, { status: 404 })
  try {
    await (await db()).query('SELECT 1')
    await list()
    return new Response(null, { status: 204 })
  } catch {
    return new Response(null, { status: 503 })
  }
}
