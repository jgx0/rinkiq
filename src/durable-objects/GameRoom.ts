import { DurableObject } from 'cloudflare:workers'
import { type Env, stmt } from '../api/auth'
import { clockEdit, operation, decode, length, type Game, type Action } from '../shared/types'
type Info = { team: string; game: string; user: string; task: string }
export class GameRoom extends DurableObject<Env> {
  private tail: Promise<void> = Promise.resolve()
  private send(extra: object = {}) {
    const sockets = this.ctx.getWebSockets()
    const people = sockets.map((s) => (s.deserializeAttachment() as Info).task)
    for (const s of sockets)
      try {
        s.send(JSON.stringify({ people, ...extra }))
      } catch {
        s.close(1011)
      }
  }
  async fetch(req: Request) {
    const [team, game, user, task] = new URL(req.url).pathname.slice(1).split('/')
    if (req.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const [client, server] = Object.values(new WebSocketPair())
      server.serializeAttachment({ team, game, user, task })
      this.ctx.acceptWebSocket(server)
      this.send({ refresh: true })
      return new Response(null, { status: 101, webSocket: client })
    }
    const taskBody = await req.json()
    const result = this.tail.then(() => this.commit(team, game, user, task, taskBody))
    this.tail = result.then(
      () => {},
      () => {},
    )
    return result
  }
  webSocketMessage(ws: WebSocket) {
    ws.close(1008, 'Read-only channel')
  }
  webSocketClose(ws: WebSocket, code: number) {
    if (code !== 1006) ws.close(1000)
    this.send()
  }
  private async commit(team: string, game: string, user: string, task: string, body: unknown) {
    const s = (sql: string, ...args: unknown[]) => stmt(this.env.DB, sql, ...args)
    const g = await s(
      'SELECT g.*,c.rev FROM games g JOIN game_clock c ON c.team=g.team AND c.game=g.id WHERE g.team=? AND g.id=?',
      team,
      game,
    ).first<Game>()
    if (!g) return new Response(null, { status: 404 })
    const conflict = () =>
      Response.json({ error: 'Changed on another device. Review the current version.' }, { status: 409 })
    const invalid = () => Response.json({ error: 'Check clock, players and event fields.' }, { status: 422 })
    const now = Date.now()
    if (task === 'clock') {
      const v = clockEdit.safeParse(body)
      if (!v.success) return invalid()
      const c = v.data
      if (
        c.period > g.periods + (g.ot ? 1 : 0) ||
        c.remaining > length(g, c.period) ||
        (c.running && c.status !== 'Live')
      )
        return invalid()
      if (c.rev !== g.rev) return conflict()
      const [r] = await this.env.DB.batch<Record<string, unknown>>([
        s(
          'UPDATE game_clock SET period=?,remaining=?,running=?,anchor=?,status=?,rev=rev+1 WHERE team=? AND game=? AND rev=? RETURNING *',
          c.period,
          c.remaining,
          +c.running,
          now,
          c.status,
          team,
          game,
          c.rev,
        ),
        s("INSERT INTO audit_logs(team,user,action,target) VALUES(?,?,'clock',?)", team, user, game),
      ])
      if (!r.results.length) return conflict()
      this.send({ refresh: true })
      return Response.json({ ...r.results[0], now })
    }
    const parsed = operation.safeParse(body)
    if (!parsed.success) return invalid()
    const { op, base, data }: Action = parsed.data
    const lookup = 'SELECT * FROM event_revisions WHERE team=? AND game=? AND op=?'
    const existing = await s(lookup, team, game, op).first<any>()
    if (existing)
      return existing.user === user && existing.data === JSON.stringify(data) && existing.rev === base + 1
        ? Response.json(decode(existing))
        : conflict()
    if (data.period > g.periods + (g.ot ? 1 : 0) || data.clock > length(g, data.period)) return invalid()
    const ids = [...new Set([data.player, data.goalie, ...data.helpers, ...data.ice].filter(Boolean))]
    if (
      ids.length &&
      (await s(
        'SELECT COUNT(*) AS n FROM rosters WHERE team=? AND season=? AND player IN (SELECT value FROM json_each(?))',
        team,
        g.season,
        JSON.stringify(ids),
      ).first('n')) !== ids.length
    )
      return invalid()
    const r = await s(
      `INSERT INTO event_revisions(team,game,op,id,rev,user,created,data)
 SELECT ?,?,?,?,?,?,?,? WHERE COALESCE((SELECT rev FROM game_events WHERE team=? AND game=? AND id=?),0)=? RETURNING *`,
      team,
      game,
      op,
      data.id,
      base + 1,
      user,
      now,
      JSON.stringify(data),
      team,
      game,
      data.id,
      base,
    ).first<any>()
    if (!r) return conflict()
    this.send({ seq: r.seq })
    return Response.json(decode(r))
  }
}
