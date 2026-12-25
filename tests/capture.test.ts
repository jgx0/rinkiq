import test from 'node:test'
import assert from 'node:assert/strict'
import { clockForPlay, locate, sameAttempt, shootingSide, type RinkTap } from '../src/shared/capture'
import type { Clock, Play } from '../src/shared/types'

const play: Play = {
  type: 'Shot',
  period: 1,
  clock: 483,
  id: 'shot-1',
  player: 'p',
  side: 'us',
  strength: '5v4',
  ice: ['p', 'q'],
  xy: null,
  helpers: [],
  removed: false,
}

test('Both attacking directions and long shots retain correct coordinates and attribution', () => {
  const home = locate(play, [0.875, 0.25], false, 'Auto team')
  const away = locate(play, [0.125, 0.75], false, 'Auto team')
  assert.deepEqual(home.xy, away.xy)
  assert.equal(home.player, 'p')
  assert.equal(away.side, 'them')
  assert.equal(away.player, null)
  assert.deepEqual(locate(play, [0.125, 0.75], true, 'Auto team'), home)
  assert.deepEqual(locate(play, [0.875, 0.25], true, 'Auto team'), away)
  assert.equal(shootingSide(0.5, true, 'them', 'Auto team'), 'them')
  assert.equal(shootingSide(0.5, false, 'us', 'Auto team'), 'us')
  assert.deepEqual(locate(play, [0.125, 0.75], false, 'Use team'), { ...play, xy: [0.125, 0.75] })
  assert.equal(shootingSide(0.99, false, 'them', 'Mark only'), 'them')
})
test('Double taps tolerate finger movement but separate quick attempts, direction changes and clock periods', () => {
  const first: RinkTap = { play, point: [0.8, 0.58], when: 650, flip: false }
  const match = (next: Partial<RinkTap>) => sameAttempt(first, { ...first, when: 820, ...next }, 345, 147)
  assert.ok(match({ point: [0.79, 0.62] }))
  assert.equal(match({ point: [0.68, 0.42] }), false)
  assert.equal(match({ when: 1001 }), false)
  assert.equal(match({ play: { ...play, side: 'them' } }), false)
  assert.equal(match({ play: { ...play, period: 2 } }), false)
  assert.equal(match({ flip: true }), false)
})
test('Live clock follows faceoff and whistle events only, including the first tap time', () => {
  const clock: Clock = { status: 'Live', remaining: 600, running: 1, period: 1, rev: 3, anchor: 1 }
  assert.equal(clockForPlay(clock, play), undefined)
  assert.equal(clockForPlay(clock, { ...play, type: 'Faceoff' }), undefined)
  assert.equal(clockForPlay({ ...clock, running: 0 }, { ...play, type: 'Faceoff' })?.running, 1)
  for (const type of ['Goal', 'Penalty'] as const) {
    assert.deepEqual(clockForPlay(clock, { ...play, type }), { ...clock, running: 0, remaining: 483 })
    assert.equal(clockForPlay({ ...clock, status: 'Final' }, { ...play, type }), undefined)
    assert.equal(clockForPlay(clock, { ...play, period: 2, type }), undefined)
  }
})

import { creditCurrent, creditRole, withCredit } from '../src/shared/capture'
import { event } from '../src/shared/types'

test('Jerseys credit the original play without erasing details or stealing an assigned shot', () => {
  const shot: Play = { ...play, player: null, xy: [0.91, 0.5], rush: true }
  assert.deepEqual(withCredit(shot, 'q'), { ...shot, player: 'q' })
  assert.equal(withCredit(play, 'q'), play)
  assert.equal(creditRole({ ...shot, side: 'them' }), null)
  assert.equal(creditRole({ ...shot, removed: true }), null)
  assert.equal(creditRole({ ...shot, type: 'Shift off' }), null)
  const goal = withCredit({ ...shot, type: 'Goal' }, 'p')
  assert.equal(creditRole(goal), 'Assist 1')
  assert.equal(withCredit(goal, 'p'), goal)
  const assisted = withCredit(withCredit(goal, 'q'), 'r')
  assert.deepEqual(assisted.helpers, ['q', 'r'])
  assert.equal(creditRole(assisted), null)
  assert.equal(withCredit(assisted, 's'), assisted)
})
test('Only this device’s active, unchanged play accepts a quick credit', () => {
  const target = { play, rev: 2, op: 'mine', until: 6000 }
  const current = { rev: 2, op: 'mine', removed: false }
  assert.ok(creditCurrent(target, 1, 5999))
  assert.ok(creditCurrent(target, 1, 100, current))
  assert.ok(!creditCurrent(target, 1, 6000, current))
  assert.ok(!creditCurrent(target, 2, 100, current))
  assert.ok(!creditCurrent(target, 1, 100, { ...current, removed: true }))
  assert.ok(!creditCurrent(target, 1, 100, { ...current, op: 'other' }))
  assert.ok(!creditCurrent(target, 1, 100, { ...current, rev: 3 }))
})
test('A tagged save remains an opponent attempt, never a shot by our goalie', () => {
  const stop = withCredit({ ...play, type: 'Save', side: 'them', player: null }, 'keeper')
  assert.equal(stop.player, null)
  assert.equal(stop.goalie, 'keeper')
  assert.equal(creditRole(stop), null)
  assert.ok(event.safeParse(stop).success)
  assert.ok(!event.safeParse({ ...stop, side: 'us' }).success)
  assert.ok(!event.safeParse({ ...stop, type: 'Goal' }).success)
})
