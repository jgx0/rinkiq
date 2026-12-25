import { openDB } from 'idb'
import { useEffect, useState } from 'react'
import { type Entry, type Action, type Clock, type Play, type Game, uid, remaining } from '../shared/types'
let database: ReturnType<typeof openDB> | undefined
const db = () =>
  (database ??= openDB('rinkiq-v1', 1, {
    upgrade(d) {
      d.createObjectStore('cache')
      d.createObjectStore('outbox', { autoIncrement: true })
    },
  }))
export class ApiError extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg)
  }
}
export async function api<T = any>(path: string, data?: unknown): Promise<T> {
  const r = await fetch('/api' + path, {
    method: data === undefined ? 'GET' : 'POST',
    body: data === undefined ? undefined : JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', 'X-RinkIQ': '1' },
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(12000),
  })
  const b: any = await r.json().catch(() => null)
  if (r.status === 401 && !path.startsWith('/auth/')) {
    await (await db()).delete('cache', 'me')
    window.dispatchEvent(new Event('rink-expired'))
  }
  if (!r.ok || !b) throw new ApiError(r.status, b?.error ?? 'Session expired. Sign in again.')
  return b
}
export async function cached<T>(path: string, key: string) {
  const d = await db()
  try {
    const data = await api<T>(path)
    await d.put('cache', data, key)
    return data
  } catch (e) {
    if (e instanceof ApiError || (navigator.onLine && !(e instanceof TypeError || e instanceof DOMException)))
      throw e
    const saved = await d.get('cache', key)
    if (!saved) throw Error('Connect to load this workspace for the first time.')
    return saved as T
  }
}
export async function logout() {
  const d = await db()
  if ((await d.count('outbox')) && !confirm('Clear all pending changes on this device?')) return
  localStorage.clear()
  localStorage.setItem('signed-out', String(Date.now()))
  sessionStorage.clear()
  window.dispatchEvent(new Event('rink-expired'))
  const clear = async () => {
    for (const k of ['cache', 'outbox'] as const) await d.clear(k)
  }
  await clear()
  try {
    await api('/auth/logout', {})
    localStorage.removeItem('signed-out')
  } catch {
    alert('Device data cleared. Reconnect to finish signing out on the server.')
  }
  await clear()
  location.replace('/')
}
export type Job = { key: string; action: Action } | { key: string; clock: Clock }
export const enqueue = async (job: Job) => (await db()).add('outbox', job)
export async function pending(key: string) {
  const tx = (await db()).transaction('outbox')
  const [ids, jobs] = await Promise.all([tx.store.getAllKeys(), tx.store.getAll()])
  return (jobs as Job[]).map((job, i) => ({ job, id: ids[i] })).filter((x) => x.job.key === key)
}
export type Snapshot = { events: Entry[]; cursor: number; clock: Clock; last: number; offset: number }
export function merge(s: Snapshot, events: Entry[]) {
  const map = new Map(s.events.map((e) => [e.id, e]))
  for (const e of events) if ((map.get(e.id)?.rev ?? 0) < e.rev) map.set(e.id, e)
  return { ...s, events: [...map.values()], cursor: Math.max(s.cursor, events.at(-1)?.seq ?? 0) }
}
export function project(s: Snapshot, jobs: Awaited<ReturnType<typeof pending>>, game: string) {
  let clock = s.clock
  const events = new Map(s.events.map((e) => [e.id, e]))
  for (const { job } of jobs) {
    if ('clock' in job) {
      if (clock.rev <= job.clock.rev) clock = { ...job.clock, rev: job.clock.rev + 1 }
      continue
    }
    const { data, base, op } = job.action
    if ((events.get(data.id)?.rev ?? 0) <= base) {
      // Preserve queue order even for an offline edit of an older event.
      events.delete(data.id)
      events.set(data.id, { ...data, rev: base + 1, user: 'pending', created: Date.now(), seq: 0, game, op })
    }
  }
  return { clock, events: [...events.values()] }
}
export async function history(team: string, game: string, through = Infinity) {
  let state = { events: [] as Entry[], cursor: 0, clock: {} as Clock, last: 0, offset: 0 }
  for (;;) {
    const b = await api('/t/' + team + '/g/' + game + '/events?after=' + state.cursor)
    state = merge(
      state,
      b.events.filter((e: Entry) => e.seq <= through),
    )
    if (b.events.length < 200 || b.events.at(-1).seq >= through) return state.events.filter((e) => !e.removed)
  }
}
export function useRoom(user: string, g: Game, lane: string) {
  const path = '/t/' + g.team + '/g/' + g.id + '/',
    key = user + path
  const [view, setView] = useState({
    clock: g as Clock,
    events: [] as Entry[],
    last: 0,
    offset: 0,
    count: 0,
    problem: '',
    loaded: false,
  })
  const [people, setPeople] = useState<string[]>([])
  const [online, setOnline] = useState(navigator.onLine)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    let active = true,
      ws: WebSocket | undefined,
      retry: number,
      working = false,
      refreshingAfterWrites = false,
      cooldown: number | undefined,
      retryDelay = 6000,
      more = false
    let problem = ''
    let s: Snapshot = { events: [], clock: g, cursor: 0, last: 0, offset: 0 }
    async function display() {
      const jobs = await pending(key)
      if (active)
        setView({
          ...project(s, jobs, g.id),
          last: s.last,
          offset: s.offset,
          count: jobs.length,
          problem,
          loaded: true,
        })
    }
    async function sync() {
      if (cooldown !== undefined || !active) return
      if (working) {
        more = true
        return
      }
      working = true
      try {
        await navigator.locks.request(key, async () => {
          const d = await db()
          s = (await d.get('cache', key)) ?? s
          await display()
          if (!navigator.onLine) {
            setOnline(false)
            return
          }
          problem = ''
          refreshingAfterWrites = true
          for (const { job, id } of await pending(key)) {
            if (!active) break
            try {
              if ('action' in job) {
                const accepted = await api<Entry>(path + 'events', job.action)
                // Never advance the replay cursor past other devices' unseen edits.
                s = { ...merge(s, [accepted]), cursor: s.cursor }
              } else {
                const { period, running, status, rev } = job.clock
                const accepted = await api<Clock>(path + 'clock', {
                  period,
                  remaining: remaining(job.clock, Date.now() + s.offset),
                  running: !!running,
                  status,
                  rev,
                })
                s = { ...s, clock: accepted }
              }
              // Keep the acknowledgement and remove its draft in one local commit.
              const tx = d.transaction(['outbox', 'cache'], 'readwrite')
              await Promise.all([
                tx.objectStore('cache').put(s, key),
                tx.objectStore('outbox').delete(id),
                tx.done,
              ])
            } catch (e) {
              if (e instanceof ApiError && [409, 422].includes(e.status)) {
                problem = e.message
                break
              }
              throw e
            }
          }
          refreshingAfterWrites = false
          for (;;) {
            const b = await api(path + 'events?after=' + s.cursor)
            s = { ...merge(s, b.events), last: Date.now(), offset: b.now - Date.now(), clock: b.clock }
            await d.put('cache', s, key)
            if (b.events.length < 200) break
          }
          retryDelay = 6000
          if (active) setOnline(true)
          await display()
        })
      } catch (e) {
        if (active) {
          setOnline(false)
          if (e instanceof ApiError && e.status === 429) {
            // Keep accepting and crediting plays locally. A temporary backoff
            // requires no review, and the same operation IDs will be replayed.
            problem = ''
            cooldown = window.setTimeout(() => {
              cooldown = undefined
              void sync()
            }, retryDelay)
            retryDelay = Math.min(30000, retryDelay * 2)
          } else if (e instanceof ApiError) problem = e.message
          await display()
        }
      } finally {
        refreshingAfterWrites = false
        working = false
        if (active && more) {
          more = false
          void sync()
        }
      }
    }
    function connect() {
      if (
        !active ||
        !g.id ||
        !navigator.onLine ||
        typeof WebSocket === 'undefined' ||
        (ws && ws.readyState < 2)
      )
        return
      try {
        ws = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') +
            location.host +
            '/api' +
            path +
            'live?lane=' +
            lane,
        )
      } catch {
        retry = window.setTimeout(connect, 10000)
        return
      }
      ws.onmessage = (msg) => {
        const b = JSON.parse(msg.data)
        setPeople(b.people)
        // Every upload pass already pulls all changes after its last write.
        if (!refreshingAfterWrites && (b.refresh || b.seq > s.cursor)) void sync()
      }
      ws.onclose = () => {
        if (active) {
          setPeople([])
          retry = window.setTimeout(connect, 5500)
        }
      }
    }
    function resume() {
      if (!g.id) return
      connect()
      void sync()
    }
    function offline() {
      setOnline(false)
      ws?.close()
    }
    async function changed() {
      await display()
      void sync()
    }
    const listeners = { online: resume, offline, focus: resume, 'rink-sync': changed }
    for (const [k, v] of Object.entries(listeners)) window.addEventListener(k, v)
    const timer = setInterval(() => {
      if (
        g.id &&
        document.visibilityState === 'visible' &&
        (!ws || ws.readyState !== 1 || Date.now() - s.last > 55000)
      )
        void sync()
    }, 6000)

    if (g.id) resume()
    return () => {
      active = false
      clearInterval(timer)

      clearTimeout(cooldown)
      clearTimeout(retry)
      ws?.close()
      for (const [k, v] of Object.entries(listeners)) window.removeEventListener(k, v)
    }
  }, [key, lane])
  useEffect(() => {
    if (!view.clock.running) return
    setNow(Date.now())
    const tick = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(tick)
  }, [view.clock.running])
  const sync = () => window.dispatchEvent(new Event('rink-sync'))
  async function importPlays(items: Play[]) {
    const tx = (await db()).transaction('outbox', 'readwrite')
    for (const data of items) void tx.store.add({ key, action: { op: uid(), base: 0, data } })
    await tx.done
    sync()
  }
  async function commit(data: Play, base = 0, change?: Clock, op = uid()) {
    // Preserve event-before-clock ordering across offline reloads and rapid corrections.
    const tx = (await db()).transaction('outbox', 'readwrite')
    void tx.store.add({ key, action: { op, base, data } })
    if (change) void tx.store.add({ key, clock: { ...change, anchor: Date.now() + view.offset } })
    await tx.done
    sync()
  }
  async function clock(c: Clock) {
    await enqueue({ key, clock: { ...c, anchor: Date.now() + view.offset } })
    sync()
  }
  async function discard() {
    const [item] = await pending(key)
    if (item && confirm('Discard this pending change and reload the server version?')) {
      await (await db()).delete('outbox', item.id)
      sync()
    }
  }
  return {
    ...view,
    online,
    people,
    now: now + view.offset,
    importPlays,
    commit,
    clockEdit: clock,
    sync,
    discard,
  }
}
