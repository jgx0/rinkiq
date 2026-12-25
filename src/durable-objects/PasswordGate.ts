import { DurableObject } from 'cloudflare:workers'
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { digest, stmt, type Attempt, type Env } from '../api/auth'

const params = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }
const dummy = 'scrypt1$' + '0'.repeat(32) + '$' + '0'.repeat(64)
function create(password: string) {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, 32, params)
  return ['scrypt1', salt.toString('hex'), hash.toString('hex')].join('$')
}
function matches(password: string, record: string) {
  const [algorithm, salt, expected] = record.split('$')
  if (algorithm !== 'scrypt1' || !salt || !expected) return false
  const actual = scryptSync(password, Buffer.from(salt, 'hex'), 32, params)
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'))
}
type Credential = { user: string; version: number; password_hash: string | null }
// Keep memory-intensive verification out of normal Worker requests and serialize attempts.
// Only the Worker can call this object. The object retains counters, never credentials.
export class PasswordGate extends DurableObject<Env> {
  async fetch(req: Request) {
    const data = await req.json<Attempt>()
    const kind = new URL(req.url).pathname
    return this.ctx.blockConcurrencyWhile(async () => {
      const s = (sql: string, ...a: unknown[]) => stmt(this.env.DB, sql, ...a)
      const deny = () => new Response(null, { status: 401 })
      const account = await s(
        'SELECT user,password_hash,version FROM credentials WHERE username=?',
        data.username,
      ).first<Credential>()
      const key = 'attempts:' + (account?.user ?? 'unknown')
      const now = Date.now()
      const failures = (this.ctx.storage.kv.get<number[]>(key) ?? []).filter((t) => now - t < 5 * 60 * 1000)
      if (kind !== '/activate' && failures.length >= 8) return new Response(null, { status: 429 })
      if (kind === '/activate') {
        if (!account || !data.token) return deny()
        const setup = digest(data.token)
        const pending = await s(
          'SELECT 1 FROM credentials WHERE user=? AND setup_hash=? AND setup_until>unixepoch() AND password_hash IS NULL',
          account.user,
          setup,
        ).first()
        if (!pending) return deny()
        const updated = await s(
          `UPDATE credentials SET password_hash=?,setup_hash=NULL,setup_until=NULL,invited_by_team=NULL
    WHERE user=? AND password_hash IS NULL AND setup_hash=? AND setup_until>unixepoch() RETURNING user,version`,
          create(data.password),
          account.user,
          setup,
        ).first()
        if (!updated) return deny()
        this.ctx.storage.kv.delete(key)
        return Response.json(updated)
      }
      if (
        !matches(data.currentPassword ?? data.password, account?.password_hash ?? dummy) ||
        !account?.password_hash
      ) {
        this.ctx.storage.kv.put(key, [...failures, now])
        return deny()
      }
      this.ctx.storage.kv.delete(key)
      if (kind === '/change') {
        if (data.user !== account.user || !data.currentPassword) return deny()
        const [r] = await this.env.DB.batch([
          s(
            `UPDATE credentials SET password_hash=?,version=version+1 WHERE user=? AND version=? RETURNING user,version`,
            create(data.password),
            account.user,
            account.version,
          ),
          s('DELETE FROM sessions WHERE user=?', account.user),
        ])
        if (!r.results.length) return deny()
        return Response.json(r.results[0])
      }
      return Response.json({ user: account.user, version: account.version })
    })
  }
}
