import { useState } from 'react'
import { useApp } from '../frontend/context'
import { type Game, type Entry, mmss } from '../shared/types'
import { fmt, individual, per60, shifts } from '../analytics/stats'
import { attempt } from '../models/xg'
import { Rink } from '../components/Rink'
import { Table } from '../components/Table'

export function PlayerBreakdown({
  sample,
  games,
  seconds,
  focus,
}: {
  sample: Entry[]
  games: Game[]
  seconds: (g: Game) => number
  focus: string
}) {
  const { roster, lines, room, g } = useApp()
  const [choice, setChoice] = useState('')
  const p = roster.find((x) => x.id === (focus || choice)) ?? roster[0]
  if (!p) return null
  const a = sample.filter((e) => games.some((x) => x.id === e.game))
  const appearances = games.flatMap((x) => {
    const events = a.filter((e) => e.game === x.id)
    const details = individual(events, p.id)
    if (!details.gp) return []
    const stint = shifts(events, x.id === g.id ? { ...x, status: room.clock.status } : x, p.id, seconds(x))
    return [{ x, details, stint }]
  })
  const own = individual(a, p.id)
  const shots = a.filter((e) => e.player === p.id && attempt(e))
  const timeByStrength = new Map<string, number>()
  for (const { stint } of appearances)
    if (stint.valid) {
      for (const [s, sec] of Object.entries(stint.strength))
        timeByStrength.set(s, (timeByStrength.get(s) ?? 0) + sec)
    }
  const units = lines.filter((l) => l.players.includes(p.id))
  return (
    <section className="panel stack">
      <header>
        <h2>Player dashboard</h2>
        {!focus && (
          <select value={p.id} onChange={(e) => setChoice(e.target.value)} aria-label="Player dashboard">
            {roster.map((x) => (
              <option key={x.id} value={x.id}>
                #{x.number} {x.name}
              </option>
            ))}
          </select>
        )}
      </header>
      <div className="grid">
        <div className="stack">
          <h3>
            #{p.number} {p.name} · {p.pos}
          </h3>
          <p>
            {own.gp
              ? own.gp + ' GP · ' + own.goals + ' G · ' + own.assists + ' A · ' + own.points + ' PTS'
              : 'No recorded appearances'}
          </p>
          <p>{units.map((x) => x.name).join(' · ') || 'No unit assignments'}</p>
          <h4>Strength usage</h4>
          <div className="row">
            {timeByStrength.size
              ? [...timeByStrength].map(([s, sec]) => (
                  <span key={s}>
                    {s} · <b>{mmss(sec)}</b>
                  </span>
                ))
              : 'No complete shift data'}
          </div>
          <small>
            Full games in the selected scope. Only valid shift intervals contribute to usage and on-ice
            totals.
          </small>
        </div>
        <div>
          <Rink events={shots} />
          <p className="sub">
            {shots.filter((e) => e.xy).length} of {shots.length} attempts located
          </p>
        </div>
      </div>
      <Table
        heads={[
          'Game',
          'Opponent',
          'PTS',
          'Shots',
          'Shifts',
          'TOI',
          'Avg shift',
          'Avg rest',
          'PTS/60',
          'On-ice GF–GA',
          'CF–CA',
          'xGF',
          'xGA',
          '+/−',
        ]}
        rows={appearances.map(({ x, details: d, stint: s }) => [
          x.date,
          x.rival,
          d.points,
          d.sog,
          s.n || null,
          s.total === null ? null : mmss(s.total),
          s.average === null ? null : mmss(s.average),
          s.valid && s.rest.length ? mmss(s.rest.reduce((a, b) => a + b, 0) / s.rest.length) : null,
          fmt(per60(d.points, s.total ?? 0)),
          s.on ? s.on.us.goals + '–' + s.on.them.goals : null,
          s.on ? s.on.us.cf + '–' + s.on.them.cf : null,
          fmt(s.on?.us.expected),
          fmt(s.on?.them.expected),
          s.plus,
        ])}
      />
      {(p.pos === 'G' || own.creditedSaves > 0) && (
        <Table
          heads={['Game', 'Tagged saves', 'On-shift saves', 'Save %', 'GAA', 'Goals saved above expected']}
          rows={appearances.map(({ x, details, stint: s }) => {
            const v = s.on?.them
            return [
              x.date,
              details.creditedSaves,
              v?.saves,
              fmt(v?.sv),
              fmt(v?.gaa),
              v?.GAx == null ? null : fmt(-v.GAx),
            ]
          })}
        />
      )}
    </section>
  )
}
