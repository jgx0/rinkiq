import React, { useState, useEffect, lazy, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-condensed/latin-600.css'
import './style.css'
import {
  LayoutDashboard,
  CalendarDays,
  Radio,
  UsersRound,
  ChartNoAxesCombined,
  Video,
  ClipboardList,
  FlaskConical,
  Settings,
  ChevronsUpDown,
  Menu,
  X,
  CloudCheck,
  CloudOff,
  Moon,
  Sun,
  ChevronDown,
  Plus,
  RefreshCw,
  CircleAlert,
  LogOut,
} from 'lucide-react'
import { type Me, type Workspace, type Game, type Team, time } from '../shared/types'
import { SignIn, setup } from '../features/SignIn'
import { api, ApiError, cached, logout, useRoom } from '../offline/store'
import { Context } from './context'
import { Crest } from '../components/Rink'
import { Tracker } from '../features/Tracker'
const Management = lazy(() => import('../features/Management'))
const Analysis = lazy(() => import('../features/Analysis'))
const Coaching = lazy(() => import('../features/Coaching'))
const Film = lazy(() => import('../features/Film'))
const names = [
  'Dashboard',
  'Games',
  'Live Tracker',
  'Roster',
  'Analytics',
  'Video',
  'Coaching',
  'Research',
  'Settings',
]
const icons = [
  LayoutDashboard,
  CalendarDays,
  Radio,
  UsersRound,
  ChartNoAxesCombined,
  Video,
  ClipboardList,
  FlaskConical,
  Settings,
]
function Logo() {
  return (
    <div className="brand">
      <img src="/mark.svg" width="33" alt="" />
      Rink<span>IQ</span>
    </div>
  )
}
function Create({ done }: { done: (s: string) => void }) {
  const [error, set] = useState('')
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          done((await api('/teams', Object.fromEntries(new FormData(e.currentTarget)))).id)
        } catch (e) {
          set(String(e))
        }
      }}
    >
      <label>
        Team name
        <input name="name" placeholder="Your hockey club" required maxLength={90} />
      </label>
      <label>
        First season
        <input name="season" defaultValue="2026–27" required />
      </label>
      <label>
        Team color
        <input type="color" name="color" defaultValue="#345fff" />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary">Create team</button>
    </form>
  )
}
function Overlay({ title, node, close }: { title: string; node: ReactNode; close: () => void }) {
  const ref = React.useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button onClick={close} aria-label="Close">
          <X />
        </button>
      </header>
      {node}
    </dialog>
  )
}
function Root() {
  const [me, set] = useState<Me>(),
    [login, showLogin] = useState(!!setup),
    [id, pick] = useState(localStorage.team),
    [error, fail] = useState('')
  const [theme, themeTo] = useState(localStorage.theme || 'light')
  const [create, show] = useState(false)
  const toggle = () => themeTo((localStorage.theme = theme === 'light' ? 'dark' : 'light'))
  async function update() {
    try {
      const m = await cached<Me>('/me', 'me')
      if (!m.expires || m.expires <= Date.now() / 1000) {
        set(undefined)
        showLogin(true)
        return
      }
      set(m)
      showLogin(false)
      fail('')
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        set(undefined)
        showLogin(true)
        return
      }
      fail(String(e))
    }
  }
  useEffect(() => {
    function expired() {
      set(undefined)
      showLogin(true)
      show(false)
    }
    async function revokePending() {
      if (localStorage.getItem('signed-out')) {
        try {
          await api('/auth/logout', {})
          localStorage.removeItem('signed-out')
        } catch {
          /* Retry on reconnection. */
        }
      }
    }
    if (localStorage.getItem('signed-out')) {
      expired()
      void revokePending()
    } else if (!setup) void update()
    window.addEventListener('rink-expired', expired)
    function storage(e: StorageEvent) {
      if (e.key === 'signed-out') expired()
    }
    window.addEventListener('storage', storage)
    window.addEventListener('online', revokePending)
    return () => {
      window.removeEventListener('rink-expired', expired)
      window.removeEventListener('storage', storage)
      window.removeEventListener('online', revokePending)
    }
  }, [])
  useEffect(() => {
    if (!me) return
    const timer = setTimeout(
      () => {
        set(undefined)
        showLogin(true)
      },
      Math.max(0, me.expires * 1000 - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [me])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  const t = me?.teams.find((t) => t.id === id) ?? me?.teams[0]
  const select = (s: string) => pick((localStorage.team = s))
  const done = (s: string) => {
    select(s)
    show(false)
    void update()
  }
  if (login) return <SignIn />
  if (!me || !t)
    return (
      <div className="welcome">
        <section>
          <Logo />
          {error ? (
            <>
              <p>{error}</p>
              <button onClick={() => location.reload()}>Reconnect</button>
            </>
          ) : !me ? (
            <p>Opening workspace…</p>
          ) : (
            <>
              <h1>Create your first team</h1>
              <p>Set up a private season for your staff. You can add players and games next.</p>
              <Create done={done} />
            </>
          )}
        </section>
      </div>
    )
  return (
    <>
      <TeamSpace key={t.id} {...{ t, me, select, update, theme, toggle }} newTeam={() => show(true)} />
      {create && <Overlay title="New team" node={<Create done={done} />} close={() => show(false)} />}
    </>
  )
}
type Props = {
  t: Team
  me: Me
  select: (s: string) => void
  update: () => Promise<void>
  theme: string
  toggle: () => void
  newTeam: () => void
}
function TeamSpace(props: Props) {
  const { t, me } = props,
    [w, set] = useState<Workspace>(),
    [error, fail] = useState('')
  const [s, change] = useState(localStorage[t.id + 'season']),
    [game, chooseGame] = useState(localStorage[t.id + 'game'])
  const [page, route] = useState(
    names.includes(location.hash.slice(1).replaceAll('-', ' '))
      ? location.hash.slice(1).replaceAll('-', ' ')
      : 'Live Tracker',
  )
  const go = (p: string) => {
    route(p)
    location.hash = p.replaceAll(' ', '-')
  }
  useEffect(() => {
    function nav() {
      const p = location.hash.slice(1).replaceAll('-', ' ')
      if (names.includes(p)) route(p)
    }
    window.addEventListener('hashchange', nav)
    return () => window.removeEventListener('hashchange', nav)
  }, [])
  async function refresh() {
    const path = '/t/' + t.id + '/workspace'
    try {
      set(await cached<Workspace>(path, me.user + path))
      fail('')
    } catch (e) {
      fail(String(e))
    }
  }
  useEffect(() => {
    void refresh()
    window.addEventListener('online', refresh)
    return () => window.removeEventListener('online', refresh)
  }, [])
  if (!w)
    return (
      <div className="welcome">
        <section>
          <Logo />
          <p>{error || 'Loading team…'}</p>
          {error && <button onClick={refresh}>Try again</button>}
        </section>
      </div>
    )
  const season = w.seasons.find((x) => x.id === s)?.id ?? w.seasons[0].id
  const games = w.games.filter((x) => x.season === season)
  const g =
    games.find((x) => x.id === game) ??
    games.find((x) => x.status === 'Live') ??
    games[0] ??
    ({ id: '', team: t.id } as Game)
  const changeSeason = (s: string) => change((localStorage[t.id + 'season'] = s))
  const choose = (s: string) => chooseGame((localStorage[t.id + 'game'] = s))
  return (
    <Shell
      key={season + g.id}
      {...{ ...props, w, g, games, page, go, season, choose, changeSeason, refresh }}
    />
  )
}
function Shell(
  props: Props & {
    w: Workspace
    g: Game
    games: Game[]
    season: string
    page: string
    go: (p: string) => void
    refresh: () => Promise<void>
    choose: (id: string) => void
    changeSeason: (id: string) => void
  },
) {
  const { t, me, select, w, g, season, page, go, games, refresh, theme, toggle, newTeam } = props
  const [lane, setLane] = useState('All'),
    room = useRoom(me.user, g, lane)
  const [drawer, show] = useState(false),
    [toast, notify] = useState(''),
    [dialog, open] = useState<{ title: string; node: ReactNode }>()
  const close = () => open(undefined),
    modal = (title: string, node: ReactNode) => open({ title, node })
  useEffect(() => {
    if (toast) {
      const h = setTimeout(() => notify(''), 4000)
      return () => clearTimeout(h)
    }
  }, [toast])
  async function save(action: string, value: unknown) {
    try {
      const r = await api('/t/' + t.id + '/records/' + action, value)
      await refresh()
      if (action === 'team') await props.update()
      notify('Saved')
      close()
      return r.id as string
    } catch (e) {
      notify((e as Error).message)
      return ''
    }
  }
  const roster = w.players.filter((p) => p.season === season),
    lines = w.lines.filter((l) => l.season === season)
  const player = (id: string | null) => roster.find((p) => p.id === id)
  const events = room.events.toSorted((a, b) => time(g, a) - time(g, b)),
    plays = events.filter((e) => !e.removed)
  const state = {
    ...props,
    room,
    roster,
    lines,
    plays,
    events,
    save,
    notify,
    modal,
    close,
    player,
    lane,
    setLane,
  }
  const nav = (i: number) => {
    const Icon = icons[i]
    return (
      <button
        key={i}
        className={names[i] === page ? 'active' : ''}
        onClick={() => {
          go(names[i])
          show(false)
        }}
      >
        <Icon size={19} />
        {names[i]}
        {i === 2 && room.clock.status === 'Live' && <i />}
      </button>
    )
  }
  const access = '/api/t/' + t.id + '/files/'
  const noGame = !g.id && !['Settings', 'Roster', 'Games'].includes(page)
  return (
    <Context.Provider value={state}>
      <div className="shell" style={{ '--accent': t.color } as React.CSSProperties}>
        {drawer && <div className="scrim" onClick={() => show(false)} />}
        <aside className={drawer ? 'show' : ''}>
          <Logo />
          <div className="teamselect">
            {t.logo ? <img src={access + t.logo} width="34" alt="" /> : <Crest size={36} />}
            <div>
              <b>{t.name}</b>
              <small>{t.synthetic ? 'Synthetic season' : 'Team workspace'}</small>
            </div>
            <ChevronsUpDown size={16} />
            <select
              aria-label="Switch team"
              value={t.id}
              onChange={(e) => (e.target.value === '+' ? newTeam() : select(e.target.value))}
            >
              {me.teams.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
              <option value="+">+ New team</option>
            </select>
          </div>
          <nav>
            <h4>Workspace</h4>
            {[0, 1, 2, 3].map(nav)}
            <h4>Insights</h4>
            {[4, 5, 6, 7].map(nav)}
          </nav>
          <div className="foot">
            <label className="season">
              <CalendarDays size={17} />
              <select aria-label="Season" value={season} onChange={(e) => props.changeSeason(e.target.value)}>
                {w.seasons.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name} season
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </label>
            {nav(8)}
            <div className="identity">
              <span>{me.username.slice(0, 2).toUpperCase()}</span>
              <div>
                <b>{me.username}</b>
                <small>{t.role}</small>
              </div>
              <button title="Clear device and sign out" onClick={logout}>
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </aside>
        <main>
          <div className="topbar">
            <h1>{page}</h1>
            {games.length > 0 && (
              <div className="gamechooser">
                <CalendarDays size={16} />
                <select aria-label="Current game" value={g.id} onChange={(e) => props.choose(e.target.value)}>
                  {games.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.date.slice(5).replace('-', '/')} {x.home ? 'vs' : '@'} {x.rival}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} />
              </div>
            )}
            <div className="spacer" />
            <button
              className={'sync ' + (!room.online ? 'warning' : '')}
              onClick={() => modal('Synchronization', <Sync />)}
            >
              {room.online ? <CloudCheck size={19} /> : <CloudOff size={19} />}
              {!room.online
                ? 'Offline'
                : room.count
                  ? room.count + ' pending'
                  : room.loaded
                    ? 'Synced'
                    : 'Online'}
            </button>
            <button className="theme" aria-label="Change theme" onClick={toggle}>
              {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            </button>
          </div>
          {(!room.online || room.problem || room.count > 0) && (
            <div className="banner">
              <CircleAlert size={16} />
              {room.problem || (!room.online ? 'Offline · saved on this device' : 'Synchronizing')} ·{' '}
              {room.count} pending<button onClick={room.sync}>Retry</button>
              {room.problem && room.count > 0 && <button onClick={room.discard}>Discard first</button>}
            </div>
          )}
          <div className="content">
            <Suspense fallback={<p>Loading…</p>}>
              {noGame ? (
                <div className="panel empty">
                  <Crest size={88} />
                  <h2>Get ready for your first game</h2>
                  <p>Add a roster and schedule a game for {t.name}.</p>
                  <div className="row">
                    <button onClick={() => go('Roster')}>Add players</button>
                    <button className="primary" onClick={() => go('Games')}>
                      <Plus />
                      Schedule game
                    </button>
                  </div>
                </div>
              ) : page === 'Live Tracker' ? (
                <Tracker />
              ) : ['Settings', 'Games', 'Roster'].includes(page) ? (
                <Management />
              ) : page === 'Coaching' ? (
                <Coaching />
              ) : page === 'Video' ? (
                <Film />
              ) : (
                <Analysis />
              )}
            </Suspense>
          </div>
        </main>
        <nav className="mobile">
          {[0, 1, 2, 3].map(nav)}
          <button onClick={() => show(true)}>
            <Menu size={19} />
            More
          </button>
        </nav>
        {dialog && <Overlay {...dialog} close={close} />}
        {toast && (
          <div
            role="status"
            className="toast"
            popover="manual"
            ref={(el) => {
              if (el && !el.matches(':popover-open')) el.showPopover()
            }}
          >
            {toast}
          </div>
        )}
      </div>
    </Context.Provider>
  )
}
import { useApp } from './context'
function Sync() {
  const { room, lane, setLane } = useApp()
  return (
    <div className="stack">
      <p>
        {room.count} pending · Last sync{' '}
        {room.last ? new Date(room.last).toLocaleTimeString() : 'unavailable'}
      </p>
      <p>
        {room.people.length} connected · {room.people.join(', ') || 'Polling when online'}
      </p>
      <label>
        Device responsibility
        <select value={lane} onChange={(e) => setLane(e.target.value)}>
          {['All', 'Shots', 'Shifts', 'Zones', 'Watching'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <button onClick={room.sync}>
        <RefreshCw /> Sync now
      </button>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Root />)
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
