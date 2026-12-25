import { createHash, randomBytes } from 'node:crypto'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { z } from 'zod'
import type { Context } from 'hono'
import type { Role } from '../shared/types'
export interface Env {
  DB: D1Database
  STAGE: string
  LIMIT: RateLimit
  SIGN_IN_LIMIT: RateLimit
  FILES?: R2Bucket
  STREAM_TOKEN?: string
  STREAM_ACCOUNT?: string
}
export type App = {
  Bindings: Env
  Variables: { user: string; username: string; team: string; role: Role; expires: number }
}
export type C = Context<App>
export const stmt = (db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args)
export const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export const secret = () => randomBytes(32).toString('hex')
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_.-]{2,31}$/)
const pass = z.string().min(15).max(256)
const attempts = {
  login: z.strictObject({ username, password: z.string().min(1).max(256) }),
  activate: z.strictObject({ username, token: z.string().regex(/^[0-9a-f]{64}$/), password: pass }),
  change: z.strictObject({ currentPassword: z.string().min(1).max(256), password: pass }),
}
export type Attempt = {
  username: string
  password: string
  currentPassword?: string
  token?: string
  user?: string
}
const lifetime = 7 * 24 * 3600
function cookie(c: C) {
  const local = c.env.STAGE === 'local' && new URL(c.req.url).protocol === 'http:'
  return {
    name: local ? 'rinkiq-local' : '__Host-rinkiq',
    options: { secure: !local, httpOnly: true, sameSite: 'Strict' as const, path: '/' },
  }
}
export async function identity(c: C) {
  const value = getCookie(c, cookie(c).name)
  if (!value || !/^[\da-f]{64}$/.test(value)) return null
  return stmt(
    c.env.DB,
    `SELECT s.user,c.username,s.expires FROM sessions s JOIN credentials c
 ON s.user=c.user AND s.version=c.version WHERE s.digest=? AND s.expires>unixepoch()`,
    digest(value),
  ).first<{ user: string; username: string; expires: number }>()
}
export async function logout(c: C) {
  const { name, options } = cookie(c)
  const token = getCookie(c, name)
  if (token) await stmt(c.env.DB, 'DELETE FROM sessions WHERE digest=?', digest(token)).run()
  deleteCookie(c, name, options)
  return c.json({ ok: true })
}
export async function authenticate(c: C, kind: keyof typeof attempts) {
  const ip = c.req.header('cf-connecting-ip') ?? 'local'
  if (!(await c.env.SIGN_IN_LIMIT.limit({ key: ip })).success)
    return c.json({ error: 'Too many attempts. Try again in a minute.' }, 429)
  const body = attempts[kind].safeParse(await c.req.json())
  if (!body.success)
    return c.json(
      {
        error:
          kind === 'login'
            ? 'Invalid username or password.'
            : 'Check the setup link and use a password of 15–256 characters.',
      },
      400,
    )
  const data: Attempt =
    kind === 'change' ? { ...body.data, username: c.var.username, user: c.var.user } : (body.data as Attempt)
  const gates = (c.executionCtx.exports as unknown as { PasswordGate: DurableObjectNamespace }).PasswordGate
  const gate = gates.get(gates.idFromName('account-auth'))
  const r = await gate.fetch('https://internal/' + kind, { method: 'POST', body: JSON.stringify(data) })
  if (r.status === 429) return c.json({ error: 'Too many attempts. Wait a few minutes and try again.' }, 429)
  if (r.status === 401)
    return c.json(
      {
        error: kind === 'activate' ? 'Setup link expired or already used.' : 'Invalid username or password.',
      },
      401,
    )
  if (!r.ok) throw Error('Authentication unavailable')
  const { user, version } = await r.json<{ user: string; version: number }>()
  const token = secret()
  const { name, options } = cookie(c)
  const old = getCookie(c, name)
  await c.env.DB.batch([
    stmt(c.env.DB, 'DELETE FROM sessions WHERE expires<=unixepoch()'),
    stmt(c.env.DB, 'DELETE FROM sessions WHERE digest=?', digest(old ?? '')),
    stmt(
      c.env.DB,
      'INSERT INTO sessions(digest,user,version,expires) VALUES(?,?,?,unixepoch()+?)',
      digest(token),
      user,
      version,
      lifetime,
    ),
  ])
  setCookie(c, name, token, { ...options, maxAge: lifetime })
  return c.json({ ok: true })
}
export function audit(c: C, action: string, target: string, team = c.var.team) {
  return stmt(
    c.env.DB,
    'INSERT INTO audit_logs(team,user,action,target) VALUES(?,?,?,?)',
    team,
    c.var.user,
    action,
    target,
  )
}
