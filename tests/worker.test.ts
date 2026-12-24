import test from 'node:test'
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
    external: ['cloudflare:workers'],
    write: false,
    platform: 'browser',
  })
  const config = convertV4MiniflareOptions({
    cf: false,
    modules: true as const,
    script: out.outputFiles[0].text,
    compatibilityDate: '2026-12-17',
    d1Databases: ['DB'],
    durableObjects: { ROOM: { className: 'GameRoom', useSQLite: true } },
    ratelimits: { LIMIT: { namespace_id: '123', simple: { limit: 160, period: 60 as const } } },
    bindings: { STAGE: 'local', ISSUER: '', AUD: '' },
    r2Buckets: ['FILES'],
    resourcePersistencePath: path,
  })
  let mf = new Miniflare(config)
  const origin = 'http://localhost'
  const req = (route: string, data?: unknown, headers: Record<string, string> = {}) =>
    mf.dispatchFetch(origin + '/api' + route, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { origin, 'X-RinkIQ': '1', 'content-type': 'application/json', ...headers },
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
    const sql = readFileSync('migrations/0001_teams.sql', 'utf8')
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
    const me = await read('/me')
    const t = (await read('/teams', { name: 'Test', season: '2026', color: '#112255' })).id
    const base = '/t/' + t
    const s = (await read(base + '/workspace')).seasons[0].id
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
    const db = await mf.getD1Database('DB')
    await db.prepare("UPDATE memberships SET role='viewer' WHERE user=? AND team=?").bind(me.user, t).run()
    assert.equal((await req(p + 'events', a)).status, 403)
    assert.equal((await req(base + '/records/invite', {})).status, 403)
  } finally {
    await mf.dispose()
    rmSync(path, { recursive: true, force: true })
  }
})
