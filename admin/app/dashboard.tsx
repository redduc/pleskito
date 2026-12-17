'use client'

import { useEffect, useState, useRef } from 'react'
import { MonitorPage, navigation, useMetrics, clock } from './monitor'
import { Menu, X, LogOut, RefreshCw, Layers, Plus, Server } from 'lucide-react'
import './console.css'
import type { inventory } from './apps'

type App = Awaited<ReturnType<typeof inventory>>[number]
const states: Record<string, string> = {
  running: 'Läuft',
  exited: 'Gestoppt',
  created: 'Erstellt',
  restarting: 'Neustart',
  dead: 'Fehler',
  missing: 'Container fehlt',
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
  if (r.status === 401) window.location.reload()
  const data = await r.json().catch(() => null)
  if (!r.ok || !data)
    throw new Error(
      data?.error || 'Anfrage fehlgeschlagen. Status aktualisieren.',
    )
  const expiry = r.headers.get('X-Pleskito-Expiry')
  onExpiry?.(expiry && /^\d+$/.test(expiry) ? Number(expiry) * 1000 : null)
  return data
}

export default function Dashboard({ local }: { local: boolean }) {
  const [page, setPage] = useState(0)
  const [mobile, setMobile] = useState(false)
  const [creating, create] = useState(false)
  const monitor = useMetrics()
  const go = (next: number) => {
    setMobile(false)
    setPage(next)
    window.scrollTo(0, 0)
  }
  const [edit, setEdit] = useState<App>()
  const form = useRef<HTMLFormElement>(null)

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
      action === 'rollback' &&
      !confirm(
        'Vorherige Version und Konfiguration wiederherstellen? Datenbank und Volume bleiben unverändert.',
      )
    )
      return
    if (
      action === 'delete' &&
      !confirm(
        '«' +
          app?.name +
          '» archivieren und Container löschen? Volume und Datenbank bleiben erhalten. Der Name bleibt reserviert.',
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
      } else if (fields || app) {
        await api({ action, id: app?.id, ...fields })
        if (
          fields ||
          (edit &&
            edit.id === app?.id &&
            ['delete', 'rollback'].includes(action))
        ) {
          form.current?.reset()
          setEdit(undefined)
          create(false)
        }
      }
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
  const certificate = expiry ? (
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
  ) : null
  const m = monitor.metrics
  const synced = m && !monitor.failed && !monitor.stale
  return (
    <div className="console">
      {mobile && (
        <button
          className="shade"
          aria-label="Schliessen"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={mobile ? 'open' : ''}>
        <div className="brand">
          <Layers size={29} />
          Pleskito
          <button
            className="mobile"
            aria-label="Menü schliessen"
            onClick={() => setMobile(false)}
          >
            <X />
          </button>
        </div>
        <nav>
          {navigation.map(([label, Icon], i) => (
            <div key={label}>
              {[0, 4].includes(i) && <p>{i === 0 ? 'Verwaltung' : 'System'}</p>}
              <button
                aria-current={page === i ? 'page' : undefined}
                onClick={() => go(i)}
              >
                <Icon />
                {label}
                {i === 1 && apps && <em>{apps.length}</em>}
              </button>
            </div>
          ))}
        </nav>
        <div className="identity">
          <span>AD</span>
          <div>
            Administrator<p>{local ? 'SSH-Tunnel' : 'HTTPS'}</p>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="mobile"
            aria-label="Menü öffnen"
            onClick={() => setMobile(true)}
          >
            <Menu />
          </button>
          <div className="host">
            <Server />
            {m?.host || 'Pleskito'}
            <small className={synced ? 'running' : ''}>
              {synced ? 'Aktuell' : m ? 'Veraltet' : 'Keine Daten'}
            </small>
          </div>
          <button
            className="exit"
            aria-label="Abmelden"
            onClick={async () => {
              const r = await fetch('/api/auth', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'logout' }),
              })
              if (r.ok) window.location.reload()
              else setError('Abmeldung fehlgeschlagen.')
            }}
          >
            <LogOut />
            <span>Abmelden</span>
          </button>
        </header>
        <main>
          <section className="title">
            <div>
              <h1>{navigation[page][0]}</h1>
              <p>
                {page === 1 && apps
                  ? apps.filter((a) => a.state === 'running').length +
                    ' von ' +
                    apps.length +
                    ' laufen'
                  : m
                    ? 'Letzte Messung um ' + clock(m.time) + ' Uhr'
                    : 'Serververwaltung'}
              </p>
            </div>
            <div className="actions">
              <button
                disabled={!!busy}
                onClick={() => {
                  void monitor.refresh()
                  void run('refresh')
                }}
                aria-label="Aktualisieren"
              >
                <RefreshCw className={busy === 'refresh' ? 'spin' : ''} />
                <span>Aktualisieren</span>
              </button>
              {page <= 1 && (
                <button
                  className="primary"
                  onClick={() => {
                    go(1)
                    create(true)
                    setEdit(undefined)
                  }}
                >
                  <Plus />
                  Neue App
                </button>
              )}
            </div>
          </section>
          {monitor.stale && (
            <p role="alert">Die letzte Messung ist älter als zwei Minuten.</p>
          )}
          {monitor.failed && m && (
            <p role="alert">
              Aktualisierung fehlgeschlagen. Letzter bekannter Stand.
            </p>
          )}
          {page !== 5 && days <= 30 && certificate}
          {page === 0 &&
            m &&
            (m.disk / m.capacity > 0.85 || m.ram / m.total > 0.9) && (
              <p role="alert">
                Hohe Auslastung bei{' '}
                {m.disk / m.capacity > 0.85 ? 'Festplatte' : 'Arbeitsspeicher'}.
                Serverdetails prüfen.
              </p>
            )}
          {error && <p role="alert">{error}</p>}
          {page !== 1 && (
            <MonitorPage
              {...{ page, monitor, apps, go, expiry, certificate, local }}
            />
          )}
          <div className="appList" hidden={page !== 1}>
            {(creating || edit) && (
              <form
                ref={form}
                key={edit?.id || 'new'}
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  void run(edit ? 'redeploy' : 'create', edit, {
                    env: f.get('env'),
                    secrets: f.get('secrets'),
                    volume: f.get('volume'),
                    database: f.has('database'),
                    name: f.get('name'),
                    visibility: f.get('visibility'),
                    image: f.get('image'),
                    port: Number(f.get('port')),
                  })
                }}
              >
                <section>
                  <h2>
                    {edit ? 'Bearbeiten · ' + edit.name : 'Neue Applikation'}
                  </h2>
                  {(edit || creating) && (
                    <button
                      type="button"
                      onClick={() => {
                        setEdit(undefined)
                        create(false)
                      }}
                    >
                      Abbrechen
                    </button>
                  )}
                </section>
                <fieldset disabled={!!busy || !apps}>
                  <label>
                    Name
                    <input
                      required
                      name="name"
                      readOnly={!!edit}
                      defaultValue={edit?.name || 'nginx-test'}
                      maxLength={40}
                      pattern="[a-z][a-z0-9\-]*"
                    />
                  </label>
                  <label>
                    Image · Docker Hub oder GHCR
                    <input
                      required
                      name="image"
                      defaultValue={edit?.image || 'nginx:alpine'}
                    />
                  </label>
                  <label>
                    Container-Port
                    <input
                      required
                      type="number"
                      min="1"
                      max="65535"
                      name="port"
                      defaultValue={edit?.port || 80}
                    />
                  </label>
                  <label>
                    Erreichbarkeit
                    <select
                      name="visibility"
                      defaultValue={edit?.visibility || 'internal'}
                    >
                      <option value="internal">Intern</option>
                      <option value="public">
                        Öffentlich · {scheme.toUpperCase()}
                      </option>
                    </select>
                  </label>
                  <details className="options" open={!!edit}>
                    <summary>Variablen, Secrets und Daten</summary>
                    <div className="pairs">
                      <label>
                        Variablen · NAME=WERT pro Zeile
                        <textarea
                          rows={4}
                          name="env"
                          spellCheck={false}
                          defaultValue={edit?.env.join('\n')}
                          placeholder="NODE_ENV=production"
                        />
                      </label>
                      <label>
                        Secrets · NAME=WERT pro Zeile
                        <textarea
                          rows={4}
                          name="secrets"
                          spellCheck={false}
                          autoComplete="off"
                          placeholder="API_KEY=…"
                        />
                      </label>
                    </div>
                    {edit?.secrets.length ? (
                      <p>
                        {edit.secrets.map((k) => k + '=••••••').join(' · ')}.
                        Leerlassen behält die Werte. NAME= entfernt ein Secret.
                      </p>
                    ) : null}
                    <div className="pairs">
                      <label>
                        Volume · Zielpfad im Container
                        <input
                          name="volume"
                          defaultValue={edit?.volume}
                          placeholder="/app/data"
                        />
                      </label>
                      <label>
                        <input
                          type="checkbox"
                          name="database"
                          defaultChecked={edit?.database}
                        />{' '}
                        PostgreSQL mit DATABASE_URL
                      </label>
                    </div>
                    {edit && (
                      <p>
                        Beim Ersetzen gehen ungesicherte Daten der
                        Container-Schicht verloren. Entfernte Volumes und
                        Datenbanken bleiben auf der VM.
                      </p>
                    )}
                  </details>
                  <button className="primary">
                    {busy === 'create' || busy === 'redeploy'
                      ? 'Deployment läuft …'
                      : edit
                        ? 'Speichern & neu bereitstellen'
                        : 'Erstellen & starten'}
                  </button>
                </fieldset>
                <p>
                  Nur vertrauenswürdige Images verwenden.{' '}
                  {!expiry &&
                    'HTTPS nicht bestätigt. Keine vertraulichen Daten übertragen.'}
                </p>
              </form>
            )}
            {apps?.length === 0 && (
              <article>
                Noch keine Apps. Starte für den ersten Test nginx:alpine.
              </article>
            )}
            {apps?.map((a) => {
              const stopped = ['missing', 'created', 'exited', 'dead'].includes(
                a.state,
              )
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
                      ) : a.state === 'running' && a.hostPort ? (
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
                    {a.hostPort && (
                      <p>
                        127.0.0.1:{a.hostPort} → {a.internal}/tcp
                      </p>
                    )}
                  </div>
                  <div className="actions">
                    <button
                      disabled={!!busy}
                      onClick={() => {
                        setEdit(a)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                    >
                      Bearbeiten & Update
                    </button>
                    {a.rollback && (
                      <button
                        disabled={!!busy}
                        onClick={() => run('rollback', a)}
                      >
                        Rollback
                      </button>
                    )}
                    <button
                      disabled={!!busy || a.state === 'missing'}
                      onClick={() => run('logs', a)}
                    >
                      Logs
                    </button>
                    <button
                      disabled={
                        !!busy || a.state === 'dead' || a.state === 'missing'
                      }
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
                      Archivieren
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
          <dialog ref={dialog}>
            <section>
              <h2>{logs?.name} · letzte 200 Logzeilen</h2>
              <button onClick={() => dialog.current?.close()}>
                Schliessen
              </button>
            </section>
            <pre>{logs?.text || 'Keine Logeinträge.'}</pre>
          </dialog>
        </main>
      </div>
    </div>
  )
}
