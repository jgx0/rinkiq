import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRoster } from '../src/shared/roster'
import { loadRoster, rosterUrl } from '../src/api/roster'

test('Rosters accept pasted tables, reordered columns, accents, missing fields and CSV', () => {
  const roster = parseRoster(
    'Varsity Ice Hockey\nRoster\nYear\tPlayer\tPos.\tJersey #\tShoots\nJr.\tO’Neil, Rémy\tLeft Wing\t#14\tL\nSo.\tSam Lane\tG\t\t\nSr.\tSofia De La Cruz\tDefense\t00\tRight\n',
  )
  assert.deepEqual(roster, [
    { name: 'Rémy O’Neil', number: '14', pos: 'LW', hand: 'L' },
    { name: 'Sam Lane', number: '', pos: 'G', hand: 'Unknown' },
    { name: 'Sofia De La Cruz', number: '00', pos: 'D', hand: 'R' },
  ])
  assert.deepEqual(
    parseRoster(
      'No.,Player,Position,Class,Hand\n4,"Skater, Test",Defenseman,11,R\n4,"Skater, Test",Defenseman,11,R',
    ),
    [{ name: 'Test Skater', number: '4', pos: 'D', hand: 'R' }],
  )
  assert.deepEqual(parseRoster('first name;last name;uniform;position\nAvery;Smith;8;Centre'), [
    { name: 'Avery Smith', number: '8', pos: 'C', hand: 'Unknown' },
  ])
})
test('Numbered lines, HTML cards, split fields, split names and inline roster data', () => {
  const a = { name: 'Jamie Test', number: '8', pos: 'RW', hand: 'Unknown' }
  for (const sample of [
    '#8 Jamie Test Right Wing Jr.',
    'No. 8\nJamie Test\nRW\nJr.',
    '8\nJamie\nTest\nRW',
    'Jamie Test #8 RW',
    '<div><span>#8</span> <span>Jamie Test</span> <span>RW</span></div>',
    '<script type="application/json">{"players":[{"firstName":"Jamie","lastName":"Test","jerseyNumber":8,"position":"RW"}]}</script>',
  ]) {
    assert.deepEqual(parseRoster(sample), [a], sample)
  }
  assert.deepEqual(
    parseRoster('Home\nVarsity Ice Hockey\nNo. Name Pos. Year\nSchedule\n2026 Standings\nHead Coach\n'),
    [],
  )
})
test('Public link preview reads HTML tables as inert text and rechecks redirects', async () => {
  const page =
    '<html><head><script>throw 1</script></head><body><table><tr><th>#</th><th>Player</th><th>Pos</th><th>Grade</th></tr><tr><td>8</td><td><a>Jamie Test</a></td><td>RW</td><td>12</td></tr></table></body></html>'
  const url = 'https://highschoolsports.nj.com/school/example/boysicehockey/roster'
  let count = 0
  const result = await loadRoster(url, async (input, options) => {
    assert.equal(options?.redirect, 'manual')
    if (!count++) return Response.redirect('https://www.nj.com/roster')
    return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  })
  assert.equal(count, 2)
  assert.deepEqual(result, [{ name: 'Jamie Test', number: '8', pos: 'RW', hand: 'Unknown' }])
  assert.throws(() => rosterUrl('https://nj.com.invalid/roster'))
  assert.throws(() => rosterUrl('https://me@nj.com/roster'))
  await assert.rejects(
    loadRoster(url, async () => Response.redirect('https://example.invalid/')),
    /Unsupported/,
  )
  await assert.rejects(
    loadRoster(
      url,
      async () => new Response('x'.repeat(2000001), { headers: { 'Content-Type': 'text/plain' } }),
    ),
    /too large/,
  )
  await assert.rejects(
    loadRoster(url, async () => new Response('no', { status: 403 })),
    /unavailable/,
  )
})
