import { readFile } from 'node:fs/promises'
import type { NextRequest } from 'next/server'
import { context, active, reply } from '../../access'

export async function GET(req: NextRequest) {
  const ctx = context(req)
  if (!ctx) return reply({ error: 'Zugriff verweigert.' }, 403)
  try {
    if (!(await active(ctx.token)))
      return reply({ error: 'Bitte anmelden.' }, 401)
    const data = JSON.parse(await readFile('/run/metrics/metrics.json', 'utf8'))
    delete data.boot
    delete data.net
    delete data.ticks
    return reply(data)
  } catch {
    return reply({ error: 'Messdaten fehlen.' }, 503)
  }
}
