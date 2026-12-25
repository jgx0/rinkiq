import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { type Entry, type Game, event, remaining, length, elapsed, can } from '../src/shared/types'
import { compare, individual, stats, shifts, per60 } from '../src/analytics/stats'
import { normalize, xg, calibration, danger } from '../src/models/xg'
import { sequence, quality } from '../src/analytics/reports'
import { parseCSV, parsePlay, csv, exportEvents } from '../src/shared/data'
import { merge, enqueue, pending, project } from '../src/offline/store'
const e: Entry = {
  id: 'p',
  type: 'Goal',
  game: 'g',
  seq: 1,
  rev: 1,
  created: 1,
  user: 'u',
  op: 'o',
  clock: 1170,
  period: 1,
  side: 'us',
  player: 'x',
  ice: [],
  helpers: ['a'],
  removed: false,
  xy: [0.9, 0.5],
  strength: '5v5',
}
const g = { id: 'g', minutes: 20, periods: 3, ot: 5 } as Game
test('Clock stops at zero and elapsed time continues through OT', () => {
  assert.equal(
    remaining({ remaining: 5, anchor: 1000, running: 1, period: 1, status: 'Live', rev: 1 }, 9900),
    0,
  )
  assert.equal(length(g, 4), 300)
  assert.equal(elapsed(g, 4, 240), 3660)
})
test('Counting, shot shares, missing denominator and location', () => {
  const a = compare([e, { ...e, type: 'Block' }, { ...e, type: 'Miss', side: 'them' }])
  assert.equal(a.us.cf, 2)
  assert.equal(a.us.ff, 1)
  assert.equal(a.ff, 50)
  assert.equal(a.sf, 100)
  assert.equal(stats([]).sv, null)
  assert.equal(stats([{ ...e, xy: null }]).expected, null)
  assert.equal(per60(1, 0), null)
  assert.equal(individual([e], 'a').points, 1)
  assert.equal(stats([e]).goals, 1)
})
test('Rink direction, location bounds, baseline risk and calibration', () => {
  assert.deepEqual(normalize([0.25, 0.75], true), [0.75, 0.25])
  assert.ok(danger(e))
  assert.ok(xg(e)! > xg({ ...e, xy: [0.4, 0.5] })!)
  assert.ok(xg({ ...e, rush: true })! > xg(e)!)
  assert.equal(xg({ ...e, type: 'Pass' }), null)
  assert.equal(calibration([e]).find((b) => b.n)?.observed, 1)
  assert.throws(() => event.parse({ ...e, xy: [2, 0] }))
})
test('Shift boundaries, incomplete coverage, rest and on-ice results', () => {
  const on: Entry = { ...e, type: 'Shift on', clock: 1200 },
    off: Entry = { ...e, type: 'Shift off', clock: 1140 }
  const a = shifts([on, e, off, { ...on, clock: 1100 }], g, 'x', 120)
  assert.equal(a.total, 80)
  assert.equal(a.plus, 1)
  assert.deepEqual(a.rest, [40])
  assert.equal(shifts([off], g, 'x', 120).total, null)
  assert.equal(shifts([on], { ...g, status: 'Final' }, 'x', 180).on, null)
})
test('CSV interchange, escaping and safe formula export', () => {
  const text = csv(exportEvents([e], 't'))
  assert.equal(parsePlay(parseCSV(text)[0]).type, 'Goal')
  assert.equal(parseCSV(csv([{ name: 'Reed, Owen' }]))[0].name, 'Reed, Owen')
  assert.match(csv([{ name: '=2+3' }]), /'=2/)
  assert.throws(() => parseCSV('a,b\n1,2,3'))
})
test('Report inputs and sequence windows stay game-scoped', () => {
  assert.equal(quality([e]).events, 1)
  assert.equal(sequence([{ ...e, type: 'Entry', clock: 1176 }, e], [g]).following, 1)
  assert.equal(sequence([{ ...e, type: 'Entry', clock: 1199 }, e], [g]).following, 0)
})
test('Persistent outbox overlays base state and suppresses acknowledged duplicates', async () => {
  const s = { clock: g, events: [], cursor: 0, last: 0, offset: 0 }
  await enqueue({ key: 'a', action: { op: 'o', data: e, base: 0 } })
  assert.equal((await pending('b')).length, 0)
  const queued = await pending('a')
  assert.equal(project(s, queued, 'g').events.length, 1)
  assert.equal(project(merge(s, [e]), queued, 'g').events.length, 1)
  assert.equal(merge(merge(s, [{ ...e, rev: 2, seq: 2 }]), [e]).cursor, 2)
})
test('Role boundaries and composite tenant constraints', () => {
  assert.equal(can('viewer', 'track'), false)
  assert.equal(can('coach', 'manage'), false)
  assert.equal(can('owner', 'invite'), true)
  const d = new DatabaseSync(':memory:')
  d.exec(readFileSync('migrations/0001_teams.sql', 'utf8'))
  d.exec(
    "INSERT INTO teams(id,name,color) VALUES ('t','A','red'),('b','B','blue'); INSERT INTO seasons VALUES('t','s','A');INSERT INTO players VALUES('b','p','B','R')",
  )
  assert.throws(() => d.exec("INSERT INTO rosters VALUES('t','s','p',1,'G')"), /FOREIGN KEY/)
  assert.equal(d.prepare('PRAGMA foreign_key_check').all().length, 0)
  d.close()
})
test('SQLite snapshot restores revision and derived score together', async () => {
  const { backup } = await import('node:sqlite')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(tmpdir() + '/rinkiq-restore-')
  const from = new DatabaseSync(':memory:')
  try {
    from.exec(readFileSync('migrations/0001_teams.sql', 'utf8'))
    from.exec(`INSERT INTO users VALUES('u','local@example.org');
 INSERT INTO teams(id,name,color) VALUES ('t','Test','red');
 INSERT INTO seasons VALUES ('t','s','Local');
 INSERT INTO opponents VALUES ('t','v','Visitors');
 INSERT INTO games(team,id,season,opponent,date,home,kind,minutes,periods,ot) VALUES ('t','g','s','v','2026-01-02',1,'Playoff',20,3,5);`)
    from
      .prepare(
        "INSERT INTO event_revisions(team,game,id,rev,op,user,created,data) VALUES ('t','g','p',1,'o','u',1,?)",
      )
      .run(JSON.stringify({ ...e, player: null, helpers: [] }))
    await backup(from, dir + '/copy.db')
    const to = new DatabaseSync(dir + '/copy.db')
    try {
      assert.equal(to.prepare('SELECT goals FROM team_stats').get()?.goals, 1)
      assert.equal(to.prepare('SELECT rev FROM game_events').get()?.rev, 1)
      assert.equal(to.prepare('PRAGMA foreign_key_check').all().length, 0)
    } finally {
      to.close()
    }
  } finally {
    from.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

import { insights, reviewReasons } from '../src/analytics/insights'
test('Game highlights follow revisions, missing values and corrections', () => {
  const rows = [
    e,
    { ...e, period: 2, side: 'them' as const, type: 'Shot' as const, xy: null },
    { ...e, period: 2, side: 'them' as const, type: 'Shot' as const, xy: null },
  ]
  assert.deepEqual(reviewReasons(rows[1]), ['Location'])
  assert.deepEqual(reviewReasons({ ...e, player: null, xy: null }), ['Location', 'Scorer'])
  const values = insights(rows, [g], [], false)
  assert.equal(values.find((x) => x.label === 'Largest shot gap')?.value, 'P2 · -2')
  assert.equal(values.find((x) => x.label === 'High danger')?.value, '1–0')
  assert.deepEqual(insights([{ ...e, removed: true }], [g], [], false), [])
})
test('Shot share windows use only final games with observed shots', () => {
  const games = ['a', 'b', 'c', 'd'].map((id, i) => ({
    ...g,
    id,
    status: i === 3 ? 'Live' : 'Final',
    date: '2026-11-0' + (i + 1),
  }))
  const plays = [
    { ...e, game: 'a', side: 'them' as const },
    { ...e, game: 'b' },
    { ...e, game: 'd', side: 'them' as const },
  ]
  assert.equal(insights(plays, games, [], true).find((x) => x.label === 'Shot share')?.value, '100%')
  assert.equal(
    insights(plays.slice(1), games, [], true).some((x) => x.label === 'Shot share'),
    false,
  )
})

import { scheduleRow, playRow } from '../src/shared/imports'
test('Pasted schedules and event rows resolve headings, clocks, jerseys and repeat imports', async () => {
  const [r] = parseCSV('Game Date\tOpponent\tScore\n12/8/2026\t@ Lakeview\t4 – 3')
  const game = scheduleRow(r, 'fall')
  assert.equal(game.home, false)
  assert.equal(game.date, '2026-12-08')
  assert.equal(game.official, '4-3')
  assert.equal(game.ot, 5)
  const [play] = parseCSV('Period;Time remaining;Event;Team;Jersey;X;Y\nP2;11:03;shot on goal;us;#17;0.8;0.5')
  const roster = [{ name: 'Example Skater', id: 'a', pos: 'D', season: 'fall', hand: 'L', number: 17 }]
  const b = await playRow(play, g, 'Home', roster)
  assert.equal(b.clock, 663)
  assert.equal(b.player, 'a')
  assert.equal(b.type, 'Shot')
  assert.equal(b.id, (await playRow({ ...play, Jersey: 'Example Skater' }, g, 'Home', roster)).id)
  await assert.rejects(playRow({ ...play, Jersey: '#10' }, g, 'Home', roster))
  await assert.rejects(playRow({ ...play, Period: '7' }, g, 'Home', roster))
  const exported = parseCSV(csv(exportEvents([e], 'team')))[0]
  assert.deepEqual(
    await playRow(exported, g, 'Home', [...roster, ...['x', 'a'].map((id) => ({ ...roster[0], id }))]),
    parsePlay(exported),
  )
})
