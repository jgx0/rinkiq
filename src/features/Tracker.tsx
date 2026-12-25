import { useEffect, useState, useRef } from 'react'
import {
  Play as PlayIcon,
  Pause,
  Undo2,
  Redo2,
  SlidersHorizontal,
  ArrowRightLeft,
  Target,
  Siren,
  ShieldCheck,
  CircleDot,
  ShieldBan,
  ArrowUpRight,
  ArrowDownLeft,
  MoveRight,
  Crosshair,
  Repeat2,
  Users,
  Timer,
  Plus,
  Scan,
  MessageSquare,
  Flag,
  TrendingUp,
  X,
  Activity,
  Ellipsis,
} from 'lucide-react'
import { useApp } from '../frontend/context'
import { Rink } from '../components/Rink'
import {
  type Entry,
  type Point,
  type Play,
  can,
  uid,
  types,
  strengths,
  remaining,
  mmss,
  length,
  elapsed,
  payload,
} from '../shared/types'
import { compare } from '../analytics/stats'
import { normalize, shot } from '../models/xg'
const icons = [
  Target,
  Siren,
  ShieldCheck,
  CircleDot,
  Flag,
  Scan,
  ShieldBan,
  ArrowDownLeft,
  ArrowUpRight,
  MoveRight,
  MoveRight,
  Crosshair,
  Repeat2,
  TrendingUp,
  Plus,
  X,
  MessageSquare,
  Timer,
]
const keys = ['S', 'G', 'V', 'F', 'P', 'M', 'B', 'T', 'D', 'E', 'X', 'C', 'R', 'A']
const modes = ['Quick', 'Basic', 'Advanced', 'Full']
const names: Record<string, string> = {
  Shot: 'Shot on goal',
  Miss: 'Missed shot',
  Block: 'Blocked shot',
  Entry: 'Zone entry',
  Exit: 'Zone exit',
}
function ClockForm() {
  const { g, room, close } = useApp(),
    c = room.clock
  const [p, set] = useState(c.period),
    [s, change] = useState(mmss(remaining(c, room.now)))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const [m, sec] = s.split(':').map(Number)
        if (sec > 59 || 60 * m + sec > length(g, p)) return alert('Time exceeds the period length.')
        void room.clockEdit({ ...c, period: p, remaining: m * 60 + sec, status: 'Live', running: 0 })
        close()
      }}
    >
      <label>
        Period
        <select
          value={p}
          onChange={(e) => {
            set(+e.target.value)
            change(mmss(length(g, +e.target.value)))
          }}
        >
          {Array.from({ length: g.periods + (g.ot ? 1 : 0) }, (_, i) => (
            <option key={i} value={i + 1}>
              {i < g.periods ? 'Period ' + (i + 1) : 'Overtime'}
            </option>
          ))}
        </select>
      </label>
      <label>
        Time remaining
        <input value={s} onChange={(e) => change(e.target.value)} required pattern="[0-9]{1,2}:[0-5][0-9]" />
      </label>
      <button className="primary">{c.status === 'Final' ? 'Reopen game' : 'Set clock'}</button>
      {c.status !== 'Final' && (
        <button
          type="button"
          onClick={() => {
            if (confirm('Finish this game?')) {
              void room.clockEdit({ ...c, remaining: remaining(c, room.now), running: 0, status: 'Final' })
              close()
            }
          }}
        >
          End game
        </button>
      )}
    </form>
  )
}
export function Score({ controls = true }: { controls?: boolean }) {
  const { g, t, room, plays, modal } = useApp(),
    c = room.clock,
    secs = remaining(c, room.now)
  const a = compare(plays),
    editable = controls && can(t.role, 'track') && room.loaded
  const toggle = () => room.clockEdit({ ...c, running: +!c.running, remaining: secs, status: 'Live' })
  function team(away: boolean) {
    const stat = away ? a.them : a.us
    return (
      <div className={'club ' + (away ? 'away' : '')}>
        {t.logo && !away ? <img width="60" src={'/api/t/' + t.id + '/files/' + t.logo} alt="" /> : null}
        <div>
          <small>{!!g.home !== away ? 'Home' : 'Away'}</small>
          <strong>{away ? g.rival : t.name}</strong>
          <span>{stat.sog} SOG</span>
        </div>
        <b>{stat.goals}</b>
      </div>
    )
  }
  return (
    <div className="score">
      {team(false)}
      <div className="clock">
        <div>
          <span className={c.status === 'Live' ? 'live' : ''}>{c.status}</span>
          <span>{c.period > g.periods ? 'OT' : 'PER ' + c.period}</span>
        </div>
        <button
          disabled={!editable}
          title="Edit game clock"
          onClick={() => modal('Game clock', <ClockForm />)}
        >
          {mmss(secs)}
        </button>
        {editable &&
          c.status !== 'Final' &&
          (!secs && c.period < g.periods + (g.ot ? 1 : 0) ? (
            <button
              className="run"
              onClick={() =>
                room.clockEdit({
                  ...c,
                  period: c.period + 1,
                  remaining: length(g, c.period + 1),
                  running: 0,
                  status: 'Live',
                })
              }
            >
              {c.period === g.periods ? 'Set OT' : 'Next period'}
            </button>
          ) : (
            <button className="run" disabled={!secs} onClick={toggle} title="Start or pause clock (Space)">
              {c.running ? <Pause /> : <PlayIcon />}
              {c.running ? 'Pause' : 'Start clock'}
            </button>
          ))}
      </div>
      {team(true)}
    </div>
  )
}
export function Editor({ value, base, done }: { value: Play; base: number; done?: () => void }) {
  const { roster, room, close, g, t } = useApp(),
    [e, set] = useState(value)
  const patch = (o: Partial<Play>) => set({ ...e, ...o })
  function select(v: string, items: string[], fn: (s: string) => void, placeholder?: string) {
    return (
      <select value={v} onChange={(s) => fn(s.target.value)}>
        {placeholder && <option value="">{placeholder}</option>}
        {items.map((i) => (
          <option key={i}>{i}</option>
        ))}
      </select>
    )
  }
  const pick = (v: string | undefined, fn: (s: string) => void) => (
    <select value={v || ''} onChange={(s) => fn(s.target.value)}>
      <option value="">Unassigned</option>
      {roster.map((p) => (
        <option key={p.id} value={p.id}>
          #{p.number} {p.name}
        </option>
      ))}
    </select>
  )
  return (
    <form
      onSubmit={async (ev) => {
        ev.preventDefault()
        if (e.type.startsWith('Shift') && !e.player) return alert('Choose a player for this shift.')
        if (e.clock > length(g, e.period)) return alert('Time exceeds this period.')
        if (
          new Set([e.player, ...e.helpers].filter(Boolean)).size !==
          [e.player, ...e.helpers].filter(Boolean).length
        )
          return alert('Select different players.')
        await room.commit(e, base)
        done?.()
        close()
      }}
    >
      <div className="pair">
        <label>Event{select(e.type, [...types], (v) => patch({ type: v as Play['type'] }))}</label>
        <label>
          {e.type === 'Save' ? 'Shooting team' : 'Team'}
          <select
            value={e.side}
            onChange={(a) =>
              patch({
                side: a.target.value as Play['side'],
                player: null,
                helpers: [],
                xy: e.xy ? normalize(e.xy, true) : null,
              })
            }
          >
            <option value="us">{t.name}</option>
            <option value="them">{g.rival}</option>
          </select>
        </label>
      </div>
      <div className="pair">
        <label>
          Period
          <input
            type="number"
            min={1}
            max={g.periods + (g.ot ? 1 : 0)}
            value={e.period}
            onChange={(s) => patch({ period: +s.target.value })}
          />
        </label>
        <label>
          Clock (mm:ss)
          <input
            defaultValue={mmss(e.clock)}
            required
            pattern="[0-9]{1,2}:[0-5][0-9]"
            onChange={(s) => {
              const [m, v] = s.target.value.split(':').map(Number)
              if (v >= 0) patch({ clock: m * 60 + v })
            }}
          />
        </label>
      </div>
      {e.side === 'us' && <label>Player{pick(e.player ?? '', (v) => patch({ player: v || null }))}</label>}
      {e.side === 'us' && e.type === 'Goal' && (
        <div className="pair">
          {[0, 1].map((i) => (
            <label key={i}>
              Assist {i + 1}
              {pick(e.helpers[i], (v) => {
                const a = [...e.helpers]
                a[i] = v
                patch({ helpers: a.filter(Boolean) })
              })}
            </label>
          ))}
        </div>
      )}
      {e.type === 'Penalty' && (
        <label>
          Penalty minutes
          <input
            type="number"
            min="1"
            max="60"
            required
            value={e.minutes ?? ''}
            onChange={(s) => patch({ minutes: +s.target.value })}
          />
        </label>
      )}
      {['Faceoff', 'Entry', 'Exit', 'Pass'].includes(e.type) && (
        <label>
          Result
          <select
            required
            value={e.result || ''}
            onChange={(a) => patch({ result: a.target.value as Play['result'] })}
          >
            <option value="">Select result</option>
            {(e.type === 'Faceoff'
              ? ['Won', 'Lost']
              : e.type === 'Pass'
                ? ['Complete', 'Incomplete']
                : ['Controlled', 'Dump', 'Failed']
            ).map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Strength{select(e.strength, [...strengths], (v) => patch({ strength: v as Play['strength'] }))}
      </label>
      {['Shot', 'Goal', 'Miss', 'Block', 'Save'].includes(e.type) && (
        <>
          <label>
            Shot type
            {select(
              e.shot ?? '',
              ['Wrist', 'Slap', 'Snap', 'Tip', 'Backhand', 'Wrap'],
              (v) => patch({ shot: (v as Play['shot']) || undefined }),
              'Unknown',
            )}
          </label>
          <div className="row">
            {(['rush', 'rebound', 'movement'] as const).map((k) => (
              <label className="inline" key={k}>
                <input type="checkbox" checked={!!e[k]} onChange={() => patch({ [k]: !e[k] })} />
                {k}
              </label>
            ))}
          </div>
        </>
      )}
      <Rink
        marker={e.xy}
        events={e.to ? [e] : []}
        onTap={(p) => patch(e.type === 'Pass' && e.xy && !e.to ? { to: p } : { xy: p, to: null })}
      />
      <button type="button" onClick={() => patch({ xy: null, to: null })}>
        Clear location
      </button>
      <label>
        Note
        <input maxLength={500} value={e.text ?? ''} onChange={(s) => patch({ text: s.target.value })} />
      </label>
      <button className="primary">Save event</button>
      {base > 0 && (
        <button
          type="button"
          onClick={() => {
            void room.commit({ ...value, removed: true }, base)
            close()
          }}
        >
          Remove event
        </button>
      )}
    </form>
  )
}
// Saves are stored as attempts by the shooting side.
const actor = (e: Play) => (e.type === 'Save' ? (e.side === 'them' ? 'us' : 'them') : e.side)

function GoalCredit({ entry }: { entry: Entry }) {
  const { roster, room, modal, close } = useApp()
  const [scorer, setScorer] = useState(entry.player)
  const [assists, setAssists] = useState(entry.helpers)
  const [busy, setBusy] = useState(false)
  const updated = { ...payload(entry), player: scorer, helpers: assists }
  return (
    <div className="stack">
      <p>
        {scorer
          ? 'Tap up to two assists in order. Tap a selected number again to clear it.'
          : 'Tap the scorer, then up to two assists.'}
      </p>
      <div className="shirts picker">
        {roster.map((p) => {
          const goal = p.id === scorer,
            pos = assists.indexOf(p.id)
          return (
            <button
              key={p.id}
              aria-pressed={goal || pos >= 0}
              disabled={busy || (!goal && pos < 0 && !!scorer && assists.length >= 2)}
              onClick={() => {
                if (goal) setScorer(null)
                else if (pos >= 0) setAssists(assists.filter((id) => id !== p.id))
                else if (!scorer) setScorer(p.id)
                else setAssists([...assists, p.id])
              }}
            >
              {p.number}
              <small>{goal ? 'Goal' : pos >= 0 ? 'Assist ' + (pos + 1) : p.name.split(' ').at(-1)}</small>
            </button>
          )
        })}
      </div>
      <button
        disabled={busy}
        className="primary"
        onClick={async () => {
          setBusy(true)
          try {
            await room.commit(updated, entry.rev)
            close()
          } catch {
            setBusy(false)
            alert('Could not save changes on this device.')
          }
        }}
      >
        Save credits
      </button>
      <button
        disabled={busy}
        onClick={() => modal('Edit event', <Editor value={updated} base={entry.rev} />)}
      >
        Edit full event
      </button>
    </div>
  )
}
export function Feed({ rows, limit = 9 }: { rows: Entry[]; limit?: number }) {
  const { t, g, player, modal } = useApp()
  return (
    <div className="feed">
      {[...rows]
        .reverse()
        .slice(0, limit)
        .map((e) => {
          const Icon = icons[types.indexOf(e.type)],
            p = player(e.player)
          return (
            <button
              key={e.id}
              disabled={!can(t.role, 'track')}
              onClick={() => modal('Edit event', <Editor value={payload(e)} base={e.rev} />)}
            >
              <div className={'symbol ' + (e.type === 'Goal' ? 'goal' : e.side)}>
                <Icon size={17} />
              </div>
              <div>
                <b>
                  {names[e.type] || e.type}
                  {e.result ? ' · ' + e.result : ''}
                </b>
                <small>{p ? '#' + p.number + ' ' + p.name : actor(e) === 'us' ? t.name : g.rival}</small>
              </div>
              <div className="stamp">
                {mmss(e.clock)}
                <small>P{e.period}</small>
              </div>
            </button>
          )
        })}
      {!rows.length && <p className="empty">No events recorded yet.</p>}
    </div>
  )
}
export function Tracker() {
  const { room, g, t, roster, plays, events, player, lines, modal, close, notify } = useApp()
  const digits = useRef({ key: '', when: 0 })
  const [phone, setPhone] = useState(() => matchMedia('(max-width: 790px)').matches)
  useEffect(() => {
    const query = matchMedia('(max-width: 790px)')
    const update = () => setPhone(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const [preferences, prefer] = useState({
    phone: localStorage.phoneMode || 'Quick',
    desk: localStorage.mode || 'Advanced',
  })
  const mode = phone ? preferences.phone : preferences.desk
  const quick = mode === 'Quick'
  const [side, sideTo] = useState<Play['side']>('us'),
    [who, pick] = useState<string | null>(null),
    [xy, mark] = useState<Point | null>(null),
    [strength, setStrength] = useState<Play['strength']>('5v5'),
    [firstLeft, reverse] = useState(localStorage[g.id + 'left'] === 'yes'),
    [period, setPeriod] = useState(0),
    [bench, show] = useState(false),
    [hidden, hide] = useState<string[]>(JSON.parse(localStorage.buttons || '[]')),
    [redo, setRedo] = useState<string[]>([])
  const c = room.clock,
    clock = remaining(c, room.now),
    at = elapsed(g, c.period, clock),
    flip = (c.period % 2 === 0) !== firstLeft
  useEffect(() => {
    mark(null)
    pick(null)
    setPeriod(0)
  }, [c.period])
  const rows = plays.filter((e) => !period || e.period === period)
  // One pass for the live bench. Detailed per-skater stats belong in reports.
  const active = new Map<string, number>()
  for (const e of plays) {
    if (!e.player || !e.type.startsWith('Shift')) continue
    const when = elapsed(g, e.period, e.clock)
    if (when > at) break
    if (e.type === 'Shift on') active.set(e.player, when)
    else active.delete(e.player)
  }
  const skaters = roster
    .map((p) => ({ ...p, start: active.get(p.id) ?? null }))
    .sort((a, b) => a.number - b.number)
  const ice = [...active.keys()]
  const canWrite = can(t.role, 'track') && room.loaded
  const all = types
    .slice(0, [18, 5, 13, 18][modes.indexOf(mode)])
    .filter((v) => !hidden.includes(v) && !v.startsWith('Shift'))
  const last = room.events.reduce<Entry | undefined>((latest, e) => {
    if (e.removed) return latest
    if (!latest || !e.seq || (latest.seq && e.seq > latest.seq)) return e
    return latest
  }, undefined)
  function selectPlayer(id: string | null) {
    sideTo('us')
    pick(who === id ? null : id)
  }
  const jerseys = skaters.map((p) => (
    <button
      key={p.id}
      title={'#' + p.number + ' ' + p.name}
      aria-label={'Select #' + p.number + ' ' + p.name}
      aria-pressed={who === p.id}
      className={active.has(p.id) ? 'on-ice' : ''}
      onClick={() => {
        selectPlayer(p.id)
        close()
      }}
    >
      {p.number}
      <small>{p.name.split(' ').at(-1)}</small>
    </button>
  ))
  function draft(type: Play['type']): Play {
    const team = type === 'Save' ? (side === 'us' ? 'them' : 'us') : side
    return {
      id: uid(),
      type,
      period: c.period,
      clock,
      side: team,
      strength,
      xy: xy ? normalize(xy, (team === 'them') !== flip) : null,
      player: team === 'us' && type !== 'Save' ? who : null,
      helpers: [],
      ice,
      removed: false,
    }
  }
  function reset() {
    digits.current.key = ''
    mark(null)
    pick(null)
    setRedo([])
  }
  function savePlay(e: Play) {
    if (!canWrite) return
    void room.commit(e).catch(() => notify('Could not save to this device. Check available storage.'))
    reset()
    close()
  }
  function record(type: Play['type'], result?: Play['result'], minutes?: number) {
    if (!canWrite) return
    const e = draft(type)
    const details = () => modal('Record ' + type.toLowerCase(), <Editor value={e} base={0} done={reset} />)
    if (type === 'Observation') return details()
    if (result) return savePlay({ ...e, result })
    if (minutes) return savePlay({ ...e, minutes })
    const choices: Partial<Record<Play['type'], NonNullable<Play['result']>[]>> = {
      Faceoff: ['Won', 'Lost'],
      Entry: ['Controlled', 'Dump', 'Failed'],
      Exit: ['Controlled', 'Dump', 'Failed'],
      Pass: ['Complete', 'Incomplete'],
    }
    if (choices[type] || type === 'Penalty') {
      // Freeze the timestamp, side and on-ice players at the first tap.
      modal(
        type + ' · ' + mmss(e.clock),
        <div className="stack">
          <div className="row outcomes">
            {type === 'Penalty'
              ? [2, 4, 5, 10].map((n) => (
                  <button key={n} onClick={() => savePlay({ ...e, minutes: n })}>
                    {n} min
                  </button>
                ))
              : choices[type]?.map((v) => (
                  <button key={v} onClick={() => savePlay({ ...e, result: v })}>
                    {v}
                  </button>
                ))}
          </div>
          <button onClick={details}>More details</button>
        </div>,
      )
      return
    }
    savePlay(e)
  }
  function action(k: Play['type'], label: string = k, outcome?: Play['result'], minutes?: number) {
    const i = types.indexOf(k),
      Icon = icons[i]
    return (
      <button
        key={label}
        title={label}
        disabled={!canWrite}
        onClick={() => record(k, outcome, minutes)}
        className={'action a' + i}
      >
        <Icon />
        {label}
        {!quick && keys[i] && <kbd>{outcome === 'Won' ? 'W' : outcome === 'Lost' ? 'L' : keys[i]}</kbd>}
      </button>
    )
  }
  const primary: Play['type'][] = ['Shot', 'Goal', 'Save', 'Miss', 'Block', 'Penalty', 'Faceoff']
  const controls = all.flatMap((k) =>
    k === 'Faceoff' ? [action(k, 'FO won', 'Won'), action(k, 'FO lost', 'Lost')] : [action(k)],
  )
  const quickControls = primary
    .filter((k) => all.includes(k))
    .flatMap((k) =>
      k === 'Faceoff'
        ? [action(k, 'FO won', 'Won'), action(k, 'FO lost', 'Lost')]
        : [k === 'Penalty' ? action(k, '2 min', undefined, 2) : action(k)],
    )
  const changes = (
    <>
      <button title="Undo latest event" disabled={!canWrite || !last} className="square" onClick={undo}>
        <Undo2 />
      </button>
      <button title="Redo" disabled={!canWrite || !redo.length} className="square" onClick={restore}>
        <Redo2 />
      </button>
    </>
  )
  async function substitution(ids: string[], remove = false) {
    const active = ids.filter((id) => ice.includes(id))
    const leaving = remove ? active : [],
      joining = remove ? [] : ids.filter((i) => !ice.includes(i))
    if (ice.length + joining.length - leaving.length > 7)
      return notify('Take players off before adding this unit.')
    setRedo([])
    await room.importPlays(
      [...leaving, ...joining].map((id) => ({
        ...draft(leaving.includes(id) ? 'Shift off' : 'Shift on'),
        side: 'us',
        player: id,
        xy: null,
      })),
    )
  }
  function undo() {
    if (last) {
      void room.commit({ ...payload(last), removed: true }, last.rev)
      setRedo([...redo, last.id])
    }
  }
  function restore() {
    const p = events.find((e) => e.id === redo.at(-1))
    if (p) {
      void room.commit({ ...payload(p), removed: false }, p.rev)
      setRedo(redo.slice(0, -1))
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.repeat ||
        e.altKey ||
        !canWrite ||
        document.querySelector('dialog') ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      )
        return
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault()
          e.shiftKey ? restore() : undo()
        }
        return
      }
      if (e.code === 'Space') {
        e.preventDefault()
        ;(document.querySelector('.run') as HTMLButtonElement)?.click()
        return
      }
      if (/^\d$/.test(e.key)) {
        const number = (Date.now() - digits.current.when < 1000 ? digits.current.key : '') + e.key
        digits.current = { key: number.length === 2 ? '' : number, when: Date.now() }
        const p = skaters.find((p) => p.number === Number(number))
        sideTo('us')
        pick(p?.id ?? null)
        return
      }
      digits.current.key = ''
      if (e.key === 'Escape') {
        mark(null)
        pick(null)
        return
      }
      if (e.key === '[' || e.key === ']') {
        sideTo(e.key === '[' ? 'us' : 'them')
        pick(null)
        return
      }
      if (all.includes('Faceoff') && ['W', 'L'].includes(e.key.toUpperCase()))
        return record('Faceoff', e.key.toUpperCase() === 'W' ? 'Won' : 'Lost')
      const k = types[keys.indexOf(e.key.toUpperCase())]
      if (all.includes(k)) record(k)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return (
    <div className={'stack capture' + (quick ? ' quick' : '')}>
      <Score />
      <div className="tracking">
        <section className="stack">
          <div className="panel map">
            <header>
              <h2>Shot map</h2>
              <span className="direction" title={t.name + ' attacks ' + (flip ? 'left' : 'right')}>
                {flip ? '← ' : ''}Attack{!flip ? ' →' : ''}
              </span>
              <button className="clear-location" disabled={!xy} onClick={() => mark(null)}>
                <X /> Clear
              </button>
              <div className="seg">
                {[0, ...Array.from({ length: Math.max(c.period, g.periods) }, (_, i) => i + 1)].map((x) => (
                  <button key={x} onClick={() => setPeriod(x)} className={period === x ? 'picked' : ''}>
                    {x === 0 ? 'All' : x > g.periods ? 'OT' : 'P' + x}
                  </button>
                ))}
              </div>
              <button
                className="square"
                title="Switch ends"
                onClick={() => {
                  localStorage[g.id + 'left'] = !firstLeft ? 'yes' : 'no'
                  reverse(!firstLeft)
                  mark(null)
                }}
              >
                <ArrowRightLeft />
              </button>
            </header>
            <Rink flip={flip} events={rows.filter(shot)} marker={xy} onTap={(v) => mark(v)} />
            <div className="legend">
              <span>
                <i />
                {t.name}
              </span>
              <span>
                <i />
                {g.rival}
              </span>
              <button onClick={() => mark(null)}>
                {xy ? (
                  <>
                    <X />
                    Clear location
                  </>
                ) : (
                  <>
                    <Crosshair />
                    Tap rink to set location
                  </>
                )}
              </button>
            </div>
          </div>
          <div className="panel actions">
            <header>
              <h2>{quick ? 'Quick capture' : 'Record event'}</h2>
              <select
                aria-label="Tracking mode"
                value={mode}
                onChange={(e) => {
                  const value = e.target.value
                  localStorage[phone ? 'phoneMode' : 'mode'] = value
                  prefer({ ...preferences, [phone ? 'phone' : 'desk']: value })
                  setPeriod(0)
                }}
              >
                {modes.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <button
                className="square"
                title="Customize events"
                onClick={() =>
                  modal(
                    'Visible event buttons',
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        const f = new FormData(e.currentTarget),
                          a = types.filter((k) => !f.has(k))
                        localStorage.buttons = JSON.stringify(a)
                        hide(a)
                        close()
                      }}
                    >
                      <div className="pair">
                        {types
                          .filter((x) => !x.startsWith('Shift'))
                          .map((k) => (
                            <label className="inline" key={k}>
                              <input name={k} defaultChecked={!hidden.includes(k)} type="checkbox" />
                              {k}
                            </label>
                          ))}
                      </div>
                      <button className="primary">Save buttons</button>
                    </form>,
                  )
                }
              >
                <SlidersHorizontal />
              </button>
            </header>
            <div className="bar">
              <div className="seg teams">
                {(['us', 'them'] as const).map((k) => (
                  <button
                    key={k}
                    className={side === k ? 'picked' : ''}
                    aria-pressed={side === k}
                    title={k === 'us' ? t.name + ' ( [ )' : g.rival + ' ( ] )'}
                    onClick={() => {
                      sideTo(k)
                      pick(null)
                    }}
                  >
                    <i />
                    <span>{k === 'us' ? t.name : g.rival}</span>
                  </button>
                ))}
              </div>
              <select
                aria-label="Player"
                value={who || ''}
                onChange={(e) => {
                  sideTo('us')
                  pick(e.target.value || null)
                }}
              >
                <option value="">Select player</option>
                {roster.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.number} {p.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Strength"
                value={strength}
                onChange={(e) => setStrength(e.target.value as Play['strength'])}
              >
                {strengths.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>
            {!!skaters.length && (
              <div className="shirt-row">
                <button
                  className="shirts-toggle"
                  title="Choose player by number"
                  onClick={() => modal('Choose player', <div className="shirts picker">{jerseys}</div>)}
                >
                  <Users />
                  {who ? '#' + player(who)?.number : 'Player'}
                </button>
                <div className="shirts strip">{jerseys}</div>
              </div>
            )}
            <div className="buttons">
              {quick ? (
                <>
                  {quickControls}
                  <button
                    title="More"
                    className="action"
                    disabled={!canWrite}
                    onClick={() =>
                      modal(
                        'More events',
                        <div className="buttons extra">
                          {all.filter((k) => !primary.includes(k) || k === 'Penalty').map((k) => action(k))}
                        </div>,
                      )
                    }
                  >
                    <Ellipsis />
                    More
                  </button>
                </>
              ) : (
                controls
              )}
            </div>
            {!quick && (
              <small className="keyhint">Type a jersey number · [ / ] team · Space clock · Esc clear</small>
            )}
            {quick && (
              <div className="receipt">
                <button
                  disabled={!canWrite || !last}
                  onClick={() =>
                    last &&
                    (last.type === 'Goal' && last.side === 'us' && roster.length
                      ? modal('Goal & assists', <GoalCredit entry={last} />)
                      : modal('Edit event', <Editor value={payload(last)} base={last.rev} />))
                  }
                >
                  {last ? (
                    <>
                      <b>
                        {last.type}
                        {last.result ? ' · ' + last.result : ''}
                        {last.minutes ? ' · ' + last.minutes + ' min' : ''}
                      </b>
                      <small>
                        {last.player
                          ? '#' + player(last.player)?.number
                          : actor(last) === 'us'
                            ? t.name
                            : g.rival}{' '}
                        · P{last.period} {mmss(last.clock)}
                        {last.type === 'Goal' && last.side === 'us' && roster.length ? ' · Assists' : ''}
                      </small>
                    </>
                  ) : (
                    <span>No events yet</span>
                  )}
                </button>
                {changes}
              </div>
            )}
          </div>
        </section>
        <section className="panel log">
          <header>
            <h2>{bench ? 'Bench' : 'Event feed'}</h2>
            {!quick && changes}
          </header>
          <div className="seg tabs">
            <button className={!bench ? 'picked' : ''} onClick={() => show(false)}>
              <Activity />
              Timeline
            </button>
            <button className={bench ? 'picked' : ''} onClick={() => show(true)}>
              <Users />
              Shifts
            </button>
          </div>
          {bench ? (
            <div className="bench">
              <h4>On ice · {ice.length}</h4>
              {skaters
                .filter((p) => ice.includes(p.id))
                .map((p) => (
                  <button key={p.id} disabled={!canWrite} onClick={() => substitution([p.id], true)}>
                    #{p.number} {p.name} <b>{mmss(at - p.start!)}</b> ×
                  </button>
                ))}
              <h4>Units</h4>
              {lines.map((l) => (
                <button
                  key={l.id}
                  disabled={!canWrite}
                  onClick={() =>
                    substitution(
                      l.players,
                      l.players.every((p) => ice.includes(p)),
                    )
                  }
                >
                  {l.name} · {l.players.map((i) => player(i)?.number).join(' / ')}
                </button>
              ))}
              <h4>Bench</h4>
              {skaters
                .filter((p) => !ice.includes(p.id))
                .map((p) => (
                  <button key={p.id} disabled={!canWrite} onClick={() => substitution([p.id])}>
                    + #{p.number} {p.name} · {p.pos}
                  </button>
                ))}
            </div>
          ) : (
            <>
              <Feed rows={rows} limit={11} />
              <button
                className="all"
                onClick={() => modal('Event timeline', <Feed rows={rows} limit={Infinity} />)}
              >
                View all {rows.length} events <ArrowUpRight />
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
