import type { Entry, Game, Player } from '../shared/types'
import { shot, danger, unblocked } from '../models/xg'
import { fmt, pct } from './stats'

export function reviewReasons(e: Entry) {
  const issues: string[] = []
  if (unblocked(e) && !e.xy) issues.push('Location')
  if (e.side === 'us' && !e.player && ['Shot', 'Goal', 'Miss', 'Faceoff'].includes(e.type))
    issues.push(e.type === 'Goal' ? 'Scorer' : 'Player')
  return issues
}

export type Finding = { label: string; value: string; detail: string }
const differential = (v: number) => (v > 0 ? '+' + v : String(v))
function split(a: Entry[]) {
  const ours = a.filter((e) => e.side === 'us').length
  return { ours, theirs: a.length - ours, delta: 2 * ours - a.length }
}

// Reports receive chronologically ordered, scoped events including unsent local changes.
export function insights(events: Entry[], games: Game[], roster: Player[], season: boolean) {
  const a = events.filter((e) => !e.removed)
  const goals = a.filter((e) => e.type === 'Goal' && e.side === 'us')
  const sog = a.filter(shot)
  const items: Finding[] = []
  const totals = new Map<string, number>()
  for (const g of goals) {
    for (const id of [g.player, ...g.helpers]) if (id) totals.set(id, (totals.get(id) ?? 0) + 1)
  }
  const leaders = roster.filter((p) => totals.has(p.id)).sort((p, q) => totals.get(q.id)! - totals.get(p.id)!)
  if (season) {
    const finals = games
      .filter((g) => g.status === 'Final' && sog.some((e) => e.game === g.id))
      .sort((x, y) => y.date.localeCompare(x.date))
    const n = Math.min(3, Math.floor(finals.length / 2))
    if (n) {
      const window = (start: number) => {
        const ids = new Set(finals.slice(start, start + n).map((g) => g.id))
        const shots = sog.filter((e) => ids.has(e.game))
        return pct(split(shots).ours, shots.length)!
      }
      const recent = window(0),
        prior = window(n)
      items.push({
        label: 'Shot share',
        value: fmt(recent, 1) + '%',
        detail:
          (n === 1 ? 'Latest final' : 'Last ' + n + ' finals') +
          ' vs ' +
          fmt(prior, 1) +
          '% over the previous ' +
          n +
          '. Only games with recorded shots count.',
      })
    }
  } else if (sog.length >= 5) {
    const n = Math.min(sog.length, 10),
      { ours, theirs } = split(sog.slice(-n))
    items.push({
      label: 'Last ' + n + ' shots',
      value: ours + '–' + theirs,
      detail: 'Shots on goal for and against, including goals.',
    })
  }
  if (sog.length) {
    const periods = [...new Set(sog.map((e) => e.period))]
      .map((period) => ({ period, ...split(sog.filter((e) => e.period === period)) }))
      .sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta))
    const best = periods[0]
    if (periods.length > 1 && best.delta !== 0) {
      items.push({
        label: 'Largest shot gap',
        value: 'P' + best.period + ' · ' + differential(best.delta),
        detail:
          best.ours +
          ' shots for and ' +
          best.theirs +
          ' against in period ' +
          best.period +
          (season ? ' across the selected games.' : '.'),
      })
    }
  }
  const chances = a.filter(unblocked),
    located = chances.filter((e) => e.xy)
  if (located.length) {
    const d = split(located.filter(danger))
    items.push({
      label: 'High danger',
      value: d.ours + '–' + d.theirs,
      detail:
        'For and against on ' +
        located.length +
        ' of ' +
        chances.length +
        ' unblocked attempts with locations.',
    })
  }
  if (leaders.length) {
    const top = totals.get(leaders[0].id)!,
      tied = leaders.filter((p) => totals.get(p.id) === top)
    items.push({
      label: 'Scoring leaders',
      value: top + (top === 1 ? ' point' : ' points'),
      detail:
        tied
          .slice(0, 3)
          .map((p) => '#' + p.number + ' ' + p.name)
          .join(', ') +
        (tied.length > 3 ? ' and ' + (tied.length - 3) + ' more' : '') +
        (tied.length > 1 ? ' each.' : '.'),
    })
  }
  const draws = a.filter((e) => e.type === 'Faceoff' && e.side === 'us')
  if (draws.length) {
    const won = draws.filter((e) => e.result === 'Won').length
    items.push({
      label: 'Faceoffs',
      value: fmt(pct(won, draws.length), 1) + '%',
      detail: 'Won ' + won + ' of ' + draws.length + ' recorded team draws.',
    })
  }
  return items.slice(0, 4)
}
