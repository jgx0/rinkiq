import Papa from 'papaparse'
import { event, type Entry, type Play } from './types'
import { xg, model } from '../models/xg'
export const csv = (rows: object[]) => Papa.unparse(rows, { escapeFormulae: true })
export function exportEvents(events: Entry[], team: string) {
  return events.map((e) => ({
    ...e,
    team,
    goalie: e.goalie ?? '',
    ice: JSON.stringify(e.ice),
    helpers: JSON.stringify(e.helpers),
    xy: JSON.stringify(e.xy),
    to: JSON.stringify(e.to ?? null),
    xg: xg(e),
    model,
  }))
}
export function parseCSV(text: string) {
  const result = Papa.parse<Record<string, string>>(text, {
    delimiter: ['\t', ';', '|'].find((d) => text.split(/\r?\n/, 1)[0].includes(d)) ?? ',',
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  })
  if (result.errors.length) throw Error(result.errors[0].message)
  if (result.data.length < 1 || result.data.length > 1000) throw Error('Choose 1–1,000 rows per file.')
  return result.data
}
export function parsePlay(r: Record<string, string>): Play {
  const v: Record<string, unknown> = { ...r }
  for (const k of ['op', 'created', 'user', 'team', 'game', 'seq', 'rev', 'xg', 'model']) delete v[k]
  for (const k of Object.keys(v)) if (v[k] === '') delete v[k]
  for (const k of [
    'ice',
    'helpers',
    'xy',
    'to',
    'removed',
    'rush',
    'movement',
    'rebound',
    'clock',
    'period',
    'seconds',
    'minutes',
  ])
    if (v[k] !== undefined) v[k] = JSON.parse(String(v[k]))
  return event.parse({ player: null, xy: null, ...v })
}
export function download(name: string, body: string, mime = 'text/plain') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: mime }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
