import type { NextRequest } from 'next/server'
import { auth, reply } from '../../access'
async function handle(req: NextRequest) {
  try {
    return await auth(req)
  } catch {
    return reply({ error: 'Anmeldung momentan nicht verfügbar.' }, 503)
  }
}
export { handle as GET, handle as POST }
