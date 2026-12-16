'use client'
import { useState } from 'react'

export default function Login({ setup }: { setup: boolean }) {
  const [ticket, setTicket] = useState<{ secret: string; ticket: string }>()
  const [codes, setCodes] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(fields?: FormData) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: !setup ? 'login' : fields ? 'enroll' : 'begin',
          ticket: ticket?.ticket,
          password: fields?.get('password'),
          code: fields?.get('code'),
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      if (data.secret) setTicket(data)
      else if (data.recovery?.length) {
        setCodes(data.recovery)
        setTicket(undefined)
      } else window.location.reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <header>
        <strong>◫ Pleskito</strong>
        <span>Administration</span>
      </header>
      <h1>
        {codes.length
          ? 'Wiederherstellung'
          : setup
            ? 'Konto einrichten'
            : 'Anmelden'}
      </h1>
      {codes.length ? (
        <article>
          <p>
            Diese Einmalcodes werden nur jetzt angezeigt. Speichere sie getrennt
            vom Passwort. Jeder ersetzt bei der Anmeldung einmal den zweiten
            Faktor.
          </p>
          <pre>{codes.join('\n')}</pre>
          <button className="primary" onClick={() => window.location.reload()}>
            Codes gesichert · Weiter
          </button>
        </article>
      ) : setup && !ticket ? (
        <article>
          <p>
            Richte das Administratorkonto über den SSH-Tunnel ein. Du benötigst
            eine Authenticator-App. Anschliessend ist die Anmeldung auch unter
            der HTTPS-Basisdomain verfügbar.
          </p>
          <button disabled={busy} className="primary" onClick={() => submit()}>
            Einrichtung starten
          </button>
        </article>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit(new FormData(e.currentTarget))
          }}
        >
          {ticket && (
            <>
              <p>
                In der Authenticator-App einen zeitbasierten Schlüssel für
                Pleskito hinzufügen. Der Einrichtungsschritt ist zehn Minuten
                gültig.
              </p>
              <code>{ticket.secret}</code>
            </>
          )}
          <label>
            {setup ? 'Neues Passwort · mindestens 14 Zeichen' : 'Passwort'}
            <input
              type="password"
              name="password"
              required
              minLength={14}
              maxLength={256}
              autoComplete={setup ? 'new-password' : 'current-password'}
            />
          </label>
          <label>
            {setup
              ? 'Sechsstelliger Code'
              : 'Authenticator- oder Wiederherstellungscode'}
            <input
              name="code"
              autoComplete="one-time-code"
              required
              maxLength={24}
            />
          </label>
          <button disabled={busy} className="primary">
            {setup ? 'Konto aktivieren' : 'Anmelden'}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  )
}
