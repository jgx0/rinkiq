import { z } from 'zod'
import { id, label, roles, color, can, uid } from '../shared/types'
import { stmt, audit, type C } from './auth'
const text = z.string().trim().min(1).max(2000)
export const player = z.object({
  id: id.optional(),
  name: label,
  number: z.int().min(0).max(99),
  hand: z.enum(['L', 'R', 'Unknown']),
  pos: z.enum(['C', 'LW', 'RW', 'D', 'G', 'F']),
  season: id,
})
export const fixture = z.object({
  id: id.optional(),
  season: id,
  rival: label,
  date: z.iso.date(),
  home: z.boolean(),
  kind: z.enum(['Preseason', 'Regular season', 'Playoff', 'Exhibition']),
  minutes: z.int().min(1).max(60),
  periods: z.int().min(1).max(10),
  ot: z.int().min(0).max(60),
  notes: z.string().max(1500).default(''),
  official: z
    .string()
    .regex(/^\d{1,2}-\d{1,2}$/)
    .nullable()
    .default(null),
})
const schemas = {
  team: z.object({ name: label, color, logo: id.nullable().optional() }),
  season: z.object({ name: label, id: id.optional() }),
  player,
  game: fixture,
  line: z.object({
    name: label,
    kind: z.enum(['Forwards', 'Defense', 'Power play', 'Penalty kill', 'Starters']),
    season: id,
    players: z.array(id).min(1).max(7),
    id: id.optional(),
  }),
  invite: z.object({
    email: z.email().toLowerCase(),
    role: z.enum(roles).exclude(['owner']).or(z.literal('remove')),
  }),
  note: z.object({
    game: id,
    kind: z.enum(['Observation', 'Evaluation', 'Scouting', 'Tactics', 'Checklist']),
    body: text,
    player: id.nullable().optional(),
  }),
  toggle: z.object({ id }),
  bookmark: z.object({ game: id, seconds: z.number().min(0).max(86400), body: text }),
  diagram: z.object({
    game: id,
    name: label,
    data: z
      .string()
      .max(75000)
      .refine((s) => {
        try {
          return Array.isArray(JSON.parse(s))
        } catch {
          return false
        }
      }),
  }),
  video: z.object({
    game: id,
    source: z.enum(['local', 'external']),
    url: z.union([z.url({ protocol: /^https$/ }).max(1500), z.literal('')]),
    offset: z.number().min(-86400).max(86400),
  }),
  dataset: z.object({ game: id, name: label, spec: z.string().max(4000), through: z.int().nonnegative() }),
}
export async function record(c: C) {
  const { team: t, role } = c.var
  const action = c.req.param('action') as keyof typeof schemas
  if (!Object.hasOwn(schemas, action)) return c.json({ error: 'Unknown action' }, 404)
  if (
    !can(
      role,
      action === 'invite'
        ? 'invite'
        : ['team', 'season'].includes(action)
          ? 'manage'
          : ['player', 'line', 'note', 'toggle', 'diagram', 'video'].includes(action)
            ? 'coach'
            : 'track',
    )
  )
    return c.json({ error: 'Insufficient permission' }, 403)
  const raw = await c.req.json()
  const many = Array.isArray(raw)
  if (many && !['player', 'game'].includes(action)) return c.json({ error: 'Invalid import' }, 400)
  const inputs = z
    .array(schemas[action])
    .min(1)
    .max(15)
    .parse(many ? raw : [raw])
  const s = (sql: string, ...a: unknown[]) => stmt(c.env.DB, sql, ...a)
  const batch: D1PreparedStatement[] = []
  let key = ''
  for (const row of inputs) {
    const v = row as Record<string, any>
    key = v.id ?? uid()
    switch (action) {
      case 'team':
        batch.push(s('UPDATE teams SET name=?,color=?,logo=? WHERE id=?', v.name, v.color, v.logo ?? null, t))
        break
      case 'season':
        batch.push(
          s(
            'INSERT INTO seasons(team,id,name) VALUES(?,?,?) ON CONFLICT(team,id) DO UPDATE SET name=excluded.name',
            t,
            key,
            v.name,
          ),
        )
        break
      case 'player':
        batch.push(
          s(
            'INSERT INTO players(team,id,name,hand) VALUES(?,?,?,?) ON CONFLICT(team,id) DO UPDATE SET name=excluded.name,hand=excluded.hand',
            t,
            key,
            v.name,
            v.hand,
          ),
          s(
            'INSERT INTO rosters(team,season,player,number,pos) VALUES(?,?,?,?,?) ON CONFLICT(team,season,player) DO UPDATE SET number=excluded.number,pos=excluded.pos',
            t,
            v.season,
            key,
            v.number,
            v.pos,
          ),
        )
        break
      case 'game':
        batch.push(
          s('INSERT OR IGNORE INTO opponents(team,id,name) VALUES(?,?,?)', t, uid(), v.rival),
          s(
            `INSERT INTO games(team,id,season,opponent,date,home,kind,minutes,periods,ot,notes,official) VALUES(?,?,?,(SELECT id FROM opponents WHERE team=? AND name=?),?,?,?,?,?,?,?,?)
 ON CONFLICT(team,id) DO UPDATE SET date=excluded.date,notes=excluded.notes,official=excluded.official,home=excluded.home,kind=excluded.kind,opponent=excluded.opponent`,
            t,
            key,
            v.season,
            t,
            v.rival,
            v.date,
            +v.home,
            v.kind,
            v.minutes,
            v.periods,
            v.ot,
            v.notes,
            v.official,
          ),
        )
        break
      case 'line':
        if (
          (await s(
            'SELECT COUNT(*) FROM rosters WHERE team=? AND season=? AND player IN (SELECT value FROM json_each(?))',
            t,
            v.season,
            JSON.stringify(v.players),
          ).first('COUNT(*)')) !== v.players.length
        )
          return c.json({ error: 'Check line players' }, 400)
        batch.push(
          s(
            'INSERT INTO lines VALUES(?,?,?,?,?,?) ON CONFLICT(team,id) DO UPDATE SET name=excluded.name,kind=excluded.kind,players=excluded.players',
            t,
            key,
            v.season,
            v.name,
            v.kind,
            JSON.stringify(v.players),
          ),
        )
        break
      case 'invite':
        batch.push(
          s('INSERT OR IGNORE INTO users(id,email) VALUES(?,?)', uid(), v.email),
          v.role === 'remove'
            ? s(
                "DELETE FROM memberships WHERE team=? AND user=(SELECT id FROM users WHERE email=?) AND role!='owner'",
                t,
                v.email,
              )
            : s(
                `INSERT INTO memberships VALUES(?,(SELECT id FROM users WHERE email=?),?) ON CONFLICT(team,user) DO UPDATE SET role=excluded.role WHERE role!='owner'`,
                t,
                v.email,
                v.role,
              ),
        )
        break
      case 'note':
        batch.push(
          v.kind === 'Scouting'
            ? s('INSERT INTO scouting_reports VALUES(?,?,?,?)', t, v.game, key, v.body)
            : s(
                'INSERT INTO notes(team,game,id,kind,player,body) VALUES(?,?,?,?,?,?)',
                t,
                v.game,
                key,
                v.kind,
                v.player ?? null,
                v.body,
              ),
        )
        break
      case 'toggle':
        batch.push(s("UPDATE notes SET done=1-done WHERE team=? AND id=? AND kind='Checklist'", t, key))
        break
      case 'bookmark':
        batch.push(s('INSERT INTO bookmarks VALUES(?,?,?,?,?)', t, v.game, key, v.seconds, v.body))
        break
      case 'diagram':
        batch.push(s('INSERT INTO diagrams VALUES(?,?,?,?,?)', t, v.game, key, v.name, v.data))
        break
      case 'video':
        batch.push(
          s(
            "INSERT INTO videos VALUES(?,?,?,?,?,?,'ready') ON CONFLICT(team,game,id) DO UPDATE SET url=excluded.url,offset=excluded.offset",
            t,
            v.game,
            v.source,
            v.source,
            v.source === 'local' ? '' : v.url,
            v.offset,
          ),
        )
        break
      case 'dataset':
        batch.push(
          s('INSERT INTO dataset_versions VALUES(?,?,?,?,?,?)', t, v.game, key, v.name, v.spec, v.through),
        )
        break
    }
    batch.push(audit(c, action, key))
  }
  if (many)
    batch.push(s("INSERT INTO import_jobs VALUES(?,?,?,?,'complete')", t, uid(), action, inputs.length))
  await c.env.DB.batch<Record<string, unknown>>(batch)
  return c.json({ id: key })
}
export async function workspace(c: C) {
  const t = c.var.team
  const q: Record<string, string> = {
    seasons: 'SELECT * FROM seasons WHERE team=? ORDER BY name DESC',
    players:
      'SELECT p.*,r.season,r.number,r.pos FROM players p JOIN rosters r ON p.team=r.team AND p.id=r.player WHERE p.team=? ORDER BY r.number',
    games: `SELECT g.*,o.name rival,c.period,c.remaining,c.anchor,c.running,c.status,c.rev,
 (SELECT goals FROM team_stats WHERE team=g.team AND game=g.id AND side='us') gf,
 (SELECT goals FROM team_stats WHERE team=g.team AND game=g.id AND side='them') ga
 FROM games g JOIN opponents o ON g.team=o.team AND g.opponent=o.id JOIN game_clock c ON c.team=g.team AND g.id=c.game WHERE g.team=? ORDER BY g.date DESC`,
    lines: 'SELECT * FROM lines WHERE team=?',
    notes:
      "SELECT * FROM notes WHERE team=?1 UNION ALL SELECT team,game,id,'Scouting',NULL,body,0 FROM scouting_reports WHERE team=?1",
    bookmarks: 'SELECT * FROM bookmarks WHERE team=? ORDER BY seconds',
    diagrams: 'SELECT * FROM diagrams WHERE team=?',
    videos: 'SELECT * FROM videos WHERE team=?',
    datasets: 'SELECT * FROM dataset_versions WHERE team=?',
  }
  if (can(c.var.role, 'manage'))
    q.staff = 'SELECT u.email,m.role FROM memberships m JOIN users u ON u.id=m.user WHERE team=?'
  const r = await c.env.DB.batch<Record<string, unknown>>(
    Object.values(q).map((sql) => stmt(c.env.DB, sql, t)),
  )
  const w = Object.fromEntries(Object.keys(q).map((k, i) => [k, r[i].results]))
  return c.json({
    ...w,
    staff: w.staff ?? [],
    lines: w.lines.map((l) => ({ ...l, players: JSON.parse(String(l.players)) })),
  })
}
