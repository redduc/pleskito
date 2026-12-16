import { createHash, randomBytes, argon2, timingSafeEqual } from 'node:crypto'
import { TOTP, Secret } from 'otpauth'
import { db, locked, open, seal } from './store'
import { NextResponse, type NextRequest } from 'next/server'

function hash(value: string) {
  return createHash('sha256').update(value).digest('hex')
}
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    argon2(
      'argon2id',
      {
        message: password,
        nonce: Buffer.from(salt, 'hex'),
        memory: 65536,
        passes: 3,
        parallelism: 1,
        tagLength: 32,
      },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  )
}
export function reply(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}
export function context(req: NextRequest) {
  const host = req.headers.get('host') || ''
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
  if (
    !local &&
    !(
      host === process.env.PLESKITO_DOMAIN &&
      req.headers.get('x-forwarded-proto') === 'https'
    )
  )
    return
  if (
    req.method !== 'GET' &&
    (req.headers.get('origin') !== (local ? 'http://' : 'https://') + host ||
      req.headers.get('content-type') !== 'application/json')
  )
    return
  const cookie = local ? 'pleskitoLocal' : '__Host-pleskito'
  const token = hash(req.cookies.get(cookie)?.value || '')
  return { local, cookie, token }
}
export async function active(token: string) {
  return (
    (
      await (
        await db()
      ).query('SELECT 1 FROM sessions WHERE digest=$1 AND expires>now()', [
        token,
      ])
    ).rowCount === 1
  )
}
export async function configured() {
  return (
    (await (await db()).query('SELECT id FROM administrator')).rowCount === 1
  )
}
export async function auth(req: NextRequest) {
  const ctx = context(req)
  if (!ctx) return reply({ error: 'Zugriff verweigert.' }, 403)
  const { local, token, cookie } = ctx
  if (req.method === 'GET')
    return reply({
      authenticated: await active(token),
      setup: local && !(await configured()),
    })
  const data = await req.json().catch(() => null)
  const invalid = () =>
    reply(
      { error: 'Anmeldung fehlgeschlagen. Passwort und neuen Code prüfen.' },
      401,
    )
  if (!data) return invalid()
  const options = {
    httpOnly: true,
    secure: !local,
    sameSite: 'strict' as const,
    path: '/',
  }
  if (data.action === 'logout') {
    await (await db()).query('DELETE FROM sessions WHERE digest=$1', [token])
    const result = reply({})
    result.cookies.set(cookie, '', { ...options, maxAge: 0 })
    return result
  }
  return locked('auth', async (c) => {
    const account = (await c.query('SELECT * FROM administrator')).rows[0]
    if (!account && !local) return invalid()
    if (!account && data.action === 'begin') {
      const secret = new Secret({ size: 20 }).base32
      return reply({
        secret,
        ticket: seal(
          JSON.stringify({ secret, expires: Date.now() + 600000 }),
          'setup',
        ),
      })
    }
    const source = local ? 'local' : req.headers.get('x-real-ip') || 'remote'
    await c.query(
      "DELETE FROM attempts WHERE since < now()-interval '10 minutes'",
    )
    const count = (
      await c.query(
        'INSERT INTO attempts VALUES($1,now(),1) ON CONFLICT(source) DO UPDATE SET failures=attempts.failures+1 RETURNING failures',
        [source],
      )
    ).rows[0].failures
    if (count > 6)
      return reply(
        { error: 'Zu viele Versuche. In zehn Minuten erneut versuchen.' },
        429,
      )
    const { password, code } = data
    if (
      typeof password !== 'string' ||
      password.length > 256 ||
      typeof code !== 'string' ||
      code.length > 64
    )
      return invalid()
    let recovery: string[] = []
    if (!account) {
      if (data.action !== 'enroll' || password.length < 14) return invalid()
      let ticket
      try {
        ticket = JSON.parse(open(data.ticket, 'setup'))
      } catch {
        return invalid()
      }
      if (ticket.expires < Date.now()) return invalid()
      const otp = new TOTP({ secret: ticket.secret })
      const timestamp = Date.now()
      const delta = otp.validate({ token: code, window: 1, timestamp })
      if (delta === null) return invalid()
      const salt = randomBytes(16).toString('hex')
      recovery = Array.from({ length: 8 }, () =>
        randomBytes(12).toString('hex'),
      )
      await c.query('INSERT INTO administrator VALUES(1,$1,$2,$3,$4,$5)', [
        salt,
        (await derive(password, salt)).toString('hex'),
        seal(ticket.secret, 'totp'),
        Math.floor(timestamp / 30000) + delta,
        recovery.map(hash),
      ])
    } else {
      if (
        data.action !== 'login' ||
        !timingSafeEqual(
          await derive(password, account.salt),
          Buffer.from(account.digest, 'hex'),
        )
      )
        return invalid()
      const otp = new TOTP({ secret: open(account.factor, 'totp') })
      const timestamp = Date.now()
      const delta = otp.validate({ token: code, window: 1, timestamp })
      const step = Math.floor(timestamp / 30000) + (delta ?? 0)
      if (delta !== null && step > Number(account.last_step))
        await c.query('UPDATE administrator SET last_step=$1', [step])
      else if (account.recovery.includes(hash(code)))
        await c.query(
          'UPDATE administrator SET recovery=array_remove(recovery,$1)',
          [hash(code)],
        )
      else return invalid()
    }
    await c.query('DELETE FROM attempts WHERE source=$1', [source])
    await c.query('DELETE FROM sessions WHERE expires<=now() OR digest=$1', [
      token,
    ])
    const session = randomBytes(32).toString('hex')
    await c.query("INSERT INTO sessions VALUES($1,now()+interval '8 hours')", [
      hash(session),
    ])
    const result = reply({ recovery })
    result.cookies.set(cookie, session, { ...options, maxAge: 28800 })
    return result
  })
}
