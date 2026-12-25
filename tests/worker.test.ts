import test from 'node:test'
import { createHash, randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
test('Worker authentication, file scope, game race, retries, reconnect and restart', async () => {
  const path = mkdtempSync(join(tmpdir(), 'rinkiq-'))
  const out = await build({
    entryPoints: ['src/worker/index.ts'],
    format: 'esm',
    bundle: true,
    external: ['cloudflare:workers', 'node:*'],
    write: false,
    platform: 'browser',
  })
  const config = convertV4MiniflareOptions({
    cf: false,
    modules: true as const,
    script: out.outputFiles[0].text,
    compatibilityDate: '2026-12-17',
    d1Databases: ['DB'],
    durableObjects: {
      GATE: { className: 'PasswordGate', useSQLite: true },
      ROOM: { className: 'GameRoom', useSQLite: true },
    },
    ratelimits: {
      SIGN_IN_LIMIT: { namespace_id: '124', simple: { limit: 30, period: 60 as const } },
      LIMIT: { namespace_id: '123', simple: { limit: 160, period: 60 as const } },
    },
    bindings: { STAGE: 'staging' },
    r2Buckets: ['FILES'],
    resourcePersistencePath: path,
  })
  let mf = new Miniflare(config)
  const origin = 'https://localhost'
  let cookie = ''
  const req = (route: string, data?: unknown, headers: Record<string, string> = {}) =>
    mf.dispatchFetch(origin + '/api' + route, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { origin, cookie, 'X-RinkIQ': '1', 'content-type': 'application/json', ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
  const read = async (route: string, data?: unknown) => {
    const r = await req(route, data)
    const b = (await r.json()) as any
    assert.equal(r.status, 200, JSON.stringify(b))
    return b
  }
  try {
    const d = await mf.getD1Database('DB')
    const sql =
      readFileSync('migrations/0001_teams.sql', 'utf8') +
      readFileSync('migrations/0002_passwords.sql', 'utf8')
    const statements = sql.split(/;\n(?=CREATE|--|INSERT INTO xg_models|$)/).filter((s) => s.trim())
    await d.batch(statements.map((s) => d.prepare(s)))
    assert.equal(
      (
        await mf.dispatchFetch('https://untrusted.test/api/me', {
          headers: { 'cf-access-authenticated-user-email': 'foo@example.org' },
        })
      ).status,
      401,
    )
    assert.equal((await req('/teams', {}, { origin: 'https://another.test' })).status, 403)
    assert.equal((await req('/me')).status, 401)
    assert.equal((await req('/teams', {})).status, 401)
    const token = randomBytes(32).toString('hex')
    const password = randomBytes(24).toString('hex')
    const username = 'manager'
    await d.prepare("INSERT INTO users VALUES ('keeper','manager@rinkiq.test')").run()
    await d
      .prepare(
        "INSERT INTO credentials(user,username,setup_hash,setup_until) VALUES ('keeper','manager',?,unixepoch()+3600)",
      )
      .bind(createHash('sha256').update(token).digest('hex'))
      .run()
    const activate = { username, password, token }
    const getCookie = async (r: Awaited<ReturnType<typeof req>>) => {
      assert.equal(r.status, 200, await r.text())
      const value = r.headers.get('set-cookie')!
      assert.ok(
        value.includes('__Host-rinkiq=') &&
          value.includes('HttpOnly') &&
          value.includes('Secure') &&
          value.includes('SameSite=Strict'),
      )
      return value.split(';')[0]
    }
    assert.equal((await req('/auth/activate', { ...activate, password: 'short' })).status, 400)
    assert.equal((await req('/auth/activate', { ...activate, token: 'a'.repeat(64) })).status, 401)
    cookie = await getCookie(await req('/auth/activate', activate))
    assert.equal((await req('/auth/activate', activate)).status, 401)
    assert.equal((await read('/me')).user, 'keeper')
    await read('/auth/logout', {})
    assert.equal((await req('/me')).status, 401)
    assert.equal((await req('/auth/login', { username, password: 'wrong' })).status, 401)
    assert.equal(
      (await req('/auth/login', { username, password }, { origin: 'https://other.test' })).status,
      403,
    )
    const first = await getCookie(await req('/auth/login', { username: 'Manager', password }))
    cookie = first
    const next = randomBytes(22).toString('hex')
    cookie = await getCookie(await req('/auth/password', { currentPassword: password, password: next }))
    assert.equal((await req('/me', undefined, { cookie: first })).status, 401)
    assert.equal((await req('/auth/login', { username, password })).status, 401)
    const me = await read('/me')
    assert.equal(me.username, 'manager')
    const t = (await read('/teams', { name: 'Test', season: '2026', color: '#112255' })).id
    const base = '/t/' + t
    const s = (await read(base + '/workspace')).seasons[0].id
    assert.equal((await req(base + '/roster-preview', { url: 'https://example.invalid/roster' })).status, 422)
    const invitation = await read(base + '/records/invite', { username: 'assist', role: 'viewer' })
    assert.ok(invitation.setup)
    const owner = cookie
    cookie = ''
    cookie = await getCookie(
      await req('/auth/activate', { username: 'assist', token: invitation.setup, password: next }),
    )
    assert.equal((await read('/me')).teams[0].role, 'viewer')
    assert.equal((await req(base + '/roster-preview', { url: 'https://example.invalid/roster' })).status, 403)
    assert.equal((await req(base + '/records/invite', { username: 'other', role: 'coach' })).status, 403)
    const member = cookie
    cookie = owner
    await read(base + '/records/invite', { username: 'assist', role: 'remove' })
    assert.equal((await req(base + '/workspace', undefined, { cookie: member })).status, 403)
    const record = await d
      .prepare("SELECT password_hash,setup_hash FROM credentials WHERE user='keeper'")
      .first()
    assert.ok(!JSON.stringify(record).includes(next))
    assert.equal(record?.setup_hash, null)

    await read(base + '/records/player', { name: 'Test player', number: 4, pos: 'C', hand: 'L', season: s })
    const game = (
      await read(base + '/records/game', {
        season: s,
        rival: 'Visitors',
        date: '2026-01-04',
        home: true,
        kind: 'Exhibition',
        minutes: 20,
        periods: 3,
        ot: 0,
      })
    ).id
    const p = base + '/g/' + game + '/'
    assert.equal((await req('/t/notmine/workspace')).status, 403)
    assert.equal(
      (await req('/t/notmine/g/' + game + '/live', undefined, { Upgrade: 'websocket' })).status,
      403,
    )
    assert.equal((await req('/t/notmine/files/a')).status, 403)
    const upload = await req(base + '/files', [1], {
      'content-type': 'application/json',
      'content-length': '3',
    })
    assert.equal(upload.status, 200)
    const f = (await upload.json()) as any
    assert.equal((await req(base + '/files/' + f.id)).status, 200)
    const other = (await read('/teams', { name: 'Other', season: '2027', color: '#001122' })).id
    assert.equal((await req('/t/' + other + '/files/' + f.id)).status, 404)
    assert.equal((await req('/t/' + other + '/g/' + game + '/events')).status, 404)
    const open = async () => {
      const r = await req(p + 'live', undefined, { Upgrade: 'websocket' })
      assert.equal(r.status, 101)
      r.webSocket!.accept()
      return r.webSocket!
    }
    const one = await open(),
      two = await open()
    const heard = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('No live update')), 3000)
      two.addEventListener('message', (e) => {
        const b = JSON.parse(String(e.data))
        if (b.seq) {
          clearTimeout(timer)
          resolve(b.seq)
        }
      })
    })
    const a = {
      op: 'first',
      base: 0,
      data: {
        id: 'a',
        type: 'Shot',
        clock: 1100,
        period: 1,
        player: null,
        xy: null,
        side: 'us',
        strength: '5v5',
      },
    }
    const [x, y] = await Promise.all([read(p + 'events', a), read(p + 'events', a)])
    assert.equal(x.seq, y.seq)
    assert.equal(await heard, x.seq)
    const edit = { ...a, op: 'edit', base: 1, data: { ...a.data, type: 'Goal' } }
    const race = await Promise.all([req(p + 'events', edit), req(p + 'events', { ...edit, op: 'other' })])
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
    assert.equal((await read(base + '/workspace')).games[0].gf, 1)
    const clock = { period: 1, remaining: 1050, running: false, status: 'Live', rev: 0 }
    assert.equal((await read(p + 'clock', clock)).rev, 1)
    assert.equal((await req(p + 'clock', clock)).status, 409)
    one.close()
    two.close()
    await mf.dispose()
    mf = new Miniflare(config)
    const three = await open()
    const b = await read(p + 'events?after=' + x.seq)
    assert.equal(b.events.length, 1)
    assert.equal(b.events[0].type, 'Goal')
    assert.equal(b.clock.remaining, 1050)
    three.close()
    const save = {
      ...a,
      op: 'save',
      data: { ...a.data, id: 'save', side: 'them', type: 'Save', goalie: 'outside' },
    }
    assert.equal((await req(p + 'events', save)).status, 422)
    const keeper = (await read(base + '/workspace')).players[0].id
    assert.equal(
      (await read(p + 'events', { ...save, data: { ...save.data, goalie: keeper } })).goalie,
      keeper,
    )
    const db = await mf.getD1Database('DB')
    await db.prepare("UPDATE memberships SET role='viewer' WHERE user=? AND team=?").bind(me.user, t).run()
    assert.equal((await req(p + 'events', a)).status, 403)
    assert.equal((await req(base + '/records/invite', {})).status, 403)
  } finally {
    await mf.dispose()
    rmSync(path, { recursive: true, force: true })
  }
})
