import { type Entry, type Game, time } from '../shared/types'
import { attempt, manpower, shot } from '../models/xg'
import { pct } from './stats'
export function sequence(events: Entry[], games: Game[]) {
  let following = 0,
    possessions = 0,
    seconds = 0,
    against = 0
  for (const g of games) {
    const a = events.filter((e) => e.game === g.id).sort((a, b) => time(g, a) - time(g, b))
    let last: Entry | undefined, entry: Entry | undefined
    for (const e of a) {
      if (e.type === 'Possession') {
        if (last && e.period === last.period) {
          const dt = time(g, e) - time(g, last)
          if (last.side === 'us') seconds += dt
          else against += dt
          possessions++
        }
        last = e
      }
      if (e.type === 'Entry' || e.type === 'Exit' || e.type === 'Giveaway' || e.type === 'Faceoff')
        entry = e.type === 'Entry' && e.side === 'us' && e.result !== 'Failed' ? e : undefined
      if (
        entry &&
        e.period === entry.period &&
        time(g, e) - time(g, entry) <= 10 &&
        e.side === 'us' &&
        shot(e)
      ) {
        following++
        entry = undefined
      }
    }
  }
  return { following, possessions, seconds, against }
}
export function special(events: Entry[], side: 'us' | 'them') {
  const chances = events.filter((e) => e.type === 'Penalty' && e.side !== side && e.minutes === 2)
  const converted = events.filter(
    (e) => e.type === 'Goal' && e.side === side && manpower(e) * (side === 'us' ? 1 : -1) > 0,
  )
  return converted.length <= chances.length ? pct(converted.length, chances.length) : null
}
export function quality(events: Entry[]) {
  const shots = events.filter(attempt)
  return {
    events: events.length,
    unlocated: shots.filter((e) => !e.xy).length,
    unassigned: events.filter((e) => e.side === 'us' && !e.player).length,
    matched: events.filter((e) => e.seconds != null).length,
    ice: events.filter((e) => e.ice.length > 0).length,
  }
}
