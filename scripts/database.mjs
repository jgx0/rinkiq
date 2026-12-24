// Operator-only. Never bundled with the Worker or exposed to a browser.
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { basename } from 'node:path'
const {
  CLOUDFLARE_API_TOKEN: token,
  CLOUDFLARE_ACCOUNT_ID: account,
  D1_ID: source,
  RESTORE_D1_ID: target,
} = process.env
const action = process.argv[2],
  restore = action === 'restore'
if (!['backup', 'restore'].includes(action) || !token || !account || !source)
  throw Error('See docs/operations.md for required credentials')
const id = restore ? target : source
if (!id || !/^[-a-f0-9]{36}$/.test(id) || (restore && id === source))
  throw Error('Use a new, empty restore database')
async function call(path, body) {
  const r = await fetch(
    'https://api.cloudflare.com/client/v4/accounts/' + account + '/d1/database/' + id + '/' + path,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  )
  if (!r.ok) throw Error('Cloudflare D1 request failed (' + r.status + ')')
  const b = await r.json()
  if (!b.success || b.result?.status === 'error') throw Error('D1 operation failed')
  return b.result
}
async function poll(data) {
  for (let i = 0; i < 900; i++) {
    if (data.success === false || data.status === 'error') throw Error('D1 operation incomplete')
    if (data.status === 'complete' || data.result?.signed_url) return data.result
    if (!data.at_bookmark) throw Error('Missing D1 polling bookmark')
    await delay(1000)
    data = await call(restore ? 'import' : 'export', {
      ...(restore ? { action: 'poll' } : { output_format: 'polling' }),
      current_bookmark: data.at_bookmark,
    })
  }
  throw Error('Polling timeout. Inspect database before retrying.')
}
if (!restore) {
  await mkdir('private', { recursive: true, mode: 0o700 })
  const path = 'private/backup-' + Date.now() + '.sql'
  const result = await poll(await call('export', { output_format: 'polling' }))
  const file = await fetch(result.signed_url)
  if (!file.ok) throw Error('Backup download failed')
  await pipeline(file.body, createWriteStream(path, { flags: 'wx', mode: 0o600 }))
  console.log('Saved', path)
} else {
  const name = process.argv[3] || ''
  if (!/^backup-\d+\.sql$/.test(name) || basename(name) !== name)
    throw Error('Provide a backup filename inside private/')
  const file = 'private/' + name
  const tables = await call('query', {
    sql: "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  })
  if (tables[0].results.length) throw Error('Target database is not empty')
  const hash = createHash('md5')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  const etag = hash.digest('hex')
  const { filename, upload_url } = await call('import', { action: 'init', etag })
  if (upload_url) {
    const r = await fetch(upload_url, {
      method: 'PUT',
      body: createReadStream(file),
      duplex: 'half',
      headers: { 'Content-Length': String((await stat(file)).size) },
    })
    if (!r.ok || r.headers.get('etag')?.replaceAll('"', '') !== etag)
      throw Error('Upload failed verification')
  }
  await poll(await call('import', { action: 'ingest', filename, etag }))
  const r = await call('query', {
    sql: 'PRAGMA foreign_key_check; SELECT COUNT(*) n FROM teams; SELECT COUNT(*) n FROM event_revisions;',
  })
  if (r[0].results.length) throw Error('Restored database has foreign key violations')
  console.log(
    'Restore complete. Compare team and revision counts with your source.',
    r[1].results[0].n,
    r[2].results[0].n,
  )
}
