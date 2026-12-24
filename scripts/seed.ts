import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { event, type Play } from '../src/shared/types'
const db = process.env.D1_ID!
if (!db || (process.env.CI && process.env.CLOUDFLARE_API_TOKEN)) throw Error('Run via npm run seed locally')
let statements = ''
const query = (sql: string) => {
  statements += sql + '\n'
}
const players = [
  'Owen Reed',
  'Lucas Chen',
  'Jackson Hayes',
  'Kai Bennett',
  'Eli Carter',
  'Noah Kim',
  'Leo Foster',
  'Max Rivera',
  'Evan Park',
  'Theo Lane',
  'Aiden Walker',
  'Connor Brooks',
  'Drew Baker',
  'Cole Adams',
  'Liam Ross',
  'Julian Bell',
  'Mateo Diaz',
  'Ben Miller',
]
const numbers = [2, 4, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24, 26, 28, 30, 31, 88]
const rivals = [
  'Lakeview Falcons',
  'North Bay Bears',
  'Summit Wolves',
  'Glacier Kings',
  'Portland Lynx',
  'Metro Foxes',
]
let n = 31
const random = () => (n = (n * 16807) % 2147483647) / 2147483647
const pick = <T>(a: T[]) => a[Math.floor(random() * a.length)]
let sql = `INSERT OR IGNORE INTO users VALUES('manager','manager@rinkiq.test');
INSERT OR IGNORE INTO teams VALUES('demo','Cascade Peaks','#335dff',NULL,1);
INSERT OR IGNORE INTO memberships SELECT 'demo',id,'owner' FROM users WHERE email='manager@rinkiq.test';
INSERT OR IGNORE INTO seasons VALUES('demo','s','2026–27');`
players.forEach((p, i) => {
  sql += `INSERT OR IGNORE INTO players VALUES('demo','p${i}','${p}','${i % 3 ? 'L' : 'R'}');
INSERT OR IGNORE INTO rosters VALUES('demo','s','p${i}',${numbers[i]},'${i === 15 || i === 16 ? 'G' : i < 2 || [8, 9, 12, 13].includes(i) ? 'D' : ['C', 'RW', 'LW'][i % 3]}');`
})
rivals.forEach((name, i) => (sql += `INSERT OR IGNORE INTO opponents VALUES('demo','o${i}','${name}');`))
;[
  [2, 3, 4],
  [5, 6, 7],
  [10, 11, 14],
  [0, 1],
  [8, 9],
  [12, 13],
].forEach(
  (a, i) =>
    (sql += `INSERT OR IGNORE INTO lines VALUES('demo','l${i}','s','${i < 3 ? 'Line' : 'Pair'} ${(i % 3) + 1}','${i < 3 ? 'Forwards' : 'Defense'}','${JSON.stringify(a.map((x) => 'p' + x))}');`),
)
query(sql)
for (let j = 0; j < 13; j++) {
  const id = 'g' + j,
    live = j === 0,
    date = new Date(Date.UTC(2026, 11, 18 - j * 5)).toISOString().slice(0, 10)
  sql = `INSERT OR IGNORE INTO games(team,id,season,opponent,date,home,kind,minutes,periods,ot) VALUES('demo','${id}','s','o${j % 6}','${date}',${+(j % 2 === 0)},'Regular season',20,3,5);
 UPDATE game_clock SET status='${live ? 'Live' : 'Final'}',period=${live ? 2 : 3},remaining=${live ? 524 : 0} WHERE game='${id}' AND team='demo' AND rev=0;`
  let batch = 0
  for (let k = 0; k < (live ? 48 : 91); k++) {
    const recent = live && k >= 42
    const type: Play['type'] = recent
      ? (['Penalty', 'Shot', 'Faceoff', 'Shot', 'Goal', 'Shot'] as const)[k - 42]
      : live && [7, 28, 34].includes(k)
        ? 'Goal'
        : !live && random() < 0.066
          ? 'Goal'
          : pick([
              'Shot',
              'Shot',
              'Shot',
              'Shot',
              'Miss',
              'Block',
              'Takeaway',
              'Entry',
              'Faceoff',
              'Shot',
            ] as const)
    const side = (
      recent ? [0, 1, 0, 1, 0, 0][k - 42] : live && type === 'Goal' ? +(k === 28) : +(random() < 0.47)
    )
      ? 'them'
      : 'us'
    const period = recent ? 2 : live ? (k < 30 ? 1 : 2) : Math.floor(k / 31) + 1
    const clock = recent
      ? [710, 682, 655, 603, 574, 536][k - 42]
      : live
        ? 1200 - (k % 30) * 39
        : 1200 - (k % 31) * 38
    const player =
      side === 'us' ? 'p' + (recent ? [0, 0, 3, 0, 2, 4][k - 42] : Math.floor(random() * 15)) : null
    const e = event.parse({
      id: id + 'e' + k,
      side,
      type,
      player,
      period,
      clock,
      strength: '5v5',
      xy: [0.65 + random() * 0.275, 0.12 + random() * 0.76],
      result: type === 'Faceoff' ? pick(['Won', 'Lost']) : type === 'Entry' ? 'Controlled' : undefined,
      minutes: type === 'Penalty' ? 2 : undefined,
      helpers: type === 'Goal' && player ? ['p17'] : [],
      shot: ['Goal', 'Shot', 'Miss', 'Block'].includes(type) ? 'Wrist' : undefined,
    })
    sql += `INSERT OR IGNORE INTO event_revisions(team,game,op,id,rev,user,created,data) SELECT 'demo','${id}','${e.id}','${e.id}',1,id,${Date.parse(date) + k * 30000},'${JSON.stringify(e)}' FROM users WHERE email='manager@rinkiq.test';`
    if (++batch === 46) {
      query(sql)
      batch = 0
      sql = ''
    }
  }
  if (sql) query(sql)
}
mkdirSync('.cloudflare/fixtures', { recursive: true })
writeFileSync('.cloudflare/fixtures/0001_demo.sql', statements)
execFileSync(
  'cf',
  ['d1', 'migrations', 'apply', db, '--local', '--dir', '.cloudflare/fixtures', '--table', 'local_fixtures'],
  { stdio: 'inherit' },
)
console.log('Loaded synthetic season with 13 games into local D1.')
