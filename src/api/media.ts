import { z } from 'zod'
import { can, id, uid } from '../shared/types'
import { type C, stmt, audit } from './auth'
export async function upload(c: C) {
  const { team, role } = c.var
  if (!can(role, 'coach') || !c.env.FILES) return c.json({ error: 'Storage unavailable' }, 403)
  const size = Number(c.req.header('content-length')),
    mime = c.req.header('content-type') ?? ''
  if (
    !size ||
    size > 8 * 1024 * 1024 ||
    !c.req.raw.body ||
    !['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv', 'application/json'].includes(
      mime,
    )
  )
    return c.json({ error: 'Unsupported content' }, 415)
  const key = uid()
  await c.env.FILES.put(team + '/' + key, c.req.raw.body, { httpMetadata: { contentType: mime } })
  try {
    await c.env.DB.batch([
      stmt(c.env.DB, 'INSERT INTO files VALUES(?,?,?,?,?)', team, key, key, mime, size),
      audit(c, 'upload', key),
    ])
  } catch (e) {
    await c.env.FILES.delete(team + '/' + key)
    throw e
  }
  return c.json({ id: key })
}
export async function file(c: C) {
  const t = c.var.team,
    k = id.parse(c.req.param('key'))
  const mime = await stmt(c.env.DB, 'SELECT mime FROM files WHERE team=? AND id=?', t, k).first<string>(
    'mime',
  )
  if (!mime || !c.env.FILES) return c.json({ error: 'File unavailable' }, 404)
  const f = await c.env.FILES.get(t + '/' + k)
  if (!f) return c.json({ error: 'File unavailable' }, 404)
  return new Response(f.body, {
    headers: {
      'Content-Type': mime,
      'Cache-Control': 'private, no-store',
      'Content-Disposition': mime.startsWith('image/') ? 'inline' : 'attachment',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  })
}
export async function stream(c: C) {
  const { team, role } = c.var,
    game = id.parse(c.req.param('game'))
  const { STREAM_ACCOUNT, STREAM_TOKEN, DB } = c.env
  if (
    !STREAM_ACCOUNT ||
    !STREAM_TOKEN ||
    !(await stmt(DB, 'SELECT 1 FROM games WHERE team=? AND id=?', team, game).first())
  )
    return c.json({ error: 'Stream unavailable' }, 404)
  const endpoint = 'https://api.cloudflare.com/client/v4/accounts/' + STREAM_ACCOUNT + '/stream'
  const token = { Authorization: 'Bearer ' + STREAM_TOKEN }
  const b = z
    .object({ size: z.int().min(1).max(30000000000).optional(), video: id.optional() })
    .parse(await c.req.json())
  if (b.size) {
    if (!can(role, 'coach')) return c.json({ error: 'No upload permission' }, 403)
    const r = await fetch(endpoint + '?direct_user=true', {
      method: 'POST',
      headers: {
        ...token,
        'Tus-Resumable': '1.0.0',
        'Upload-Length': String(b.size),
        'Upload-Metadata':
          'maxDurationSeconds ' +
          btoa('10800') +
          ',requiresignedurls,expiry ' +
          btoa(new Date(Date.now() + 3600000).toISOString()),
      },
    })
    const url = r.headers.get('Location'),
      key = r.headers.get('stream-media-id')
    if (!r.ok || !url || !key) throw Error('Stream rejected upload')
    await DB.batch([
      stmt(DB, "INSERT INTO videos VALUES(?,?,?,'stream','',0,'uploading')", team, game, key),
      audit(c, 'stream', key),
    ])
    return c.json({ url, key })
  }
  const key = b.video
  if (
    !key ||
    !(await stmt(
      DB,
      "SELECT 1 FROM videos WHERE team=? AND game=? AND id=? AND source='stream'",
      team,
      game,
      key,
    ).first())
  )
    return c.json({ error: 'Video unavailable' }, 404)
  const info = await (await fetch(endpoint + '/' + key, { headers: token })).json<any>()
  if (!info.success || !info.result.requireSignedURLs) throw Error('Private playback unavailable')
  const status = info.result.status.state
  await stmt(DB, 'UPDATE videos SET status=? WHERE team=? AND game=? AND id=?', status, team, game, key).run()
  if (!info.result.readyToStream) return c.json({ status })
  const signed = await (
    await fetch(endpoint + '/' + key + '/token', { method: 'POST', headers: token })
  ).json<any>()
  if (!signed.success) throw Error('Playback error')
  return c.json({ status, url: 'https://iframe.cloudflarestream.com/' + signed.result.token })
}
