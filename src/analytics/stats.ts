import { time, type Game, type Entry, type Play } from '../shared/types'
import { shot, unblocked, attempt, chance, danger, xg, manpower } from '../models/xg'
export const pct = (a: number, b: number) => (b ? (100 * a) / b : null)
export const per60 = (n: number | null, seconds: number) =>
  seconds > 0 && n !== null ? (n * 3600) / seconds : null
export const fmt = (n: number | null | undefined, digits = 2) => (n == null ? '—' : +n.toFixed(digits))
export function stats(events: Play[], seconds = 0) {
  const a = events.filter((e) => !e.removed)
  const count = (t: string) => a.filter((e) => e.type === t).length
  const goals = count('Goal'),
    sog = a.filter(shot).length,
    cf = a.filter(attempt).length,
    ff = a.filter(unblocked).length
  const xs = a.map(xg).filter((v) => v !== null),
    expected = xs.length && xs.length === ff ? xs.reduce((n, v) => n + v, 0) : null
  const won = a.filter((e) => e.type === 'Faceoff' && e.result === 'Won').length,
    lost = count('Faceoff') - won
  const tr = (type: string) => {
    const all = a.filter((e) => e.type === type && e.result),
      n = (r: string) => all.filter((e) => e.result === r).length
    return {
      controlled: n('Controlled'),
      dump: n('Dump'),
      failed: n('Failed'),
      rate: pct(all.length - n('Failed'), all.length),
    }
  }
  return {
    goals,
    sog,
    cf,
    ff,
    expected,
    GAx: expected === null ? null : goals - expected,
    shooting: pct(goals, sog),
    saves: sog - goals,
    sv: pct(sog - goals, sog),
    gaa: per60(goals, seconds),
    cf60: per60(cf, seconds),
    ff60: per60(ff, seconds),
    x60: per60(expected, seconds),
    pim: a.reduce((n, e) => n + (e.type === 'Penalty' ? (e.minutes ?? 0) : 0), 0),
    won,
    lost,
    fo: pct(won, won + lost),
    chances: a.filter(chance).length,
    danger: a.filter(danger).length,
    rush: a.filter((e) => chance(e) && e.rush).length,
    rebound: a.filter((e) => chance(e) && e.rebound).length,
    pp: a.filter((e) => e.type === 'Goal' && manpower(e) * (e.side === 'us' ? 1 : -1) > 0).length,
    sh: a.filter((e) => e.type === 'Goal' && manpower(e) * (e.side === 'us' ? 1 : -1) < 0).length,
    entry: tr('Entry'),
    exit: tr('Exit'),
    located: xs.length,
  }
}
export function compare(a: Play[], seconds = 0) {
  const us = stats(
      a.filter((e) => e.side === 'us'),
      seconds,
    ),
    them = stats(
      a.filter((e) => e.side === 'them'),
      seconds,
    )
  const delta = us.expected !== null && them.expected !== null ? us.expected - them.expected : null
  return {
    us,
    them,
    delta,
    share: delta === null ? null : pct(us.expected!, us.expected! + them.expected!),
    cf: pct(us.cf, us.cf + them.cf),
    ff: pct(us.ff, us.ff + them.ff),
    sf: pct(us.sog, us.sog + them.sog),
    sc: pct(us.chances, us.chances + them.chances),
  }
}
export function shifts(events: Entry[], g: Game, player: string, at: number) {
  const ordered = events.filter((e) => !e.removed && e.game === g.id).sort((a, b) => time(g, a) - time(g, b))
  let start: number | null = null,
    last: number | null = null,
    total = 0,
    bad = false,
    n = 0
  const rest: number[] = [],
    strength: Record<string, number> = {},
    on: Entry[] = []
  let previous = 0,
    mode = ''
  for (const e of ordered) {
    const t = time(g, e)
    if (t > at) break
    if (start !== null) {
      strength[mode] = (strength[mode] ?? 0) + t - previous
      if (!e.type.startsWith('Shift')) on.push(e)
    }
    previous = t
    mode = e.strength
    if (e.player !== player) continue
    if (e.type === 'Shift on') {
      if (start !== null) bad = true
      if (last !== null) rest.push(t - last)
      start = t
      n++
    }
    if (e.type === 'Shift off') {
      if (start === null) bad = true
      else total += t - start
      last = t
      start = null
    }
  }
  if (start !== null) {
    total += at - start
    strength[mode] = (strength[mode] ?? 0) + at - previous
    if (g.status === 'Final') bad = true
  }
  const valid = n > 0 && !bad
  const plus = on.reduce(
    (v, e) =>
      v +
      (e.type === 'Goal' && manpower(e) * (e.side === 'us' ? 1 : -1) <= 0 ? (e.side === 'us' ? 1 : -1) : 0),
    0,
  )
  return {
    valid,
    start,
    total: valid ? total : null,
    average: valid ? total / n : null,
    n,
    rest,
    plus: valid ? plus : null,
    strength,
    on: valid ? compare(on, total) : null,
  }
}
export function individual(a: Entry[], id: string) {
  const own = stats(a.filter((e) => e.player === id)),
    assists = a.filter((e) => e.helpers.includes(id) && e.type === 'Goal').length
  return {
    ...own,
    assists,
    creditedSaves: a.filter((e) => !e.removed && e.type === 'Save' && e.goalie === id).length,
    points: own.goals + assists,
    gp: new Set(
      a
        .filter((e) => e.player === id || e.goalie === id || e.ice.includes(id) || e.helpers.includes(id))
        .map((e) => e.game),
    ).size,
  }
}
