import { useState } from 'react'
import { Plus, Upload, Pencil, ChevronRight, UserPlus, Download } from 'lucide-react'
import { useApp } from '../frontend/context'
import { can, roles, type Player, type Game, type Line, type Play } from '../shared/types'
import { player, fixture } from '../api/records'
import { parseCSV, parsePlay, csv, download } from '../shared/data'
import { api, logout } from '../offline/store'
import { individual } from '../analytics/stats'
const gameKinds = ['Regular season', 'Preseason', 'Playoff', 'Exhibition']
const positions = ['C', 'LW', 'RW', 'D', 'G', 'F']
const hands = ['L', 'R', 'Unknown']
function Field({
  title,
  name,
  initial = '',
  options,
  type = 'text',
  min = 0,
  max = 99,
}: {
  title: string
  name: string
  initial?: string | number
  options?: string[]
  type?: string
  min?: number
  max?: number
}) {
  return (
    <label>
      {title}
      {options ? (
        <select name={name} defaultValue={initial}>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input name={name} defaultValue={initial} type={type} min={min} max={max} required />
      )}
    </label>
  )
}
function PlayerForm({ p }: { p?: Player }) {
  const { season, save, w } = useApp()
  const [existing, select] = useState('')
  const old = w.players.find((x) => x.id === existing)
  return (
    <form
      key={existing}
      onSubmit={(e) => {
        e.preventDefault()
        const b = Object.fromEntries(new FormData(e.currentTarget))
        void save('player', { ...b, id: p?.id || old?.id, season, number: Number(b.number) })
      }}
    >
      {!p && (
        <label>
          Player record
          <select value={existing} onChange={(e) => select(e.target.value)}>
            <option value="">New player</option>
            {w.players
              .filter(
                (x, i, a) =>
                  !a.some((y) => y.id === x.id && y.season === season) &&
                  a.findIndex((y) => y.id === x.id) === i,
              )
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <Field name="name" title="Full name" initial={p?.name ?? old?.name} />
      <Field name="number" title="Jersey number" type="number" initial={p?.number ?? old?.number} />
      <div className="pair">
        <Field name="pos" title="Position" options={positions} initial={p?.pos ?? old?.pos} />
        <Field name="hand" title="Shoots" options={hands} initial={p?.hand ?? old?.hand ?? 'Unknown'} />
      </div>
      <button className="primary">Save player</button>
    </form>
  )
}
function GameForm({ x }: { x?: Game }) {
  const { season, save, choose } = useApp()
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        const b = Object.fromEntries(new FormData(e.currentTarget))
        const id = await save('game', {
          ...b,
          id: x?.id,
          season,
          minutes: x?.minutes ?? Number(b.minutes),
          periods: x?.periods ?? Number(b.periods),
          ot: x?.ot ?? Number(b.ot),
          home: b.home === 'Home',
          official: b.official || null,
        })
        if (id) choose(id)
      }}
    >
      <Field name="rival" title="Opponent" initial={x?.rival} />
      <div className="pair">
        <Field
          name="date"
          title="Date"
          type="date"
          initial={x?.date ?? new Date().toISOString().slice(0, 10)}
        />
        <Field
          title="Venue"
          name="home"
          options={['Home', 'Away']}
          initial={x && !x.home ? 'Away' : 'Home'}
        />
      </div>
      <Field title="Game type" name="kind" options={gameKinds} initial={x?.kind} />
      {!x && (
        <>
          <div className="pair">
            <Field title="Periods" name="periods" type="number" initial={3} min={1} max={10} />
            <Field title="Minutes per period" name="minutes" type="number" initial={20} min={1} max={60} />
          </div>
          <Field title="Overtime minutes (0 disables)" name="ot" type="number" initial={5} max={60} />
        </>
      )}
      <label>
        Official score, team first (optional)
        <input
          placeholder="3-2"
          pattern="[0-9]{1,2}-[0-9]{1,2}"
          name="official"
          defaultValue={x?.official ?? ''}
        />
      </label>
      <label>
        Game notes
        <textarea name="notes" maxLength={1500} defaultValue={x?.notes} />
      </label>
      <button className="primary">Save game</button>
    </form>
  )
}
function Unit({ l }: { l?: Line }) {
  const { season, roster, save } = useApp()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const b = new FormData(e.currentTarget)
        void save('line', {
          id: l?.id,
          name: b.get('name'),
          kind: b.get('kind'),
          season,
          players: b.getAll('players'),
        })
      }}
    >
      <Field title="Unit name" name="name" initial={l?.name} />
      <Field
        title="Assignment"
        name="kind"
        options={['Forwards', 'Defense', 'Power play', 'Penalty kill', 'Starters']}
        initial={l?.kind}
      />
      <div className="pair">
        {roster.map((p) => (
          <label key={p.id} className="inline">
            <input type="checkbox" name="players" value={p.id} defaultChecked={l?.players.includes(p.id)} />#
            {p.number} {p.name}
          </label>
        ))}
      </div>
      <button className="primary">Save unit</button>
    </form>
  )
}
export function Importer({ kind }: { kind: 'player' | 'game' | 'events' }) {
  const { season, roster, games, events, t, refresh, room, close, notify } = useApp()
  const [rows, set] = useState<unknown[]>([]),
    [errors, fail] = useState<string[]>([]),
    [busy, start] = useState(false)
  const format =
    kind === 'game'
      ? 'rival,date,home,kind,minutes,periods,ot,official'
      : kind === 'player'
        ? 'name,number,pos,hand'
        : 'id,type,side,period,clock,strength,player,xy'
  async function preview(f: File) {
    set([])
    fail([])
    if (f.size > 2000000) return fail(['Limit 2 MB'])
    try {
      const a = parseCSV(await f.text()),
        seen = new Set<string>(),
        issues: string[] = []
      const result = a.map((r, i) => {
        try {
          if (kind === 'game' && !['true', 'Home', '1', 'false', 'Away', '0'].includes(r.home))
            throw Error('Invalid home flag')
          if (kind !== 'events' && r.id) throw Error('Remove IDs when importing new records')
          const b =
            kind === 'events'
              ? parsePlay(r)
              : kind === 'player'
                ? player.parse({ ...r, season, number: r.number === '' ? NaN : Number(r.number) })
                : fixture.parse({
                    ...r,
                    season,
                    home: ['1', 'true', 'Home'].includes(r.home),
                    minutes: +r.minutes,
                    periods: +r.periods,
                    ot: +r.ot,
                    official: r.official || null,
                  })
          const key = 'number' in b ? String(b.number) : 'rival' in b ? b.rival.toLowerCase() + b.date : b.id
          if (
            seen.has(key) ||
            ('number' in b
              ? roster.some((p) => p.number === b.number)
              : 'rival' in b
                ? games.some((x) => x.rival.toLowerCase() + x.date === key)
                : events.some((e) => e.id === key))
          )
            throw Error('Duplicate')
          if (
            'type' in b &&
            [b.player, ...b.ice, ...b.helpers].some((id) => id && !roster.some((p) => p.id === id))
          )
            throw Error('Unknown player ID')
          seen.add(key)
          return b
        } catch (e) {
          issues.push('Row ' + (i + 2) + ' · ' + (e as Error).message.slice(0, 120))
        }
      })
      set(result.filter(Boolean))
      fail(issues)
    } catch (e) {
      fail([String(e)])
    }
  }
  async function run() {
    start(true)
    let completed = 0
    try {
      if (kind === 'events') {
        await room.importPlays(rows as Play[])
      } else {
        for (let i = 0; i < rows.length; i += 15) {
          const batch = rows.slice(i, i + 15)
          await api('/t/' + t.id + '/records/' + kind, batch)
          completed += batch.length
        }
        await refresh()
      }
      notify(rows.length + (kind === 'events' ? ' events queued' : ' rows imported'))
      close()
    } catch (e) {
      fail([completed + ' rows confirmed. ' + (e as Error).message])
      await refresh()
    } finally {
      start(false)
    }
  }
  return (
    <div className="stack">
      <p>CSV headers</p>
      <code>{format}</code>
      <input type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && preview(e.target.files[0])} />
      <p>
        {rows.length} valid · {errors.length} errors
      </p>
      {errors.slice(0, 5).map((e) => (
        <p role="alert" key={e}>
          {e}
        </p>
      ))}
      <pre>
        {rows
          .slice(0, 3)
          .map((r) => JSON.stringify(r))
          .join('\n')}
      </pre>
      <button disabled={busy || !rows.length || !!errors.length} className="primary" onClick={run}>
        Import {rows.length} rows
      </button>
    </div>
  )
}
function Settings() {
  const { t, save, me, w, newTeam, changeSeason, season, notify, theme, toggle } = useApp()
  const [logo, set] = useState(t.logo)
  return (
    <div className="grid">
      <section className="panel stack">
        <header>
          <h2>Team settings</h2>
          <button onClick={newTeam}>
            <Plus /> New team
          </button>
        </header>
        {can(t.role, 'manage') && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void save('team', { ...Object.fromEntries(new FormData(e.currentTarget)), logo })
              }}
            >
              <Field name="name" initial={t.name} title="Team name" />
              <Field name="color" type="color" initial={t.color} title="Team color" />
              {me.files && (
                <label>
                  Team logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      const r = await fetch('/api/t/' + t.id + '/files', {
                        method: 'POST',
                        headers: { 'X-RinkIQ': '1', 'Content-Type': f.type },
                        body: f,
                      })
                      if (r.ok) set(((await r.json()) as any).id)
                      else notify('Unable to upload logo')
                    }}
                  />
                </label>
              )}
              <button className="primary">Save team</button>
            </form>
            <h2>Seasons</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const b = new FormData(e.currentTarget),
                  id = await save('season', { name: b.get('name'), id: b.get('id') || undefined })
                if (id) changeSeason(id)
              }}
            >
              <select name="id" aria-label="Season action">
                <option value="">Create season</option>
                <option value={season}>Rename current season</option>
              </select>
              <Field name="name" title="Season name" />
              <button>Save season</button>
            </form>
          </>
        )}
        <h2>This device</h2>
        <p>
          {me.stage} · {me.email} · {t.role}
        </p>
        <button onClick={toggle}>Theme · {theme}</button>
        <button onClick={logout}>Clear private data and sign out</button>
      </section>
      <section className="panel stack">
        <h2>Staff access</h2>
        {w.staff.map((s) => (
          <div className="row" key={s.email}>
            <span>{s.email}</span>
            <b>{s.role}</b>
          </div>
        ))}
        {can(t.role, 'invite') && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void save('invite', Object.fromEntries(new FormData(e.currentTarget)))
            }}
          >
            <Field type="email" title="Staff email" name="email" />
            <Field title="Permission" name="role" options={[...roles.slice(1), 'remove']} initial="viewer" />
            <button>
              <UserPlus />
              Assign access
            </button>
            <p className="sub">
              Preauthorizes a verified identity. Add this address to the Cloudflare Access allowlist
              separately. No email is sent.
            </p>
          </form>
        )}
        <h2>Connected services</h2>
        <p>
          Private files · {me.files ? 'Configured' : 'Disabled'}
          <br />
          Cloudflare Stream · {me.stream ? 'Configured' : 'Disabled'}
        </p>
      </section>
    </div>
  )
}
export default function Management() {
  const { page, t, games, roster, lines, w, modal, choose, go, player, plays, g, room, refresh } = useApp()
  if (page === 'Settings') return <Settings />
  const add = can(t.role, 'coach')
  if (page === 'Games')
    return (
      <section className="panel stack">
        <header>
          <h2>Game schedule</h2>
          <button onClick={refresh}>Refresh</button>
          {can(t.role, 'track') && (
            <>
              <button onClick={() => modal('Import schedule', <Importer kind="game" />)}>
                <Upload />
                CSV
              </button>
              <button className="primary" onClick={() => modal('Schedule game', <GameForm />)}>
                <Plus />
                Add game
              </button>
            </>
          )}
        </header>
        {!games.length && <p>No games this season.</p>}
        {games.map((x) => (
          <div className="listrow" key={x.id}>
            <div>
              <h3>
                {x.home ? 'vs' : '@'} {x.rival}
              </h3>
              <small>
                {x.date} · {x.kind} · {x.minutes} min × {x.periods}
              </small>
            </div>
            <div>
              <b>{x.id === g.id ? room.clock.status : x.status}</b>
              <small>
                {x.official
                  ? 'Official ' + x.official
                  : x.id === g.id && plays.length
                    ? 'Tracked ' +
                      plays.filter((e) => e.type === 'Goal' && e.side === 'us').length +
                      '–' +
                      plays.filter((e) => e.type === 'Goal' && e.side === 'them').length
                    : x.ga != null || x.gf != null
                      ? 'Tracked ' + (x.gf ?? 0) + '–' + (x.ga ?? 0)
                      : 'No data'}
              </small>
            </div>
            {can(t.role, 'track') && (
              <button aria-label="Edit game" onClick={() => modal('Game details', <GameForm x={x} />)}>
                <Pencil />
              </button>
            )}
            <button
              onClick={() => {
                choose(x.id)
                go('Live Tracker')
              }}
            >
              Open <ChevronRight />
            </button>
          </div>
        ))}
      </section>
    )
  return (
    <div className="stack">
      <section className="panel">
        <header>
          <h2>Roster · {roster.length}</h2>
          <button
            onClick={() =>
              download(
                'roster.csv',
                csv(roster.map(({ name, pos, number, hand }) => ({ name, number, pos, hand }))),
                'text/csv',
              )
            }
          >
            <Download />
            CSV
          </button>
          {add && (
            <>
              <button onClick={() => modal('Import roster', <Importer kind="player" />)}>
                <Upload />
                Import
              </button>
              <button className="primary" onClick={() => modal('Add player', <PlayerForm />)}>
                <Plus />
                Add player
              </button>
            </>
          )}
        </header>
        {!roster.length && <p>No players yet. Add a player or import a CSV.</p>}
        <div className="roster">
          {roster.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                const a = individual(plays, p.id)
                modal(
                  p.name,
                  <div className="stack">
                    <h3>
                      #{p.number} · {p.pos} · Shoots {p.hand}
                    </h3>
                    <p>
                      Current game ·{' '}
                      {a.gp ? a.goals + ' G · ' + a.assists + ' A · ' + a.sog + ' SOG' : 'No observations'}
                    </p>
                    <p>
                      Assignments ·{' '}
                      {lines
                        .filter((l) => l.players.includes(p.id))
                        .map((l) => l.name)
                        .join(', ') || 'None'}
                    </p>
                    <p>
                      Seasons ·{' '}
                      {w.players
                        .filter((j) => j.id === p.id)
                        .map((x) => w.seasons.find((i) => i.id === x.season)?.name)
                        .join(', ')}
                    </p>
                    {w.notes
                      .filter((n) => n.player === p.id)
                      .map((n) => (
                        <p key={n.id}>{n.body}</p>
                      ))}
                    {add && <PlayerForm p={p} />}
                  </div>,
                )
              }}
            >
              <strong>{p.number}</strong>
              <div>
                {p.name}
                <small>
                  {p.pos} · {p.hand}
                </small>
              </div>
              <ChevronRight />
            </button>
          ))}
        </div>
      </section>
      <section className="panel">
        <header>
          <h2>Lines and pairings</h2>
          {add && (
            <button onClick={() => modal('New unit', <Unit />)}>
              <Plus />
              New unit
            </button>
          )}
        </header>
        {lines.map((l) => (
          <div className="listrow" key={l.id}>
            <div>
              <b>{l.name}</b>
              <small>{l.kind}</small>
            </div>
            <p>{l.players.map((i) => '#' + player(i)?.number).join(' · ')}</p>
            {add && (
              <button onClick={() => modal('Edit unit', <Unit l={l} />)}>
                <Pencil />
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
