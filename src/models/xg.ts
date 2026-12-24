import type { Play, Point } from '../shared/types'
export const model = 'baseline-1'
export const normalize = ([x, y]: Point, left: boolean): Point => (left ? [1 - x, 1 - y] : [x, y])
export function geometry([x, y]: Point) {
  const dx = (0.945 - x) * 200,
    dy = Math.abs(y - 0.5) * 85
  return { distance: Math.hypot(dx, dy), angle: (Math.atan2(dy, dx) * 180) / Math.PI }
}
export const manpower = (e: Play) => Number(e.strength[0]) - Number(e.strength[2])
export const shot = (e: Play) => ['Goal', 'Shot', 'Save'].includes(e.type)
export const unblocked = (e: Play) => shot(e) || e.type === 'Miss'
export const attempt = (e: Play) => unblocked(e) || e.type === 'Block'
export function xg(e: Play) {
  if (!e.xy || !unblocked(e)) return null
  const { distance, angle } = geometry(e.xy)
  const power = Math.sign(manpower(e)) * (e.side === 'us' ? 1 : -1)
  const z =
    -0.8 -
    0.048 * distance -
    0.014 * angle +
    0.24 * power +
    (e.rush?.valueOf() ? 0.28 : 0) +
    (e.rebound?.valueOf() ? 0.67 : 0) +
    (e.movement?.valueOf() ? 0.32 : 0) +
    (e.shot === 'Tip' ? 0.25 : e.shot === 'Slap' ? -0.1 : 0)
  return 1 / (1 + Math.exp(-z))
}
export function danger(e: Play) {
  if (!e.xy || !unblocked(e)) return false
  const g = geometry(e.xy)
  return g.distance <= 20 && g.angle <= 45
}
export function chance(e: Play) {
  if (e.type === 'Chance') return true
  if (!e.xy || !unblocked(e)) return false
  const g = geometry(e.xy)
  return g.distance <= 35 && g.angle <= 60
}
export function calibration(events: Play[]) {
  const sample = events.filter((e) => xg(e) !== null)
  const bins = [0, 0.05, 0.1, 0.2, 0.4, 1]
  return bins.slice(1).map((hi, i) => {
    const a = sample.filter((e) => xg(e)! >= bins[i] && xg(e)! < hi)
    return {
      low: bins[i],
      hi,
      n: a.length,
      expected: a.length ? a.reduce((n, e) => n + xg(e)!, 0) / a.length : null,
      observed: a.length ? a.filter((e) => e.type === 'Goal').length / a.length : null,
    }
  })
}
