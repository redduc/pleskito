import { configured } from '../../access'
export async function GET(req: Request) {
  try {
    if (req.headers.get('host') === 'localhost' && (await configured()))
      return new Response(null, { status: 204 })
  } catch {}
  return new Response(null, { status: 403 })
}
