import { createRemoteJWKSet, jwtVerify } from 'jose'
import { z } from 'zod'
import type { Context } from 'hono'
import type { Role } from '../shared/types'
export interface Env {
  DB: D1Database
  STAGE: string
  ISSUER: string
  AUD: string
  LIMIT: RateLimit
  FILES?: R2Bucket
  STREAM_TOKEN?: string
  STREAM_ACCOUNT?: string
}
export type App = { Bindings: Env; Variables: { user: string; email: string; team: string; role: Role } }
export type C = Context<App>
const providers = new Map<string, ReturnType<typeof createRemoteJWKSet>>()
export async function identity(req: Request, env: Env) {
  if (env.STAGE === 'local' && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(req.url).hostname))
    return 'manager@rinkiq.test'
  const token = req.headers.get('cf-access-jwt-assertion')
  if (!token || !env.AUD || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ISSUER)) return null
  let keys = providers.get(env.ISSUER)
  if (!keys) {
    keys = createRemoteJWKSet(new URL(env.ISSUER + '/cdn-cgi/access/certs'))
    providers.set(env.ISSUER, keys)
  }
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: env.ISSUER,
      audience: env.AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub', 'email'],
    })
    return z.email().parse(payload.email).toLowerCase()
  } catch {
    return null
  }
}
export const stmt = (db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args)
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
