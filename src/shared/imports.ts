import { fixture } from './forms'
import { length, types, type Player, type Game } from './types'
import { parsePlay } from './data'

const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, '')
function columns(row: Record<string, string>) {
  const entries = new Map(Object.entries(row).map(([k, v]) => [key(k), v.trim()]))
  return (...keys: string[]) => keys.map((k) => entries.get(k)).find(Boolean) ?? ''
}
export function scheduleRow(row: Record<string, string>, season: string) {
  const get = columns(row)
  if (get('id')) throw Error('Remove IDs when importing new games')
  const team = get('rival', 'opponent', 'opposingteam', 'team')
  const rival = team.replace(/^(?:vs\.?|at|@)\s+/i, '')
  let date = get('date', 'gamedate', 'day')
  date = date.replace(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/,
    (_, m, d, y) => y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'),
  )
  const venue = get('home', 'homeaway', 'venue', 'ha', 'site') || team.match(/^(vs\.?|at|@)\s+/i)?.[1] || ''
  if (!/^(home|h|vs\.?|true|1|away|a|at|@|false|0)$/i.test(venue))
    throw Error('Include Home/Away or use vs and @ before the opponent')
  const kind = get('kind', 'type', 'gametype') || 'Regular season'
  return fixture.parse({
    rival,
    season,
    date,
    home: /^(home|h|vs\.?|true|1)$/i.test(venue),
    kind: fixture.shape.kind.options.find((x) => key(x) === key(kind)),
    minutes: Number(get('minutes', 'periodminutes', 'periodlength') || 20),
    periods: Number(get('periods') || 3),
    ot: Number(get('ot', 'overtime') || 5),
    notes: get('notes', 'note'),
    official: get('official', 'score', 'finalscore').replace(/\s*[–:-]\s*/, '-') || null,
  })
}

export async function playRow(row: Record<string, string>, game: Game, team: string, roster: Player[]) {
  const get = columns(row)
  const r: Record<string, string> = {}
  for (const k of [
    'ice',
    'helpers',
    'xy',
    'to',
    'removed',
    'rush',
    'movement',
    'rebound',
    'minutes',
    'seconds',
    'shot',
    'text',
    'result',
  ])
    r[k] = get(k)
  const side = get('side', 'team')
  r.side =
    /^(us|for)$/i.test(side) || side.toLowerCase() === team.toLowerCase()
      ? 'us'
      : /^(them|against|opponent)$/i.test(side) || side.toLowerCase() === game.rival.toLowerCase()
        ? 'them'
        : side
  const type = get('type', 'event', 'eventtype', 'play')
  r.type =
    types.find((x) => key(x) === key(type)) ??
    (
      {
        sog: 'Shot',
        shotongoal: 'Shot',
        missedshot: 'Miss',
        blockedshot: 'Block',
        zoneentry: 'Entry',
        zoneexit: 'Exit',
      } as Record<string, string>
    )[key(type)] ??
    type
  r.clock = get('clock', 'time', 'remaining', 'timeremaining').replace(/^(\d{1,2}):([0-5]\d)$/, (_, m, s) =>
    String(+m * 60 + +s),
  )
  r.period = get('period', 'per', 'p')
    .replace(/^p(\d+)$/i, '$1')
    .replace(/^ot$/i, String(game.periods + 1))
  r.strength = (get('strength', 'manpower') || '5v5').replace(/\s*(?:v|x|on)\s*/i, 'v')
  r.id = get('id', 'eventid') || 'new'
  const saving = r.type === 'Save' && r.side === 'them'
  const who =
    (saving && get('goalie')) || get('player', 'skater', 'playername', 'jersey', 'number', 'playernumber')
  if (who) {
    const exact = roster.find((p) => p.id === who)
    const matching = roster.filter((p) =>
      /^#?\d{1,2}$/.test(who) ? p.number === Number(who.replace('#', '')) : key(p.name) === key(who),
    )
    if (!exact && matching.length !== 1) throw Error('Check player name or number')
    r[saving ? 'goalie' : 'player'] = (exact ?? matching[0]).id
  }
  if (!r.xy && (get('x') || get('y'))) {
    if (!get('x') || !get('y')) throw Error('Include both x and y')
    r.xy = JSON.stringify([Number(get('x')), Number(get('y'))])
  }
  const b = parsePlay(r)
  if (b.period > game.periods + (game.ot ? 1 : 0) || b.clock > length(game, b.period))
    throw Error('Check period and time remaining')
  if (!get('id', 'eventid')) {
    // Stable IDs keep a repeated import from doubling identical rows in a game.
    const bytes = new TextEncoder().encode(JSON.stringify([game.id, b]))
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    b.id = 'import-' + Array.from(digest.slice(0, 16), (n) => n.toString(16).padStart(2, '0')).join('')
  }
  return b
}
