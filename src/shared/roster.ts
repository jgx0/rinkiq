import Papa from 'papaparse'
import { Parser } from 'htmlparser2'
import type { Player } from './types'

export type Candidate = Pick<Player, 'name' | 'pos' | 'hand'> & { number: string }
export const nameKey = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}]/gu, '')
const plain = (s: string) => s.trim().replace(/\s+/g, ' ')
const uniform = (s: string) => s.match(/^(?:(?:no\.?|number|jersey)\s*)?#?\s*(\d{1,2})[.)]?$/i)?.[1] ?? ''
const posMap = new Map([
  ['c', 'C'],
  ['center', 'C'],
  ['centre', 'C'],
  ['lw', 'LW'],
  ['leftwing', 'LW'],
  ['leftwinger', 'LW'],
  ['rw', 'RW'],
  ['rightwing', 'RW'],
  ['rightwinger', 'RW'],
  ['d', 'D'],
  ['defense', 'D'],
  ['defence', 'D'],
  ['defenseman', 'D'],
  ['defenceman', 'D'],
  ['def', 'D'],
  ['ld', 'D'],
  ['rd', 'D'],
  ['dman', 'D'],
  ['g', 'G'],
  ['goalie', 'G'],
  ['goaltender', 'G'],
  ['goalkeeper', 'G'],
  ['gk', 'G'],
  ['f', 'F'],
  ['fw', 'F'],
  ['fwd', 'F'],
  ['forward', 'F'],
  ['wing', 'F'],
  ['winger', 'F'],
  ['w', 'F'],
])
function position(s: string) {
  return posMap.get(nameKey(s.split(/[\/,]/)[0]))
}
function hand(s: string) {
  return /^(?:l|left|lh|lht)$/i.test(s) ? 'L' : /^(?:r|right|rh|rht)$/i.test(s) ? 'R' : 'Unknown'
}
const fields = {
  name: /^(?:fullname|name|player|playername|athlete|studentathlete|athletename|skater)$/,
  first: /^(?:first|firstname|givenname)$/,
  last: /^(?:last|lastname|surname|familyname)$/,
  number:
    /^(?:#|no|num|jersey|uniform|sweater|number|jerseynumber|jerseyno|jerseynum|uniformnumber|sweaternumber)$/,
  pos: /^(?:pos|position|positions|positionabbr|positionname|positionabbreviation)$/,
  hand: /^(?:shoots|shootscatches|shoothand|shootinghand|shot|hand|handedness|sh|catches|sht)$/,
  grade: /^(?:class|grade|yr|year|cl|schoolyear|gradyear)$/,
}
function columns(row: string[]) {
  const normalized = row.map((s) => (s.trim() === '#' ? '#' : nameKey(s)))
  const c = Object.fromEntries(
    Object.entries(fields).map(([key, re]) => [key, normalized.findIndex((x) => re.test(x))]),
  ) as Record<keyof typeof fields, number>
  if ((c.name >= 0 || (c.first >= 0 && c.last >= 0)) && (c.number >= 0 || c.pos >= 0 || c.grade >= 0))
    return c
}
function validName(s: string) {
  return (
    s.length <= 90 &&
    /^[\p{L}\p{M}.'’ʼ\- ]+$/u.test(s) &&
    s.split(' ').length >= 2 &&
    !/\b(?:roster|schedule|team|players?|news|coach|stats|statistics|standings|scoreboard|high school|varsity|hockey|record|results|copyright|terms|privacy|policy|basketball|position|season|sponsors?|staff|advertisement|copyright|register|player name|sign in|full name)\b/i.test(
      s,
    )
  )
}
function cleanName(s: string) {
  return plain(s.replace(/\s+\((?:c|a|captain|alternate)\)$/i, '').replace(/^([^,]+),\s*(.+)$/, '$2 $1'))
}
function structured(row: string[], c: NonNullable<ReturnType<typeof columns>>) {
  const name = cleanName(c.name >= 0 ? (row[c.name] ?? '') : (row[c.first] ?? '') + ' ' + (row[c.last] ?? ''))
  if (!validName(name)) return
  return {
    name,
    number: uniform(row[c.number] ?? ''),
    pos: position(row[c.pos] ?? '') ?? 'Unknown',
    hand: hand(row[c.hand] ?? ''),
  }
}
const grade = /^(?:fr|freshman|so|soph|sophomore|jr|junior|sr|senior|[89]th|1[012]th|20\d\d)\.?$/i
function loose(text: string) {
  const line = plain(
    text
      .replace(/\b(left|right)\s+wing(er)?\b/gi, '$1wing')
      .replace(/(?:\b(?:No\.?|Jersey)\s*|#\s*)(\d{1,2})\b/gi, '#$1')
      .replace(/[|;•·–—]/g, ' ')
      .replace(/\s+-\s+/g, ' ')
      .replace(/([^\s,]+),\s+([\p{L}.'’-]+)(?=\s|$)/u, (a, last, first) =>
        !uniform(last) && !position(first) && !grade.test(first) && hand(first) === 'Unknown'
          ? first + ' ' + last
          : a,
      )
      .replaceAll(',', ' '),
  )
  const parts = line.split(' ')
  if (parts.length < 2 || parts.length > 22) return
  const at = parts.findIndex((x) => x.startsWith('#') && uniform(x))
  const n = at >= 0 ? at : parts.findIndex((x) => uniform(x))
  let pos = 'Unknown',
    stick = 'Unknown'
  const names: string[] = []
  for (const [i, word] of parts.entries()) {
    if (
      i === n ||
      grade.test(word) ||
      /^(?:[a-z]\.)?[\d()/]+$|^[45-7]['′]|^(?:lbs?|shoots|pos|height|grade|class):?$/i.test(word)
    )
      continue
    if (position(word) && !/^[A-Z]\.$/.test(word)) {
      pos = position(word)!
      continue
    }
    if (hand(word) !== 'Unknown') {
      stick = hand(word)
      continue
    }
    if (/\d/.test(word)) continue
    if (names.length >= 2 && (pos !== 'Unknown' || (n >= 2 && i > n))) break
    names.push(word)
  }
  const name = cleanName(names.join(' '))
  if (
    !validName(name) ||
    (n === -1 && pos === 'Unknown') ||
    (n >= 0 && parts[n].includes('.') && pos === 'Unknown')
  )
    return
  return { name, number: n === -1 ? '' : uniform(parts[n]), pos, hand: stick }
}
function cells(text: string) {
  const sep = ['\t', '|', ';', ','].find((d) => text.includes(d))
  if (!sep) return text.split(/\s{2,}/).map(plain)
  return (Papa.parse<string[]>(text, { delimiter: sep }).data[0] ?? []).map(plain)
}
function readLines(text: string) {
  const lines = text
    .replace(/[\u200b\ufeff]/g, '')
    .replaceAll('\u00a0', ' ')
    .split(/\r\n?|\n/)
    .map((s) => s.replace(/^ +| +$/g, ''))
    .filter((s) => s.trim().length && s.length < 800)
  const found: Candidate[] = []
  let header: ReturnType<typeof columns>,
    width = 0
  for (let i = 0; i < lines.length; i++) {
    const row = cells(lines[i])
    const h = columns(row)
    if (h) {
      header = h
      width = row.length
      continue
    }
    if (header && row.length >= 2 && row.length >= width - 1) {
      const person = structured(row, header)
      if (person) {
        found.push(person)
        continue
      }
    }
    // Phone and card layouts can put the number, name and position on separate lines.
    let text = lines[i]
    if (uniform(text) && lines[i + 1] && !uniform(lines[i + 1])) {
      text += ' ' + lines[++i]
      if (
        lines[i + 1] &&
        validName(text.replace(/^#?\d+ /, '')) === false &&
        !position(lines[i + 1]) &&
        /^[\p{L}'’-]+$/u.test(lines[i + 1])
      )
        text += ' ' + lines[++i]
    } else if (validName(text) && lines[i + 1]?.startsWith('#') && uniform(lines[i + 1]))
      text += ' ' + lines[++i]
    for (
      let k = 0;
      k < 3 &&
      lines[i + 1] &&
      (position(lines[i + 1]) || grade.test(lines[i + 1]) || hand(lines[i + 1]) !== 'Unknown');
      k++
    )
      text += ' ' + lines[++i]
    const person = loose(text)
    if (person) found.push(person)
  }
  return found
}

// Parse as inert text on both the Worker and the device. No DOM insertion or subresource loading.
function htmlRows(html: string) {
  const rows: string[] = [],
    cards: string[] = [],
    embedded: Candidate[] = []
  let row: string[] | undefined,
    cell = '',
    inside = false,
    hidden = 0,
    json = '',
    collect = false
  const ignored = new Set([
    'script',
    'style',
    'svg',
    'head',
    'iframe',
    'noscript',
    'template',
    'nav',
    'footer',
  ])
  const breaks = new Set(['br', 'div', 'p', 'li', 'section', 'article', 'h2', 'h3', 'h4'])
  const parser = new Parser({
    onopentag(tag, attr) {
      if (
        tag === 'script' &&
        (attr.type === 'application/ld+json' ||
          attr.type === 'application/json' ||
          attr.id === '__NEXT_DATA__')
      ) {
        collect = true
        json = ''
      }
      if (ignored.has(tag)) hidden++
      if (hidden) return
      if (tag === 'tr') row = []
      else if (tag === 'th' || tag === 'td') {
        cell = ''
        inside = true
      } else if (!row && breaks.has(tag)) cards.push('\n')
    },
    ontext(text) {
      if (collect) json += text
      if (hidden) return
      if (inside) cell += text
      else if (!row) cards.push(text.replace(/\s+/g, ' '))
    },
    onclosetag(tag) {
      if (tag === 'script' && collect) {
        collect = false
        try {
          const stack = [JSON.parse(json)]
          while (stack.length) {
            const v = stack.pop()
            if (!v || typeof v !== 'object') continue
            if (!Array.isArray(v)) {
              const keys = Object.keys(v),
                c = columns(keys)
              if (c && c.number >= 0) {
                const p = structured(
                  keys.map((k) => (['string', 'number'].includes(typeof v[k]) ? String(v[k]) : '')),
                  c,
                )
                if (p && p.number) embedded.push(p)
              }
            }
            for (const obj of Object.values(v)) if (obj && typeof obj === 'object') stack.push(obj)
          }
        } catch {
          /* Some pages include malformed metadata alongside a usable table. */
        }
        json = ''
      }
      if (ignored.has(tag)) hidden--
      if (hidden) return
      if (tag === 'td' || tag === 'th') {
        row?.push(plain(cell))
        inside = false
      }
      if (tag === 'tr' && row) {
        rows.push(row.join('\t'))
        row = undefined
      }
      if (!row && breaks.has(tag)) cards.push('\n')
      else if (!row && (tag === 'span' || tag === 'a')) cards.push(' ')
    },
  })
  parser.end(html)
  const table = readLines(rows.join('\n'))
  if (table.length) return table
  return embedded.length ? embedded.reverse() : readLines(cards.join(''))
}
export function parseRoster(text: string) {
  if (text.length > 2000000) throw Error('Select a roster under 2 MB.')
  const rows = /<(?:table|html|tr|div|ul|script|body|article|li)\b/i.test(text)
    ? htmlRows(text)
    : readLines(text)
  const unique = new Map<string, Candidate>()
  for (const row of rows) {
    const key = nameKey(row.name) + '/' + row.number
    if (!unique.has(key)) unique.set(key, row)
  }
  if (unique.size > 200) throw Error('Select one team at a time, up to 200 players.')
  return [...unique.values()]
}
