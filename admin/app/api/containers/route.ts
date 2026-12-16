import type { NextRequest } from 'next/server'
import { context, active, reply } from '../../access'
import { inventory, execute } from '../../apps'
import { Problem } from '../../docker'
async function handle(req: NextRequest) {
  const ctx = context(req)
  if (!ctx) return reply({ error: 'Zugriff verweigert.' }, 403)
  try {
    if (!(await active(ctx.token)))
      return reply({ error: 'Bitte anmelden.' }, 401)
    if (req.method === 'GET') return reply(await inventory())
    const input = await req.json().catch(() => null)
    if (!input || typeof input !== 'object')
      return reply({ error: 'Ungültige Anfrage.' }, 400)
    return reply(await execute(input))
  } catch (e) {
    if (e instanceof Problem) return reply({ error: e.message }, e.status)
    console.error('Pleskito operation failed', (e as { code?: string })?.code)
    return reply({ error: 'Docker oder PostgreSQL prüfen.' }, 502)
  }
}
export { handle as GET, handle as POST }
