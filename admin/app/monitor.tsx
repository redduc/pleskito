'use client'
import { useEffect, useState, useId, type ReactNode } from 'react'
import {
  Boxes,
  ChevronRight,
  Cpu,
  Database,
  HardDrive,
  Layers3,
  LayoutDashboard,
  LockKeyhole,
  MemoryStick,
  Server,
  Settings,
  ShieldCheck,
  Container,
} from 'lucide-react'
import type { inventory } from './apps'

export const navigation = [
  ['Übersicht', LayoutDashboard],
  ['Applikationen', Boxes],
  ['Datenbanken', Database],
  ['Speicher', HardDrive],
  ['Server', Server],
  ['Sicherheit', ShieldCheck],
  ['Einstellungen', Settings],
] as const
type App = Awaited<ReturnType<typeof inventory>>[number]
type Jail = {
  failed: number | null
  total: number | null
  banned: number | null
  ips: string[]
}
type Metrics = {
  time: number
  host: string
  kernel: string
  os: string
  cores: number
  uptime: number
  cpu: number
  ram: number
  total: number
  disk: number
  capacity: number
  free: number
  history: [number, number, number, number | null, number | null][]
  containers:
    | {
        name: string
        admin: boolean
        cpu: number | null
        ram: number | null
        layer: number | null
      }[]
    | null
  storage: {
    volumes: Record<string, number>
    databases: Record<string, number>
    measured: number
  }
  jails: Record<string, Jail | null>
}
export function useMetrics() {
  const [metrics, set] = useState<Metrics>()
  const [failed, fail] = useState(false)
  const [interval, change] = useState(30)
  const [now, tick] = useState(0)
  async function refresh() {
    try {
      const r = await fetch('/api/metrics', { cache: 'no-store' })
      if (r.status === 401) {
        window.location.reload()
        return
      }
      if (!r.ok) throw Error()
      set(await r.json())
      fail(false)
    } catch {
      fail(true)
    }
  }
  useEffect(() => {
    const saved = Number(localStorage.getItem('metrics-interval') ?? 30)
    if ([0, 30, 60].includes(saved)) change(saved)
    tick(Date.now())
    void refresh()
    const id = setInterval(() => tick(Date.now()), 15000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (!interval) return
    const id = setInterval(() => {
      if (!document.hidden) void refresh()
    }, interval * 1000)
    return () => clearInterval(id)
  }, [interval])
  return {
    metrics,
    refresh,
    interval,
    change: (s: number) => {
      localStorage.setItem('metrics-interval', String(s))
      change(s)
    },
    failed,
    stale: !!metrics && now / 1000 - metrics.time > 120,
  }
}
type Monitor = ReturnType<typeof useMetrics>
const fmt = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 1 })
function bytes(n?: number | null) {
  if (n == null) return '–'
  const i = Math.min(
    4,
    Math.max(0, Math.floor(Math.log(n || 1) / Math.log(1024))),
  )
  return fmt.format(n / 1024 ** i) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][i]
}
function percent(n?: number | null) {
  return n == null ? '–' : fmt.format(n) + ' %'
}
export function clock(n: number) {
  return new Date(n * 1000).toLocaleTimeString('de-CH', {
    hour: '2-digit',
    minute: '2-digit',
  })
}
function uptime(seconds: number) {
  return (
    Math.floor(seconds / 86400) +
    ' T ' +
    Math.floor((seconds % 86400) / 3600) +
    ' Std ' +
    Math.floor((seconds % 3600) / 60) +
    ' Min'
  )
}
function Panel({
  title,
  children,
  extra,
}: {
  title: string
  children: ReactNode
  extra?: ReactNode
}) {
  return (
    <div className="panel">
      <section>
        <h2>{title}</h2>
        {extra}
      </section>
      {children}
    </div>
  )
}
function Chart({ m, network = false }: { m: Metrics; network?: boolean }) {
  const [minutes, setMinutes] = useState(60)
  const [cursor, hover] = useState<number>()
  const id = useId().replaceAll(':', '')
  const h = m.history.filter((r) => r[0] >= m.time - minutes * 60)
  const series = network ? [3, 4] : [1, 2]
  const colors = ['#008f81', '#557be6']
  const max = network
    ? Math.max(1024, ...h.flatMap((r) => [r[3] || 0, r[4] || 0])) * 1.1
    : 100
  const span = minutes * 60
  const x = (t: number) => 100 * (1 - (m.time - t) / span)
  const index =
    cursor == null
      ? h.length - 1
      : h.reduce(
          (i, r, j) =>
            Math.abs(x(r[0]) - cursor) < Math.abs(x(h[i][0]) - cursor) ? j : i,
          0,
        )
  const point = h[index]
  const value = (v: number | null) =>
    network ? (v == null ? '–' : bytes(v) + '/s') : percent(v)
  return (
    <Panel
      title={network ? 'Netzwerk' : 'Auslastung'}
      extra={
        <select
          aria-label={'Zeitraum ' + (network ? 'Netzwerk' : 'Auslastung')}
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
        >
          <option value={15}>15 Minuten</option>
          <option value={60}>1 Stunde</option>
        </select>
      }
    >
      <div className="legend">
        {series.map((s, i) => (
          <span key={s}>
            <i style={{ background: colors[i] }} />
            {(network ? ['Empfang', 'Versand'] : ['CPU', 'RAM'])[i]}{' '}
            <b>{value(point?.[s])}</b>
          </span>
        ))}
        {point && <time>{clock(point[0])}</time>}
      </div>
      <div
        className={'plot' + (network ? ' net' : '')}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect()
          hover((100 * (e.clientX - b.left)) / b.width)
        }}
        onPointerLeave={() => hover(undefined)}
      >
        {[0, 1, 2, 3, 4].map((n) => (
          <div className="gridline" key={n} style={{ top: n * 25 + '%' }}>
            <span>
              {network ? bytes(max * (1 - n / 4)) : 100 - 25 * n + '%'}
            </span>
          </div>
        ))}
        <svg
          viewBox="0 0 1000 200"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            network
              ? 'Empfang und Versand pro Sekunde'
              : 'CPU und Arbeitsspeicher in Prozent'
          }
        >
          {series.map((s, i) => {
            const parts: string[][] = []
            let last = 0
            for (const r of h) {
              const v = r[s]
              if (v == null) continue
              if (r[0] - last > 90 || !parts.length) parts.push([])
              parts.at(-1)!.push(x(r[0]) * 10 + ',' + (200 - (200 * v) / max))
              last = r[0]
            }
            return (
              <g key={s}>
                <defs>
                  <linearGradient id={id + i} x2="0" y2="1">
                    <stop stopColor={colors[i]} stopOpacity=".15" />
                    <stop offset="1" stopColor={colors[i]} stopOpacity="0" />
                  </linearGradient>
                </defs>
                {parts.map((part, j) => (
                  <g key={j}>
                    <polygon
                      points={
                        part[0].split(',')[0] +
                        ',200 ' +
                        part.join(' ') +
                        ' ' +
                        part.at(-1)!.split(',')[0] +
                        ',200'
                      }
                      fill={'url(#' + id + i + ')'}
                    />
                    <polyline
                      points={part.join(' ')}
                      stroke={colors[i]}
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                      fill="none"
                    />
                  </g>
                ))}
              </g>
            )
          })}
        </svg>
        {point &&
          series.map((s, i) =>
            point[s] != null ? (
              <i
                className="marker"
                key={s}
                style={{
                  background: colors[i],
                  left: x(point[0]) + '%',
                  top: 100 - (100 * point[s]!) / max + '%',
                }}
              />
            ) : null,
          )}
        {h.length < 2 && <p>Verlauf ab der zweiten Messung</p>}
        {[0, 1, 2, 3, 4].map((n) => (
          <time key={n} style={{ left: n * 25 + '%' }}>
            {clock(m.time - span * (1 - n / 4))}
          </time>
        ))}
      </div>
    </Panel>
  )
}
function Grid({ heads, rows }: { heads: string[]; rows: ReactNode[][] }) {
  return rows.length ? (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {heads.map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>Keine Einträge vorhanden.</p>
  )
}
function Info({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl>
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
function tiles(m: Metrics, apps?: App[]) {
  const running = apps?.filter((a) => a.state === 'running').length ?? 0
  const items = [
    {
      icon: Boxes,
      label: 'Applikationen',
      value: apps ? running + ' / ' + apps.length : '–',
      detail: 'In Betrieb',
      progress: (running / (apps?.length || 1)) * 100,
    },
    {
      icon: Cpu,
      label: 'CPU',
      value: percent(m.cpu),
      detail: m.cores + ' logische Kerne',
      progress: m.cpu,
    },
    {
      icon: MemoryStick,
      label: 'Arbeitsspeicher',
      value: bytes(m.ram),
      detail: 'von ' + bytes(m.total),
      progress: (100 * m.ram) / m.total,
    },
    {
      icon: HardDrive,
      label: 'Festplatte',
      value: bytes(m.disk),
      detail: 'von ' + bytes(m.capacity),
      progress: (100 * m.disk) / m.capacity,
    },
  ]
  return (
    <div className="tiles">
      {items.map(({ icon: Icon, label, value, detail, progress }) => (
        <div className="panel tile" key={label}>
          <div>
            <Icon />
            {label}
          </div>
          <strong>{value}</strong>
          <p>{detail}</p>
          <div className="meter">
            <div style={{ width: progress + '%' }} />
          </div>
        </div>
      ))}
    </div>
  )
}
export function MonitorPage({
  page,
  monitor,
  apps,
  go,
  expiry,
  certificate,
  local,
}: {
  page: number
  monitor: Monitor
  apps?: App[]
  go: (p: number) => void
  expiry: number | null
  certificate: ReactNode
  local: boolean
}) {
  const m = monitor.metrics
  const settings = (
    <Panel title="Darstellung">
      <label>
        Messdaten neu laden
        <select
          value={monitor.interval}
          onChange={(e) => monitor.change(Number(e.target.value))}
        >
          <option value="30">Alle 30 Sekunden</option>
          <option value="60">Jede Minute</option>
          <option value="0">Manuell</option>
        </select>
      </label>
      <p>
        Diese Einstellung gilt für diesen Browser. Die VM erfasst weiterhin alle
        30 Sekunden neue Werte.
      </p>
    </Panel>
  )
  if (page === 6)
    return (
      <div className="columns">
        {settings}
        <Panel title="Sitzung">
          <Info
            rows={[
              ['Konto', 'Administrator'],
              ['Zugang', local ? 'SSH-Tunnel' : 'HTTPS'],
              ['Anmeldung', 'Passwort und zweiter Faktor'],
              ['Sitzungsdauer', '8 Stunden'],
            ]}
          />
        </Panel>
      </div>
    )
  if (!m)
    return (
      <div className="panel">
        {monitor.failed
          ? 'Monitoring nicht verfügbar. Prüfe den Timer pleskito-monitor auf der VM.'
          : 'Messdaten werden geladen …'}
      </div>
    )
  const latest = m.history.at(-1)!
  const to = (target: number) => (
    <button className="flat" onClick={() => go(target)}>
      {target === 5 ? 'Details' : navigation[target][0]}
      <ChevronRight />
    </button>
  )
  const bans = Object.values(m.jails)
  const blocked = bans.every((j) => j?.banned != null)
    ? bans.reduce((n, j) => n + (j?.banned || 0), 0)
    : '–'
  const system = (
    <Panel title="Serverdetails" extra={page === 0 ? to(4) : <Server />}>
      <Info
        rows={[
          ['Hostname', m.host],
          ['System', m.os],
          ['Laufzeit', uptime(m.uptime)],
          ['Kernel', m.kernel],
          ['Empfang', latest[3] != null ? bytes(latest[3]) + '/s' : '–'],
          ['Versand', latest[4] != null ? bytes(latest[4]) + '/s' : '–'],
        ]}
      />
    </Panel>
  )
  const containers = (
    <Panel
      title="Laufende Container"
      extra={page === 0 ? to(1) : <Container />}
    >
      {m.containers ? (
        <Grid
          heads={['Container', 'CPU', 'RAM', 'Schreibschicht', 'Volume']}
          rows={m.containers.map((c) => {
            const a = c.admin ? undefined : apps?.find((a) => a.name === c.name)
            return [
              <strong key="name">
                {c.admin ? 'Pleskito · Verwaltung' : c.name}
              </strong>,
              percent(c.cpu),
              bytes(c.ram),
              bytes(c.layer),
              bytes(a ? m.storage.volumes[a.id] : null),
            ]
          })}
        />
      ) : (
        <p>Docker-Messung fehlgeschlagen.</p>
      )}
      <p>
        CPU pro Kern, 100 % entsprechen einem Kern. Speichergrössen der
        Schreibschicht und Volumes von {clock(m.storage.measured)} Uhr.
      </p>
    </Panel>
  )
  const security = (
    <Panel title="Sicherheit" extra={page === 0 ? to(5) : <LockKeyhole />}>
      <Info
        rows={[
          ['SSH-Schutz', m.jails.sshd ? 'Aktiv' : 'Unbekannt'],
          ['Anmeldeschutz', m.jails.pleskito ? 'Aktiv' : 'Unbekannt'],
          ['Aktive Sperren', blocked],
          [
            'Zertifikat bis',
            expiry
              ? new Date(expiry).toLocaleDateString('de-CH')
              : 'Kein HTTPS erkannt',
          ],
        ]}
      />
      {page === 5 && certificate}
    </Panel>
  )
  const sizes = m.storage
  if (page === 2)
    return (
      <Panel title="PostgreSQL" extra={<Database />}>
        <Grid
          heads={['Applikation', 'Datenbank', 'Belegt']}
          rows={Object.entries(sizes.databases).map(([name, n]) => [
            name === 'pleskito'
              ? 'Verwaltung'
              : apps?.find((a) => 'pl_' + a.id.replaceAll('-', '') === name)
                  ?.name || 'Nicht zugeordnet',
            <code key="db">{name}</code>,
            bytes(n),
          ])}
        />
        <p>
          Stand {clock(sizes.measured)} Uhr. Datenbanken werden unter
          Applikationen eingerichtet.
        </p>
      </Panel>
    )
  if (page === 3)
    return (
      <>
        <Panel title="Dateisystem /">
          <Info
            rows={[
              ['Kapazität', bytes(m.capacity)],
              ['Belegt', bytes(m.disk)],
              ['Verfügbar', bytes(m.free)],
            ]}
          />
        </Panel>
        <Panel title="Persistente Volumes" extra={<Layers3 />}>
          <Grid
            heads={['Applikation', 'Zielpfad', 'Belegt']}
            rows={Object.entries(sizes.volumes).map(([id, n]) => {
              const a = apps?.find((a) => a.id === id)
              return [a?.name || id, a?.volume || 'Nicht eingebunden', bytes(n)]
            })}
          />
          <p>
            Stand {clock(sizes.measured)} Uhr. Auch erhaltene Volumes
            archivierter Apps belegen Speicher.
          </p>
        </Panel>
        {containers}
      </>
    )
  if (page === 4)
    return (
      <>
        {tiles(m, apps)}
        <div className="columns">
          <Chart m={m} />
          {system}
        </div>
        {containers}
        <Chart m={m} network />
      </>
    )
  if (page === 5)
    return (
      <>
        {security}
        <Panel title="Fail2ban" extra={<ShieldCheck />}>
          <Grid
            heads={[
              'Dienst',
              'Fehlversuche',
              'Sperren gesamt',
              'Aktiv',
              'Gesperrte IPs',
            ]}
            rows={Object.entries(m.jails).map(([name, j]) => [
              name === 'sshd' ? 'SSH' : 'Pleskito',
              j?.failed ?? '–',
              j?.total ?? '–',
              j?.banned ?? '–',
              j?.ips.join(', ') || '–',
            ])}
          />
          <p>
            Zähler seit Start der jeweiligen Regel. Bis zu 100 aktuelle
            IP-Adressen pro Dienst. SSH sperrt nach fünf Fehlversuchen für 15
            Minuten, HTTPS nach sieben für zehn Minuten. Das Zeitfenster beträgt
            jeweils zehn Minuten.
          </p>
        </Panel>
      </>
    )
  return (
    <>
      {tiles(m, apps)}
      <div className="columns">
        <Chart m={m} />
        {security}
      </div>
      {containers}
    </>
  )
}
