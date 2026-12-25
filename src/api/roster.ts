import { z } from 'zod'
import { can } from '../shared/types'
import { parseRoster } from '../shared/roster'
import type { C } from './auth'

// Fetch only public sports sites, including after redirects. Never proxy arbitrary hosts,
// staff credentials, upstream errors, scripts or response markup to the browser.
const sites = [
  'nj.com',
  'maxpreps.com',
  'eliteprospects.com',
  'usahockey.com',
  'hockeyshift.com',
  'sportngin.com',
  'hockeytech.com',
  'gamesheetinc.com',
  'hockeycanada.ca',
  'nhl.com',
  'sportsengine.com',
  'pointstreak.com',
]
export function rosterUrl(value: string, base?: URL) {
  const url = new URL(value, base)
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !sites.some((domain) => url.hostname === domain || url.hostname.endsWith('.' + domain))
  )
    throw Error('Unsupported roster host')
  url.hash = ''
  return url
}
export async function loadRoster(value: string, request: typeof fetch = fetch) {
  let url = rosterUrl(value)
  const signal = AbortSignal.timeout(8500)
  for (let i = 0; i < 4; i++) {
    const res = await request(url, {
      redirect: 'manual',
      signal,
      headers: { Accept: 'text/html, text/plain, text/csv' },
    })
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.has('Location')) {
      await res.body?.cancel()
      url = rosterUrl(res.headers.get('Location')!, url)
      continue
    }
    if (
      !res.ok ||
      !res.body ||
      !/^text\/(html|plain|csv)(;|$)/i.test(res.headers.get('content-type') ?? '') ||
      Number(res.headers.get('content-length')) > 2000000
    ) {
      await res.body?.cancel()
      throw Error('Roster page unavailable')
    }
    const reader = res.body.getReader(),
      decoder = new TextDecoder()
    let bytes = 0,
      html = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > 2000000) {
        await reader.cancel()
        throw Error('Roster page too large')
      }
      html += decoder.decode(value, { stream: true })
    }
    return parseRoster(html + decoder.decode())
  }
  throw Error('Too many redirects')
}
export async function rosterPreview(c: C) {
  if (!can(c.var.role, 'coach')) return c.json({ error: 'Insufficient permission' }, 403)
  const { url } = z.object({ url: z.string().trim().max(2048) }).parse(await c.req.json())
  try {
    const rows = await loadRoster(url)
    if (rows.length) return c.json({ rows })
  } catch {
    /* Provider blocks, unsupported sites and timeouts have the same paste fallback. */
  }
  return c.json(
    {
      error:
        'Couldn’t read this link. Open the roster in your browser, copy the player list and paste it here.',
    },
    422,
  )
}
