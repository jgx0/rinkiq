import type { Clock, Play, Point } from './types'
import { normalize } from '../models/xg'

export const rinkModes = ['Auto team', 'Use team', 'Mark only'] as const
export type RinkMode = (typeof rinkModes)[number]

// Coordinates on the rink are screen-relative. Store every attempt attacking right.
export function shootingSide(x: number, flip: boolean, selected: Play['side'], mode: RinkMode): Play['side'] {
  if (mode !== 'Auto team' || x === 0.5) return selected
  return x < 0.5 !== flip ? 'them' : 'us'
}
export function locate(attempt: Play, point: Point, flip: boolean, mode: RinkMode): Play {
  const side = shootingSide(point[0], flip, attempt.side, mode)
  return {
    ...attempt,
    side,
    player: side === 'us' ? attempt.player : null,
    xy: normalize(point, (side === 'them') !== flip),
  }
}

export type RinkTap = { play: Play; point: Point; when: number; flip: boolean }
export function sameAttempt(first: RinkTap, next: RinkTap, width: number, height: number) {
  const dt = next.when - first.when
  if (
    dt < 0 ||
    dt > 350 ||
    first.flip !== next.flip ||
    first.play.period !== next.play.period ||
    first.play.side !== next.play.side
  )
    return false
  const dx = (first.point[0] - next.point[0]) * width
  const dy = (first.point[1] - next.point[1]) * height
  return Math.hypot(dx, dy) <= Math.min(26, width * 0.08)
}

// Only live input should drive the clock. Never replay stoppages from edits or imports.
export function clockForPlay(c: Clock, e: Play): Clock | undefined {
  if (c.status === 'Final' || c.period !== e.period) return
  if (e.type === 'Faceoff' && !c.running && e.clock > 0)
    return { ...c, running: 1, remaining: e.clock, status: 'Live' }
  if ((e.type === 'Goal' || e.type === 'Penalty') && c.running)
    return { ...c, running: 0, remaining: e.clock, status: 'Live' }
}
