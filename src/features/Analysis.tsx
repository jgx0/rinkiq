import { Highlights } from './Highlights'
import { useState, useEffect, type ReactNode } from 'react'
import { Printer, Download, Filter, Upload } from 'lucide-react'
import { useApp } from '../frontend/context'
import { type Entry, type Game, elapsed, time, mmss, remaining, types, strengths, can } from '../shared/types'
import { stats, compare, individual, fmt, per60, shifts } from '../analytics/stats'
import { quality, sequence, special } from '../analytics/reports'
import { shot, attempt, model, xg, calibration, chance, manpower } from '../models/xg'
import { history } from '../offline/store'
import { csv, download, exportEvents } from '../shared/data'
import { Rink } from '../components/Rink'
import { Score, Feed } from './Tracker'
import { Importer } from './Management'
import { Table } from '../components/Table'
import { PlayerBreakdown } from './PlayerBreakdown'
const maps: Record<string, (e: Entry) => boolean> = {
  'Shot map': shot,
  Attempts: attempt,
  Goals: (e) => e.type === 'Goal',
  Density: attempt,
  Passes: (e) => e.type === 'Pass',
  Turnovers: (e) => ['Giveaway', 'Takeaway'].includes(e.type),
  Entries: (e) => e.type === 'Entry',
  Exits: (e) => e.type === 'Exit',
  Chances: chance,
}
function Options({
  label,
  list,
  value,
  change,
}: {
  label: string
  list: (string | string[])[]
  value: string
  change: (v: string) => void
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
      {list.map((v) => (
        <option key={String(v)} value={Array.isArray(v) ? v[0] : v}>
          {Array.isArray(v) ? v[1] : v}
        </option>
      ))}
    </select>
  )
}
function Progress({ events }: { events: Entry[] }) {
  const list = events.filter((e) => xg(e) !== null),
    total = compare(list)
  const high = Math.max(0.5, total.us.expected || 0, total.them.expected || 0)
  const lines = ['us', 'them'].map((side) => {
    let n = 0
    return (
      'M0 124 ' +
      list
        .map((e, i) => {
          if (e.side === side) n += xg(e)!
          return 'H' + ((i + 1) / list.length) * 500 + ' V' + (124 - (114 * n) / high)
        })
        .join(' ')
    )
  })
  return (
    <section className="panel">
      <header>
        <h2>Expected goals over time</h2>
      </header>
      {list.length ? (
        <svg
          viewBox="0 0 500 130"
          width="100%"
          role="img"
          aria-label={
            'Cumulative expected goals by located shot. For ' +
            fmt(total.us.expected) +
            ' against ' +
            fmt(total.them.expected)
          }
        >
          {[10, 48, 86, 124].map((y) => (
            <path key={y} d={'M0 ' + y + 'H500'} stroke="var(--line)" />
          ))}
          {lines.map((d, i) => (
            <path key={i} d={d} fill="none" stroke={i ? '#ed783b' : 'var(--accent)'} strokeWidth="3" />
          ))}
        </svg>
      ) : (
        <p>No located attempts.</p>
      )}
      <div className="legend">
        <span>
          <i />
          For {fmt(total.us.expected)}
        </span>
        <span>
          <i />
          Against {fmt(total.them.expected)}
        </span>
      </div>
      <p className="sub">
        {model} · Unvalidated heuristic. Each step is a located unblocked attempt, in game order.
      </p>
    </section>
  )
}
const initial = { player: '', period: '', side: '', strength: '', type: '', opponent: '' }
export default function Analysis() {
  const { page, g, t, games, roster, plays, room, lines, w, modal, save, season, player } = useApp()
  const research = page === 'Research',
    dashboard = page === 'Dashboard'
  const [scope, setScope] = useState('Game'),
    [map, show] = useState('Shot map'),
    [f, filter] = useState(initial),
    [all, set] = useState<Entry[] | null>(null),
    [error, fail] = useState(''),
    [version, versionTo] = useState(''),
    [ratio, ratioTo] = useState(['Goals', 'Shots']),
    [wide, widen] = useState(false)
  const seasonView = scope === 'Season',
    stamp = w.datasets.find((x) => x.id === version)
  useEffect(() => {
    let active = true
    set(null)
    fail('')
    if (!seasonView && !stamp) return
    ;(async () => {
      const a: Entry[] = []
      const queue = stamp ? [g] : games.filter((x) => x.id !== g.id)
      // Bound parallelism so a season report doesn't block on each game sequentially.
      async function collect() {
        while (active) {
          const next = queue.shift()
          if (!next) return
          a.push(...(await history(t.id, next.id, stamp?.through)))
        }
      }
      await Promise.all(Array.from({ length: 3 }, collect))
      if (active) set(a)
    })().catch(() => {
      if (active) {
        active = false
        fail('Unable to load the complete sample. Check your connection.')
      }
    })
    return () => {
      active = false
    }
  }, [scope, version, g.id, season])
  function pick(k: keyof typeof f, v: string) {
    filter({ ...f, [k]: v })
  }
  const selectedGames = (seasonView ? games : [g])
    .filter((x) => !f.opponent || x.rival === f.opponent)
    .sort((a, b) => a.date.localeCompare(b.date))
  const sample = [...(stamp ? [] : plays), ...(all ?? [])]
  const data = selectedGames.flatMap((x) =>
    sample
      .filter(
        (e) =>
          e.game === x.id &&
          (!f.player || e.player === f.player || e.goalie === f.player || e.helpers.includes(f.player)) &&
          (!f.period || e.period === +f.period) &&
          (!f.side || e.side === f.side) &&
          (!f.strength || e.strength === f.strength) &&
          (!f.type || e.type === f.type),
      )
      .sort((a, b) => time(x, a) - time(x, b)),
  )
  const seconds = (x: Game) => {
    const c = x.id === g.id ? room.clock : x
    return elapsed(x, c.period, remaining(c, room.now))
  }
  const duration =
    f.player || f.period || f.strength || f.side || f.type
      ? 0
      : selectedGames.filter((x) => data.some((e) => e.game === x.id)).reduce((n, x) => n + seconds(x), 0)
  const a = compare(data, duration),
    u = a.us,
    v = a.them,
    q = quality(data),
    seq = sequence(data, selectedGames),
    mapped = data.filter(maps[map]).filter((e) => e.xy)
  const options = (k: keyof typeof f, title: string, list: (string | string[])[]) => (
    <Options label={title} list={[['', title], ...list]} value={f[k]} change={(v) => pick(k, v)} />
  )
  const metrics: Record<string, number> = {
    Goals: u.goals,
    Shots: u.sog,
    Attempts: u.cf,
    Unblocked: u.ff,
    Chances: u.chances,
    Entries: u.entry.controlled,
  }
  const gameRows = selectedGames.map((x) => {
    const r = data.filter((e) => e.game === x.id)
    const s = compare(r)
    return [
      x.date,
      x.rival,
      x.official ?? '—',
      r.length ? s.us.goals + '–' + s.them.goals : '—',
      r.length ? s.us.sog - s.them.sog : null,
      fmt(s.delta),
      fmt(s.cf, 1),
      fmt(special(r, 'us'), 1),
    ]
  })
  const tracked = selectedGames
    .filter(
      (x) =>
        (x.id === g.id ? room.clock.status : x.status) === 'Final' && sample.some((e) => e.game === x.id),
    )
    .map((x) => compare(sample.filter((e) => e.game === x.id)))
  const won = tracked.filter((c) => c.us.goals > c.them.goals).length,
    lost = tracked.filter((c) => c.us.goals < c.them.goals).length
  function exportFile(json: boolean) {
    download(
      'rinkiq-' + scope + (json ? '.json' : '.csv'),
      json
        ? JSON.stringify(
            {
              model,
              team: t.id,
              season,
              filter: f,
              version: stamp?.id,
              games: selectedGames,
              events: data,
              quality: q,
              ratio,
            },
            null,
            2,
          )
        : csv(exportEvents(data, t.id)),
      json ? 'application/json' : 'text/csv',
    )
  }
  const pp = special(data, 'us'),
    pk = special(data, 'them')
  const loading = (seasonView || stamp) && !all
  const summary = (x: string, n: ReactNode) => (
    <div>
      <small>{x}</small>
      <strong>{data.length ? n : '—'}</strong>
    </div>
  )
  return (
    <div className="stack report">
      <div className="row tools">
        <div className="seg">
          {['Game', 'Season'].map((s) => (
            <button
              key={s}
              className={s === scope ? 'picked' : ''}
              onClick={() => {
                versionTo('')
                setScope(s)
              }}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="spacer" />
        <button disabled={!!loading} onClick={() => window.print()}>
          <Printer />
          Print / PDF
        </button>
        <button disabled={!!loading} onClick={() => exportFile(false)}>
          <Download />
          CSV
        </button>
        {research && (
          <>
            <button onClick={() => exportFile(true)} disabled={!!loading}>
              JSON
            </button>
            {can(t.role, 'track') && (
              <button onClick={() => modal('Import events into current game', <Importer kind="events" />)}>
                <Upload />
                Import
              </button>
            )}
          </>
        )}
      </div>
      <div className="printtitle">
        <h1>RinkIQ · {t.name}</h1>
        <p>
          {scope} report ·{' '}
          {seasonView ? w.seasons.find((s) => s.id === season)?.name : g.date + ' vs ' + g.rival} ·{' '}
          {t.synthetic ? 'Synthetic season' : 'Independently tracked'}
        </p>
      </div>
      {!dashboard && (
        <section className="panel row filters">
          <Filter size={16} />
          {options(
            'player',
            'All players',
            roster.map((p) => [p.id, '#' + p.number + ' ' + p.name]),
          )}
          {options('side', 'Both teams', [
            ['us', t.name],
            ['them', 'Opponents'],
          ])}
          {options(
            'period',
            'All periods',
            Array.from({ length: Math.max(...selectedGames.map((x) => x.periods + 1), 3) }, (_, i) => [
              '' + (i + 1),
              'P' + (i + 1),
            ]),
          )}
          {options('strength', 'All strengths', [...strengths])}
          {options('type', 'All events', [...types])}
          {seasonView && options('opponent', 'All opponents', [...new Set(games.map((x) => x.rival))])}
          <button
            onClick={() => {
              filter(initial)
              versionTo('')
            }}
          >
            Reset
          </button>
        </section>
      )}
      {loading ? (
        <p>{error || 'Loading complete history…'}</p>
      ) : (
        <>
          {!seasonView && dashboard && <Score controls={false} />}
          <section className="panel">
            <header>
              <h2>{seasonView ? 'Season overview' : 'Game overview'}</h2>
              <small>
                {t.synthetic ? 'Synthetic · ' : ''}Independently tracked · {data.length} events
                {!seasonView && g.official ? ' · Official ' + g.official : ''}
              </small>
            </header>
            <div className="summary">
              {seasonView &&
                summary(
                  'Record · W-L-T',
                  tracked.length ? [won, lost, tracked.length - won - lost].join('-') : '—',
                )}
              {summary('Goals', u.goals + ' – ' + v.goals)}
              {summary('Shots on goal', u.sog + ' – ' + v.sog)}
              {summary('Corsi %', fmt(a.cf, 1))}
              {summary('Fenwick %', fmt(a.ff, 1))}
              {summary('xG differential', fmt(a.delta))}
              {summary('Faceoff %', fmt(u.fo, 1))}
            </div>
            <p className="sub">
              {q.unlocated} unlocated attempts · {q.unassigned} unassigned team events · {q.ice} with on-ice
              data. {u.cf + v.cf < 30 ? 'Small sample. ' : ''}A dash means insufficient observations.
            </p>
          </section>
          {!research && !Object.values(f).some(Boolean) && (
            <Highlights data={data} games={selectedGames} season={seasonView} />
          )}
          <div className="grid">
            <section className="panel">
              <header>
                <h2>{map}</h2>
                <Options label="Map" list={Object.keys(maps)} value={map} change={show} />
                <button onClick={() => widen(!wide)}>{wide ? '200 × 100' : '200 × 85'}</button>
              </header>
              <Rink dimensions={[200, wide ? 100 : 85]} events={mapped} heat={map === 'Density'} />
              <div className="legend">
                <span>
                  <i />
                  {t.name}
                </span>
                <span>
                  <i />
                  Opposition
                </span>
                {mapped.length} located
              </div>
            </section>
            <Progress events={data} />
          </div>
          <div className="grid">
            <section className="panel">
              <header>
                <h2>Team comparison</h2>
              </header>
              <Table
                heads={['Metric', 'For', 'Against', 'Share %']}
                rows={
                  data.length
                    ? [
                        ['Corsi', u.cf, v.cf, fmt(a.cf)],
                        ['Fenwick', u.ff, v.ff, fmt(a.ff)],
                        ['Shots', u.sog, v.sog, fmt(a.sf)],
                        ['Chances', u.chances, v.chances, fmt(a.sc)],
                        ['High danger', u.danger, v.danger],
                        ['Rush / rebound', u.rush + ' / ' + u.rebound, v.rush + ' / ' + v.rebound],
                        ['xG', fmt(u.expected), fmt(v.expected), fmt(a.share)],
                        ['Goals above expected', fmt(u.GAx), fmt(v.GAx)],
                        [
                          'Goals saved above expected',
                          v.GAx === null ? null : fmt(-v.GAx),
                          u.GAx === null ? null : fmt(-u.GAx),
                        ],
                        ['Shots saved', v.saves, u.saves],
                        ['Save %', fmt(v.sv), fmt(u.sv)],
                        ['GA / 60', fmt(v.gaa), fmt(u.gaa)],
                        ['Attempts / 60', fmt(u.cf60), fmt(v.cf60)],
                        ['Unblocked / 60', fmt(u.ff60), fmt(v.ff60)],
                        ['xG / 60', fmt(u.x60), fmt(v.x60)],
                        ['Penalty minutes', u.pim, v.pim],
                      ]
                    : []
                }
              />
            </section>
            <section className="panel stack">
              <h2>Transitions and special teams</h2>
              <Table
                heads={['Zone', 'Carry', 'Dump', 'Fail', 'Success %']}
                rows={
                  data.length
                    ? [
                        ['Entries', u.entry.controlled, u.entry.dump, u.entry.failed, fmt(u.entry.rate)],
                        ['Exits', u.exit.controlled, u.exit.dump, u.exit.failed, fmt(u.exit.rate)],
                      ]
                    : []
                }
              />
              <p>Shots within 10 seconds of an entry · {u.entry.rate === null ? '—' : seq.following}</p>
              <Table
                heads={['Unit', 'G', 'SOG', 'Chances', 'xG', 'Est. %']}
                rows={[1, -1].map((i) => {
                  const b = data.filter((e) => manpower(e) * i > 0 && e.side === 'us'),
                    s = stats(b)
                  return [
                    i > 0 ? 'PP' : 'PK',
                    b.length ? s.goals : null,
                    b.length ? s.sog : null,
                    b.length ? s.chances : null,
                    fmt(s.expected),
                    fmt(i > 0 ? pp : pk === null ? null : 100 - pk),
                  ]
                })}
              />
              <p className="sub">
                PP and PK estimates assume one opportunity per recorded two-minute penalty. Overlapping and
                coincidental penalties can distort these rates.
              </p>
              {!seasonView && (
                <Table
                  heads={['Period', 'Goals', 'Shots', 'xG']}
                  rows={Array.from(
                    { length: g.periods + (room.clock.period > g.periods ? 1 : 0) },
                    (_, i) => {
                      const b = data.filter((e) => e.period === i + 1),
                        s = compare(b)
                      return [
                        i + 1,
                        b.length ? s.us.goals + '–' + s.them.goals : null,
                        b.length ? s.us.sog + '–' + s.them.sog : null,
                        fmt(s.us.expected),
                      ]
                    },
                  )}
                />
              )}
            </section>
          </div>
          <section className="panel">
            <header>
              <h2>Player leaders</h2>
              <small>GP counts observed appearances</small>
            </header>
            <Table
              heads={[
                'Player',
                'GP',
                'G',
                'A',
                'PTS',
                'SOG',
                'SH%',
                'PIM',
                'FO W–L',
                'FO%',
                'TOI',
                'PTS/60',
                '+/−',
                'CF–CA',
                'On-ice xG±',
              ]}
              rows={roster
                .filter((p) => !f.player || p.id === f.player)
                .map((p) => {
                  const a = individual(data, p.id),
                    b = selectedGames
                      .filter((x) =>
                        data.some(
                          (e) =>
                            e.game === x.id &&
                            (e.ice.includes(p.id) || e.player === p.id || e.helpers.includes(p.id)),
                        ),
                      )
                      .map((x) =>
                        shifts(
                          sample,
                          x.id === g.id ? { ...x, status: room.clock.status } : x,
                          p.id,
                          seconds(x),
                        ),
                      )
                  const known = b.length > 0 && b.every((j) => j.valid) && !Object.values(f).some(Boolean)
                  const toi = known ? b.reduce((n, s) => n + s.total!, 0) : null
                  return [
                    '#' + p.number + ' ' + p.name,
                    a.gp || null,
                    ...(a.gp
                      ? [
                          a.goals,
                          a.assists,
                          a.points,
                          a.sog,
                          fmt(a.shooting),
                          a.pim,
                          a.won + '–' + a.lost,
                          fmt(a.fo),
                        ]
                      : Array(8).fill(null)),
                    toi !== null ? mmss(toi) : null,
                    fmt(per60(a.points, toi ?? 0)),
                    known ? b.reduce((n, s) => n + s.plus!, 0) : null,
                    known ? b.reduce((n, s) => n + s.on!.us.cf - s.on!.them.cf, 0) : null,
                    known && b.every((j) => j.on!.delta !== null)
                      ? fmt(b.reduce((n, s) => n + s.on!.delta!, 0))
                      : null,
                  ]
                })
                .sort((a, b) => Number(b[4]) - Number(a[4]))}
            />
          </section>
          {!research && (
            <PlayerBreakdown sample={sample} games={selectedGames} seconds={seconds} focus={f.player} />
          )}
          <section className="panel">
            <header>
              <h2>Line performance</h2>
            </header>
            <Table
              heads={['Unit', 'Players', 'Shared events', 'Shot diff.', 'xG diff.']}
              rows={lines.map((l) => {
                const b = data.filter(
                    (e) => l.players.every((i) => e.ice.includes(i)) && !e.type.startsWith('Shift'),
                  ),
                  s = compare(b)
                return [
                  l.name,
                  l.players.map((i) => player(i)?.number).join(' / '),
                  b.length || null,
                  b.length ? s.us.sog - s.them.sog : null,
                  fmt(s.delta),
                ]
              })}
            />
          </section>
          {seasonView && (
            <section className="panel">
              <h2>Game comparisons</h2>
              <Table
                heads={['Date', 'Opponent', 'Official', 'Tracked', 'Shot diff.', 'xG diff.', 'CF%', 'PP%']}
                rows={gameRows}
              />
            </section>
          )}
          {research && (
            <section className="panel stack">
              <h2>Research dataset</h2>
              <p>
                {seq.possessions} closed possession intervals ·{' '}
                {seq.possessions
                  ? mmss(seq.seconds) + ' team / ' + mmss(seq.against) + ' opposition'
                  : 'No possession durations available'}{' '}
                · {q.matched} video timestamps
              </p>
              <div className="row">
                {[0, 1].map((i) => (
                  <Options
                    key={i}
                    label={i ? 'Denominator' : 'Numerator'}
                    list={Object.keys(metrics)}
                    value={ratio[i]}
                    change={(v) => ratioTo(ratio.map((j, k) => (i === k ? v : j)))}
                  />
                ))}
                <strong>
                  {ratio.join(' / ')} ={' '}
                  {metrics[ratio[1]] ? fmt(metrics[ratio[0]] / metrics[ratio[1]], 4) : '—'}
                </strong>
              </div>
              <h3>Baseline calibration · descriptive only</h3>
              <Table
                heads={['Probability bin', 'N', 'Mean xG', 'Goal rate']}
                rows={calibration(data).map((b) => [
                  b.low + '–' + b.hi,
                  b.n,
                  fmt(b.expected, 3),
                  fmt(b.observed, 3),
                ])}
              />
              {!seasonView && (
                <div className="row">
                  {can(t.role, 'track') && (
                    <button
                      disabled={!data.length || !!room.count}
                      onClick={() => {
                        const name = prompt('Version name')
                        if (name)
                          void save('dataset', {
                            name,
                            game: g.id,
                            through: Math.max(...room.events.map((e) => e.seq)),
                            spec: JSON.stringify({ model, f, ratio }),
                          })
                      }}
                    >
                      Save version
                    </button>
                  )}
                  <Options
                    label="Version"
                    value={version}
                    list={[
                      ['', 'Current revisions'],
                      ...w.datasets.filter((d) => d.game === g.id).map((d) => [d.id, d.name]),
                    ]}
                    change={(v) => {
                      versionTo(v)
                      const d = w.datasets.find((x) => x.id === v)
                      if (d) {
                        const spec = JSON.parse(d.spec)
                        filter(spec.f)
                        ratioTo(spec.ratio)
                      }
                    }}
                  />
                </div>
              )}
              <Table
                heads={['Game', 'Period', 'Clock', 'Event', 'Player', 'xG', 'Sequence']}
                rows={data.map((e) => [
                  games.find((x) => x.id === e.game)?.date,
                  e.period,
                  mmss(e.clock),
                  e.type,
                  player(e.goalie ?? e.player)?.name,
                  fmt(xg(e)),
                  e.seq,
                ])}
              />
            </section>
          )}
          <section className="panel stack">
            <h2>Coaching observations and bookmarks</h2>
            {selectedGames.map((x) => (
              <div key={x.id}>
                <b>
                  {x.date} · {x.rival}
                </b>
                <p>{x.notes || ''}</p>
                {w.notes
                  .filter((n) => n.game === x.id)
                  .map((n) => (
                    <p key={n.id}>
                      {n.kind} · {n.body}
                    </p>
                  ))}
                {w.bookmarks
                  .filter((n) => n.game === x.id)
                  .map((n) => (
                    <p key={n.id}>
                      {mmss(n.seconds)} · {n.body}
                    </p>
                  ))}
              </div>
            ))}
          </section>
          {!seasonView && !research && (
            <section className="panel">
              <h2>Timeline</h2>
              <Feed rows={data} limit={Infinity} />
            </section>
          )}
        </>
      )}
    </div>
  )
}
