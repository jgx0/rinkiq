import { file, upload, stream } from '../api/media'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { identity, audit, stmt, type App } from '../api/auth'
import { workspace, record } from '../api/records'
import { can, decode, label, color, uid, id } from '../shared/types'
export { GameRoom } from '../durable-objects/GameRoom'
const app = new Hono<App>().basePath('/api')
app.onError((e, c) => {
  if (e instanceof z.ZodError || e instanceof SyntaxError)
    return c.json({ error: 'Invalid input. Check the required fields.' }, 422)
  if (/constraint/i.test(e.message))
    return c.json({ error: 'Duplicate or invalid reference. Check the season, date and jersey number.' }, 409)
  return c.json({ error: 'Service unavailable. Retry shortly.' }, 503)
})
app.use('*', async (c, next) => {
  const req = c.req.raw
  const ws = req.headers.get('upgrade')?.toLowerCase() === 'websocket'
  if (!ws) {
    c.header('Cache-Control', 'private, no-store')
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  }
  if ((req.method !== 'GET' || ws) && req.headers.get('origin') !== new URL(req.url).origin)
    return c.json({ error: 'Wrong origin' }, 403)
  if (req.method !== 'GET' && req.headers.get('x-rinkiq') !== '1')
    return c.json({ error: 'Missing request header' }, 403)
  const email = await identity(req, c.env)
  if (!email) return c.json({ error: 'Sign in with Cloudflare Access' }, 401)
  if (!(await c.env.LIMIT.limit({ key: email })).success) return c.json({ error: 'Too many requests' }, 429)
  const db = c.env.DB
  let user = await stmt(db, 'SELECT id FROM users WHERE email=?', email).first<string>('id')
  if (!user) {
    await stmt(db, 'INSERT OR IGNORE INTO users(id,email) VALUES(?,?)', uid(), email).run()
    user = await stmt(db, 'SELECT id FROM users WHERE email=?', email).first<string>('id')
  }
  c.set('user', user!)
  c.set('email', email)
  await next()
})
app.use('*', bodyLimit({ maxSize: 8 * 1024 * 1024 }))
app.get('/me', async (c) =>
  c.json({
    user: c.var.user,
    email: c.var.email,
    stage: c.env.STAGE,
    files: !!c.env.FILES,
    stream: !!(c.env.STREAM_TOKEN && c.env.STREAM_ACCOUNT),
    teams: (
      await stmt(
        c.env.DB,
        'SELECT t.*,m.role FROM teams t JOIN memberships m ON m.team=t.id WHERE user=? ORDER BY t.synthetic,t.name',
        c.var.user,
      ).all()
    ).results,
  }),
)
app.post('/teams', async (c) => {
  const b = z.object({ name: label, color, season: label }).parse(await c.req.json())
  const t = uid(),
    db = c.env.DB
  await db.batch([
    stmt(db, 'INSERT INTO teams(id,name,color) VALUES(?,?,?)', t, b.name, b.color),
    stmt(db, "INSERT INTO memberships VALUES(?,?,'owner')", t, c.var.user),
    stmt(db, 'INSERT INTO seasons VALUES(?,?,?)', t, uid(), b.season),
    audit(c, 'create', t, t),
  ])
  return c.json({ id: t })
})
app.use('/t/:team/*', async (c, next) => {
  const t = id.parse(c.req.param('team'))
  const role = await stmt(
    c.env.DB,
    'SELECT role FROM memberships WHERE user=? AND team=?',
    c.var.user,
    t,
  ).first<App['Variables']['role']>('role')
  if (!role) return c.json({ error: 'No team access' }, 403)
  c.set('team', t)
  c.set('role', role)
  await next()
})
app.post('/t/:team/files', upload)
app.get('/t/:team/files/:key', file)
app.post('/t/:team/stream/:game', stream)
app.get('/t/:team/workspace', workspace)
app.post('/t/:team/records/:action', record)
app.all('/t/:team/g/:game/:task', async (c) => {
  const { team, user, role } = c.var
  const { game, task } = c.req.param()
  const clock = await stmt(c.env.DB, 'SELECT * FROM game_clock WHERE team=? AND game=?', team, game).first()
  if (!clock) return c.json({ error: 'Game unavailable' }, 404)
  if (task === 'events' && c.req.method === 'GET') {
    const after = z.coerce
      .number()
      .int()
      .nonnegative()
      .parse(c.req.query('after') || 0)
    const rows = await stmt(
      c.env.DB,
      'SELECT * FROM event_revisions WHERE team=? AND game=? AND seq>? ORDER BY seq LIMIT 200',
      team,
      game,
      after,
    ).all<any>()
    return c.json({ clock, events: rows.results.map(decode), now: Date.now() })
  }
  const ws =
    task === 'live' && c.req.method === 'GET' && c.req.header('upgrade')?.toLowerCase() === 'websocket'
  if (!ws && (!['clock', 'events'].includes(task) || c.req.method !== 'POST' || !can(role, 'track')))
    return c.json({ error: 'Not authorized' }, 403)
  const rooms = (c.executionCtx.exports as unknown as { GameRoom: DurableObjectNamespace }).GameRoom
  const room = rooms.get(rooms.idFromName(team + ':' + game))
  const lane = z.enum(['All', 'Shots', 'Shifts', 'Zones', 'Watching']).catch('All').parse(c.req.query('lane'))
  return room.fetch(
    'https://room/' + [team, game, user, ws ? lane : task].join('/'),
    ws ? { headers: { Upgrade: 'websocket' } } : { method: 'POST', body: await c.req.text() },
  )
})
app.notFound((c) => c.json({ error: 'Unknown API route' }, 404))
export default app
