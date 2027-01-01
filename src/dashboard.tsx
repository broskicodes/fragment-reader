import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Metrics } from '../server/metrics.ts'
import { rank } from './recommend.ts'
import type { Feed, Reading, Variant } from './types.ts'
import './dashboard.css'

type Summary = Metrics['total']
type Row = Pick<Summary, 'impressions' | 'completions' | 'likes' | 'skips'> & { name: string }
const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const date = (ms: number) => dayFormat.format(ms)
const count = (n: number) => n.toLocaleString('en-US')
const percent = (part: number, all: number) => (all ? +((part / all) * 100).toFixed(1) + '%' : '—')
const duration = (ms: number | null) => (ms === null ? '—' : +(ms / 1_000).toFixed(1) + 's')
const title = (s: string) => s[0]?.toUpperCase() + s.slice(1).replaceAll('_', ' ')
const ratios = ['completions', 'likes', 'shares', 'skips', 'rereads'] as const

function exportReport(report: Metrics) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  )
  link.download =
    'fragments-' + new Date(report.generatedAt).toISOString().slice(0, 10) + '-' + report.days + 'd.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}

function Trend({ report }: { report: Metrics }) {
  const [series, setSeries] = useState<'impressions' | 'readers' | 'likes' | 'completions'>(
    'impressions',
  )
  const daily = report.daily
  const [index, setIndex] = useState(daily.length - 1)
  const values = daily.map((day) => day[series])
  const max = Math.max(1, ...values)
  const points = values
    .map((n, i) => [(i / (values.length - 1)) * 100, 100 - (n / max) * 100].join(','))
    .join(' ')
  const label = date(daily[index]!.date) + ' · ' + count(values[index]!) + ' ' + series
  return (
    <section className="dash-trend">
      <div className="dash-row">
        <h2>Daily activity</h2>
        <select
          aria-label="Chart metric"
          value={series}
          onChange={(e) => setSeries(e.target.value as typeof series)}
        >
          <option value="impressions">Impressions</option>
          <option value="readers">Readers</option>
          <option value="completions">Completions</option>
          <option value="likes">Likes</option>
        </select>
      </div>
      <output>{label}</output>
      <div
        className="dash-chart"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const i = Math.round(((e.clientX - box.left) / box.width) * (values.length - 1))
          setIndex(Math.max(0, Math.min(values.length - 1, i)))
        }}
      >
        <span className="dash-max">{count(max)}</span>
        <span className="dash-min">0</span>
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polygon points={'0,100 ' + points + ' 100,100'} fill="currentColor" opacity="0.08" />
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <i
          style={{
            left: (100 * index) / (values.length - 1) + '%',
            bottom: (100 * values[index]!) / max + '%',
          }}
        />
        <input
          aria-label="Inspect a day"
          aria-valuetext={label}
          type="range"
          min={0}
          max={values.length - 1}
          value={index}
          onChange={(event) => setIndex(Number(event.target.value))}
        />
      </div>
      <div className="dash-axis">
        <span>{date(daily[0]!.date)}</span>
        <span>{date(daily.at(-1)!.date)} · UTC</span>
      </div>
    </section>
  )
}

function Outcomes({ row }: { row: Summary }) {
  return (
    <dl className="dash-outcomes">
      {ratios.map((field) => (
        <div key={field}>
          <dt>{title(field)}</dt>
          <dd>
            {percent(row[field], row.impressions)}{' '}
            <small>
              {count(row[field])} / {count(row.impressions)}
            </small>
          </dd>
        </div>
      ))}
      <div>
        <dt>Median active</dt>
        <dd>{duration(row.medianActiveMs)}</dd>
      </div>
    </dl>
  )
}

function Breakdown({ label, rows }: { label: string; rows: Row[] }) {
  return (
    <section className="dash-block">
      <h2>{label}</h2>
      <table>
        <thead>
          <tr>
            <th>Group</th>
            <th>Views</th>
            <th>Read</th>
            <th>Liked</th>
            <th>Skipped</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <th scope="row">{title(row.name)}</th>
              <td>{count(row.impressions)}</td>
              <td>{percent(row.completions, row.impressions)}</td>
              <td>{percent(row.likes, row.impressions)}</td>
              <td>{percent(row.skips, row.impressions)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Affinity({ data }: { data: Metrics['cohorts'][number]['affinity'] }) {
  const [dimension, setDimension] = useState('subject')
  const bands = data.find((entry) => entry.dimension === dimension)!.buckets
  if (!bands.some((band) => band.impressions)) return null
  return (
    <details>
      <summary>
        <span>Similarity and response</span>
        <small>Explore</small>
      </summary>
      <div className="dash-row">
        <select
          aria-label="Similarity dimension"
          value={dimension}
          onChange={(e) => setDimension(e.target.value)}
        >
          {data.map((d) => (
            <option key={d.dimension} value={d.dimension}>
              {title(d.dimension)}
            </option>
          ))}
        </select>
        <p>Only picks with a related earlier piece. Zero can indicate missing evidence.</p>
      </div>
      <Breakdown
        label={title(dimension) + ' similarity'}
        rows={bands.map((row, i) => ({
          ...row,
          name: i ? '(' + bands[i - 1]!.upper + ', ' + row.upper + ']' : '0',
        }))}
      />
      <p>
        Each interval includes its upper bound. Other traits, position and selection effects can also
        explain differences.
      </p>
    </details>
  )
}

function Overview({ report }: { report: Metrics }) {
  const m = report.total
  return (
    <>
      <dl className="dash-numbers">
        <div>
          <dt>Readers</dt>
          <dd>{count(m.readers)}</dd>
          <small>{count(m.returningReaders)} on multiple days</small>
        </div>
        <div>
          <dt>Impressions</dt>
          <dd>{count(m.impressions)}</dd>
          <small>{count(m.sessions)} sessions</small>
        </div>
        <div>
          <dt>Read to end</dt>
          <dd>{percent(m.completions, m.impressions)}</dd>
          <small>{count(m.completions)} completions</small>
        </div>
        <div>
          <dt>Liked</dt>
          <dd>{percent(m.likes, m.impressions)}</dd>
          <small>{count(m.likes)} new likes</small>
        </div>
      </dl>
      {m.impressions === 0 ? (
        <section className="dash-empty">
          <h2>No recorded impressions</h2>
          <p>
            Activity will appear when readers share usage data. You can still inspect the collection and
            try recommendations.
          </p>
        </section>
      ) : (
        <>
          <Trend report={report} />
          <section className="dash-block">
            <h2>Reading behavior</h2>
            <Outcomes row={m} />
            <p>
              Readers are distinct browser IDs. Each rate uses all recorded impressions. A completed read
              is an estimate. Shares include copied links.
            </p>
          </section>
        </>
      )}
    </>
  )
}

function Performance({ report }: { report: Metrics }) {
  const [onlyRanked, setOnlyRanked] = useState(false)
  if (!report.total.impressions)
    return <p className="dash-empty">No experiments have recorded traffic during this period.</p>
  return (
    <>
      <section className="dash-block">
        <div className="dash-row">
          <h2>Experiment groups</h2>
          <label>
            <input
              type="checkbox"
              checked={onlyRanked}
              onChange={(e) => setOnlyRanked(e.target.checked)}
            />{' '}
            Exclude direct links and latest picks
          </label>
        </div>
        <p>
          Compare the same experiment and algorithm over the same period. Small groups and changes to the
          collection can distort rates.
        </p>
        {report.cohorts.map((group) => {
          const row = onlyRanked ? group.recommended : group
          return (
            <div
              className="dash-cohort"
              key={JSON.stringify([group.experiment, group.variant, group.algorithm])}
            >
              <h3>
                {title(group.variant)}{' '}
                <small>
                  {group.experiment} · {group.algorithm} · {group.catalogs} catalog{' '}
                  {group.catalogs === 1 ? 'version' : 'versions'}
                </small>
              </h3>
              <p>
                {count(row.readersWhoLiked)} of {count(row.readers)} readers liked a piece (
                {percent(row.readersWhoLiked, row.readers)}). {count(row.impressions)} impressions.
              </p>
              <Outcomes row={row} />
              <Affinity data={group.affinity} />
            </div>
          )
        })}
      </section>
      <p>The breakdowns below include every impression. Each row shows rates within its group.</p>
      <div className="dash-pair">
        <Breakdown label="Selection reason" rows={report.reasons} />
        <Breakdown label="Feed position" rows={report.positions} />
      </div>
    </>
  )
}

function Pieces({ rows }: { rows: Metrics['pieces'] }) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'impressions' | 'likes' | 'completions' | 'skips'>('impressions')
  const visible = rows
    .filter((p) => p.excerpt.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => b[sort] - a[sort])
  return (
    <section className="dash-block">
      <div className="dash-row">
        <h2>By revision</h2>
        <div className="dash-actions">
          <input
            type="search"
            aria-label="Filter by opening"
            placeholder="Search openings"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Sort by"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
          >
            <option value="impressions">Most viewed</option>
            <option value="likes">Most liked</option>
            <option value="completions">Most completed</option>
            <option value="skips">Most skipped</option>
          </select>
        </div>
      </div>
      {visible.length === 0 && (
        <p>{search ? 'No matching pieces.' : 'No published pieces or recorded activity yet.'}</p>
      )}
      {visible.map((row, i) => (
        <details key={row.id ? row.id + '/' + row.revision : 'removed/' + i}>
          <summary>
            <span>
              {row.excerpt} <small>v{row.revision}</small>
            </span>
            <small>
              {count(row[sort])} {sort}
            </small>
          </summary>
          <Outcomes row={row} />
          <p>
            {count(row.readers)} readers · {count(row.sessions)} sessions
            {row.active && row.id && (
              <>
                {' '}
                ·{' '}
                <a href={'/f/' + encodeURIComponent(row.id)} target="_blank" rel="noreferrer">
                  Open fragment ↗
                </a>
              </>
            )}
          </p>
        </details>
      ))}
    </section>
  )
}

function Inspector({ feed, now }: { feed: Feed; now: number }) {
  const [visits, setVisits] = useState<{ id: string; liked: boolean }[]>([])
  const [variant, setVariant] = useState<Variant>('personalized')
  const snippets = new Map(feed.fragments.map((f) => [f.id, f.text.trim().slice(0, 86)]))
  const picks = useMemo(() => {
    const history: Record<string, Reading> = {}
    visits.forEach(({ id, liked }, i) => {
      history[id] = {
        liked,
        shared: false,
        reads: liked ? 1 : 0,
        views: 1,
        lastSeen: now - (visits.length - i) * 15_000,
        engagement: liked ? 1 : 0,
        skips: liked ? 0 : 1,
      }
    })
    return rank({
      ...feed,
      history,
      shown: visits.map((v) => v.id),
      seed: 'dashboard-preview',
      variant,
      now,
    }).slice(0, 5)
  }, [feed, visits, now, variant])
  return (
    <section className="dash-block">
      <div className="dash-row">
        <h2>Try the next pick</h2>
        <select
          aria-label="Ranking variant"
          value={variant}
          onChange={(e) => setVariant(e.target.value as Variant)}
        >
          <option value="personalized">Personalized</option>
          <option value="semantic">Semantic</option>
        </select>
      </div>
      <p>
        Simulate likes and quick skips in order. This preview uses a fixed seed and records no activity.
        Each candidate competes for the same next slot.
      </p>
      <div className="dash-preview">
        {['Like', 'Skip'].map((action) => (
          <select
            key={action}
            aria-label={action + ' a fragment'}
            disabled={visits.length === feed.fragments.length}
            value=""
            onChange={(e) => setVisits([...visits, { id: e.target.value, liked: action === 'Like' }])}
          >
            <option value="" disabled>
              {action} a fragment…
            </option>
            {feed.fragments
              .filter((f) => !visits.some((v) => v.id === f.id))
              .map((f) => (
                <option value={f.id} key={f.id}>
                  {snippets.get(f.id)}
                </option>
              ))}
          </select>
        ))}
        {visits.map(({ id, liked }) => (
          <button key={id} onClick={() => setVisits(visits.filter((v) => v.id !== id))}>
            <span>
              {liked ? 'Liked' : 'Skipped'} · {snippets.get(id)}
            </span>
            <small>Remove ×</small>
          </button>
        ))}
      </div>
      {picks.length ? (
        <h3>Candidates for position {visits.length + 1}</h3>
      ) : (
        <p>No unseen fragments remain for this preview.</p>
      )}
      {picks.map((pick, i) => (
        <article key={pick.id}>
          <small>
            {i + 1} &nbsp; {title(pick.reason)} · score {pick.score.toFixed(3)}
          </small>
          <h3>{snippets.get(pick.id)}</h3>
          {pick.anchor && (
            <>
              <p>Closest favorite · {snippets.get(pick.anchor)}</p>
              <div className="dash-bars">
                {Object.entries(pick.scores).map(([name, value]) => (
                  <label key={name}>
                    {title(name)} <progress max="1" value={value} /> {value.toFixed(2)}
                  </label>
                ))}
              </div>
            </>
          )}
        </article>
      ))}
      <p>
        {feed.experiment} · {feed.controlPercent}% semantic control · Catalog {feed.catalog}
      </p>
    </section>
  )
}

const sections = ['Overview', 'Performance', 'Fragments', 'Inspector'] as const
type Section = (typeof sections)[number]

export default function Dashboard() {
  const [page, setPage] = useState<Section>('Overview')
  const [report, setReport] = useState<Metrics>()
  const [feed, setFeed] = useState<Feed>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef('')
  const request = useRef<AbortController | null>(null)
  function lock() {
    request.current?.abort()
    key.current = ''
    setPage('Overview')
    setReport(undefined)
    setFeed(undefined)
    setError('')
    setBusy(false)
  }

  // Navigation may put the page in the browser's back/forward cache.
  useEffect(() => {
    window.addEventListener('pagehide', lock)
    return () => {
      window.removeEventListener('pagehide', lock)
      request.current?.abort()
      key.current = ''
    }
  }, [])

  async function refresh(days: number) {
    request.current?.abort()
    const next = new AbortController()
    request.current = next
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/admin/metrics?days=' + days, {
        cache: 'no-store',
        redirect: 'error',
        signal: next.signal,
        headers: { Authorization: 'Bearer ' + key.current },
      })
      if (response.status === 401 || response.status === 403) {
        lock()
        setError('Check your dashboard token and try again.')
        return
      }
      if (!response.ok) throw new Error()
      const result: Metrics = await response.json()
      if (next.signal.aborted) return
      setReport(result)
      setFeed(undefined)
      const preview = await fetch('/api/feed', { cache: 'no-store', signal: next.signal }).catch(
        () => null,
      )
      if (preview?.ok) {
        const catalog: Feed | undefined = await preview.json().catch(() => undefined)
        if (!next.signal.aborted) setFeed(catalog)
      }
    } catch {
      if (!next.signal.aborted)
        setError('Couldn’t refresh the report. Check your connection and server configuration.')
    } finally {
      if (!next.signal.aborted) setBusy(false)
    }
  }

  function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    key.current = String(new FormData(e.currentTarget).get('token') ?? '').trim()
    e.currentTarget.reset()
    void refresh(30)
  }

  return (
    <main className="studio">
      <header>
        <a href="/">fragments</a>
        <div className="dash-actions">
          {feed?.demo && <small>Sample writing</small>}
          {report ? <button onClick={lock}>Lock dashboard</button> : <small>Private dashboard</small>}
        </div>
      </header>
      {!report ? (
        <form className="dash-login" onSubmit={signIn} autoComplete="off" method="post">
          <h1>Reading activity</h1>
          <p>Use your private analytics token to see how readers move through the collection.</p>
          <label htmlFor="dashboard-token">Dashboard token</label>
          <input
            id="dashboard-token"
            type="password"
            autoComplete="off"
            name="token"
            required
            disabled={busy}
          />
          {error && <p role="alert">{error}</p>}
          <button disabled={busy}>{busy ? 'Checking…' : 'View dashboard →'}</button>
        </form>
      ) : (
        <>
          <section className="dash-heading">
            <div className="dash-row">
              <h1>Reading activity</h1>
              <div className="dash-actions">
                <select
                  value={report.days}
                  aria-label="Reporting period"
                  disabled={busy}
                  onChange={(e) => void refresh(Number(e.target.value))}
                >
                  {[7, 30, 90].map((days) => (
                    <option key={days} value={days}>
                      Last {days} days
                    </option>
                  ))}
                </select>
                <button onClick={() => void refresh(report.days)} disabled={busy}>
                  {busy ? 'Updating…' : 'Refresh'}
                </button>
                <button onClick={() => exportReport(report)}>Export JSON</button>
              </div>
            </div>
            <p>
              {date(report.daily[0]!.date)} – {date(report.generatedAt)} · Updated{' '}
              {new Date(report.generatedAt).toISOString().slice(11, 16)} UTC
            </p>
            {error && <p role="alert">{error}</p>}
          </section>
          <nav aria-label="Dashboard">
            {sections.map((item) => (
              <button
                key={item}
                aria-current={item === page ? 'page' : undefined}
                onClick={() => setPage(item)}
              >
                {item}
              </button>
            ))}
          </nav>
          {page === 'Overview' && <Overview key={report.days} report={report} />}
          {page === 'Performance' && <Performance report={report} />}
          {page === 'Fragments' && <Pieces rows={report.pieces} />}
          {page === 'Inspector' &&
            (feed ? (
              <Inspector feed={feed} now={report.generatedAt} />
            ) : (
              <p>
                {busy
                  ? 'Loading the collection…'
                  : 'Collection unavailable. Refresh the dashboard to try again.'}
              </p>
            ))}
        </>
      )}
    </main>
  )
}
