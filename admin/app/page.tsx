import { cookies, headers } from 'next/headers'
import { createHash } from 'node:crypto'
import { active, configured } from './access'
import Dashboard from './dashboard'
import Login from './login'

export default async function Home() {
  const host = (await headers()).get('host') || ''
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
  const cookie = (await cookies()).get(
    local ? 'pleskitoLocal' : '__Host-pleskito',
  )
  if (!local && host !== process.env.PLESKITO_DOMAIN)
    return <main>Unbekannte Adresse.</main>
  try {
    if (
      cookie &&
      (await active(createHash('sha256').update(cookie.value).digest('hex')))
    )
      return <Dashboard local={local} />
    return <Login setup={local && !(await configured())} />
  } catch {
    return <main>Pleskito · Verwaltungsdatenbank nicht erreichbar.</main>
  }
}
