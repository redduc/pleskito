'use client'

import { useEffect, useState, useRef } from 'react'
import type { list } from './docker'

type App = Awaited<ReturnType<typeof list>>[number]
const states: Record<string, string> = {
  running: 'Läuft',
  exited: 'Gestoppt',
  created: 'Erstellt',
  restarting: 'Neustart',
  dead: 'Fehler',
  paused: 'Pausiert',
}
async function api(body?: object, onExpiry?: (value: number | null) => void) {
  const r = await fetch(
    '/api/containers',
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  )
  const data = await r.json().catch(() => null)
  if (!r.ok || !data)
    throw new Error(
      data?.error || 'Anfrage fehlgeschlagen. Status aktualisieren.',
    )
  const expiry = r.headers.get('X-Pleskito-Expiry')
  onExpiry?.(expiry && /^\d+$/.test(expiry) ? Number(expiry) * 1000 : null)
  return data
}

export default function Home() {
  const [expiry, setExpiry] = useState<number | null>(null)
  const scheme = expiry ? 'https' : 'http'
  const days = expiry ? Math.ceil((expiry - Date.now()) / 86400000) : 0
  const [apps, setApps] = useState<App[]>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [logs, setLogs] = useState<{ name: string; text: string }>()
  const dialog = useRef<HTMLDialogElement>(null)
  async function run(action: string, app?: App, fields?: object) {
    if (
      action === 'delete' &&
      !confirm(
        '«' +
          app?.name +
          '» und alle Daten im Container unwiderruflich löschen?',
      )
    )
      return
    setBusy(action)
    setError('')
    try {
      if (action === 'logs') {
        const data = await api({ action, id: app?.id })
        setLogs({ name: app!.name, text: data.logs })
        dialog.current?.showModal()
      } else if (fields || app) await api({ action, id: app?.id, ...fields })
    } catch (e) {
      setError((e as Error).message)
    }
    try {
      setApps(await api(undefined, setExpiry))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  useEffect(() => {
    void run('refresh')
  }, [])
  return (
    <main>
      <header>
        <strong>
          <b>◫</b> Pleskito
        </strong>
        <span>Verwaltung · SSH</span>
      </header>
      {expiry ? (
        <p className="certificate" role={days <= 30 ? 'alert' : 'status'}>
          <strong>
            HTTPS · Zertifikat {days <= 0 ? 'abgelaufen am' : 'gültig bis'}{' '}
            {new Date(expiry).toLocaleDateString('de-CH', {
              timeZone: 'Europe/Zurich',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </strong>
          {' · '}
          {days <= 30
            ? 'Jetzt manuell erneuern.'
            : 'Manuelle Erneuerung erforderlich.'}
        </p>
      ) : null}
      <section className="title">
        <div>
          <h1>Applikationen</h1>
          <p>
            {apps
              ? apps.filter((a) => a.state === 'running').length +
                ' von ' +
                apps.length +
                ' laufen'
              : 'Status unbekannt'}
          </p>
        </div>
        <button disabled={!!busy} onClick={() => run('refresh')}>
          ↻ Aktualisieren
        </button>
      </section>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void run('create', undefined, {
            name: f.get('name'),
            visibility: f.get('visibility'),
            image: f.get('image'),
            port: Number(f.get('port')),
          })
        }}
      >
        <h2>Neue Applikation</h2>
        <fieldset disabled={!!busy || !apps}>
          <label>
            Name
            <input
              required
              name="name"
              defaultValue="nginx-test"
              maxLength={40}
              pattern="[a-z][a-z0-9\-]*"
            />
          </label>
          <label>
            Image · Docker Hub oder GHCR
            <input required name="image" defaultValue="nginx:alpine" />
          </label>
          <label>
            Container-Port
            <input
              required
              type="number"
              min="1"
              max="65535"
              name="port"
              defaultValue="80"
            />
          </label>
          <label>
            Erreichbarkeit
            <select name="visibility" defaultValue="internal">
              <option value="internal">Intern</option>
              <option value="public">
                Öffentlich · {scheme.toUpperCase()}
              </option>
            </select>
          </label>
          <button className="primary">
            {busy === 'create' ? 'Image wird geladen …' : 'Erstellen & starten'}
          </button>
        </fieldset>
        <p>
          Nur vertrauenswürdige Images verwenden.{' '}
          {!expiry &&
            'HTTPS nicht bestätigt. Keine vertraulichen Daten übertragen.'}
        </p>
      </form>
      {error && <p role="alert">{error}</p>}
      {apps?.length === 0 && (
        <article>
          Noch keine Apps. Starte für den ersten Test nginx:alpine.
        </article>
      )}
      {apps?.map((a) => {
        const stopped = ['created', 'exited', 'dead'].includes(a.state)
        return (
          <article key={a.id}>
            <div>
              <h2>
                {a.name}{' '}
                <small className={a.state} title={a.status}>
                  {states[a.state] || a.state}
                </small>
              </h2>
              <code>{a.image}</code>
              <p>
                {!a.host ? (
                  'Intern'
                ) : a.state === 'running' && a.port ? (
                  <a
                    href={scheme + '://' + a.host}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {scheme}://{a.host} ↗
                  </a>
                ) : (
                  'Öffentlich · ' + a.host + ' (inaktiv)'
                )}
              </p>
              {a.port && (
                <p>
                  127.0.0.1:{a.port} → {a.internal}/tcp
                </p>
              )}
            </div>
            <div className="actions">
              <button disabled={!!busy} onClick={() => run('logs', a)}>
                Logs
              </button>
              <button
                disabled={!!busy || a.state === 'dead'}
                onClick={() => run(stopped ? 'start' : 'stop', a)}
              >
                {stopped ? 'Starten' : 'Stoppen'}
              </button>
              <button
                className="danger"
                disabled={!!busy || !stopped}
                title="Zum Löschen zuerst stoppen"
                onClick={() => run('delete', a)}
              >
                Löschen
              </button>
            </div>
          </article>
        )
      })}
      <dialog ref={dialog}>
        <section>
          <h2>{logs?.name} · letzte 200 Logzeilen</h2>
          <button onClick={() => dialog.current?.close()}>Schliessen</button>
        </section>
        <pre>{logs?.text || 'Keine Logeinträge.'}</pre>
      </dialog>
    </main>
  )
}
