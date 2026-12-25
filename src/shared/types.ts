import { z } from 'zod'
export const roles = ['owner', 'administrator', 'coach', 'statistician', 'viewer'] as const
export type Role = (typeof roles)[number]
export const can = (r: Role, action: 'manage' | 'coach' | 'track' | 'invite') =>
  roles.indexOf(r) >= 0 && roles.indexOf(r) < { manage: 2, coach: 3, track: 4, invite: 1 }[action]
export const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
export const label = z.string().trim().min(1).max(90)
export const color = z.string().regex(/^#[0-9a-f]{6}$/i)
export const types = [
  'Shot',
  'Goal',
  'Save',
  'Faceoff',
  'Penalty',
  'Miss',
  'Block',
  'Takeaway',
  'Giveaway',
  'Entry',
  'Exit',
  'Chance',
  'Rebound',
  'Pass',
  'Shift on',
  'Shift off',
  'Observation',
  'Possession',
] as const
export const strengths = [
  '5v5',
  '5v4',
  '4v5',
  '5v3',
  '3v5',
  '4v4',
  '3v3',
  '4v3',
  '3v4',
  '6v5',
  '5v6',
] as const
export const point = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])
export const event = z
  .strictObject({
    id,
    type: z.enum(types),
    side: z.enum(['us', 'them']),
    period: z.int().min(1).max(12),
    clock: z.int().min(0).max(3600),
    player: id.nullable(),
    goalie: id.optional(),
    helpers: z.array(id).max(2).default([]),
    ice: z.array(id).max(7).default([]),
    strength: z.enum(strengths),
    xy: point.nullable(),
    to: point.nullable().optional(),
    shot: z.enum(['Wrist', 'Slap', 'Snap', 'Tip', 'Backhand', 'Wrap']).optional(),
    rush: z.boolean().optional(),
    rebound: z.boolean().optional(),
    movement: z.boolean().optional(),
    result: z.enum(['Controlled', 'Dump', 'Failed', 'Won', 'Lost', 'Complete', 'Incomplete']).optional(),
    minutes: z.int().positive().max(60).optional(),
    text: z.string().max(500).optional(),
    seconds: z.number().min(0).max(86400).nullable().optional(),
    removed: z.boolean().default(false),
  })
  .refine(
    (e) =>
      new Set(e.ice).size === e.ice.length &&
      new Set(e.helpers).size === e.helpers.length &&
      !e.helpers.some((h) => h === e.player) &&
      (!e.type.startsWith('Shift') || !!e.player) &&
      (!e.player || e.side === 'us') &&
      (!e.goalie || (e.type === 'Save' && e.side === 'them')) &&
      (e.type !== 'Faceoff' || ['Won', 'Lost'].includes(e.result ?? '')) &&
      (e.type !== 'Penalty' || e.minutes !== undefined),
  )
export const operation = z.strictObject({ op: id, base: z.int().nonnegative(), data: event })
export type Play = z.infer<typeof event>
export type Action = z.infer<typeof operation>
export type Entry = Play & {
  seq: number
  rev: number
  user: string
  created: number
  game: string
  op: string
}
export type Point = z.infer<typeof point>
export const clockEdit = z.strictObject({
  rev: z.int().nonnegative(),
  period: z.int().min(1).max(12),
  remaining: z.int().min(0).max(3600),
  running: z.boolean(),
  status: z.enum(['Live', 'Final', 'Scheduled']),
})
export type Clock = {
  rev: number
  period: number
  remaining: number
  running: number
  anchor: number | null
  status: string
}
export type Team = {
  id: string
  name: string
  color: string
  role: Role
  synthetic: number
  logo: string | null
}
export type Player = { id: string; number: number; name: string; pos: string; hand: string; season: string }
export type Game = Clock & {
  id: string
  team: string
  season: string
  rival: string
  opponent: string
  date: string
  kind: string
  home: number
  minutes: number
  periods: number
  ot: number
  notes: string
  official: string | null
  gf: number | null
  ga: number | null
}
export type Season = { id: string; name: string }
export type Line = { id: string; name: string; season: string; kind: string; players: string[] }
export type Note = { id: string; game: string; kind: string; body: string; player?: string; done?: number }
export type Video = { id: string; game: string; source: string; url: string; offset: number; status: string }
export type Workspace = {
  seasons: Season[]
  players: Player[]
  games: Game[]
  lines: Line[]
  notes: Note[]
  bookmarks: { id: string; game: string; seconds: number; body: string }[]
  diagrams: { id: string; name: string; game: string; data: string }[]
  videos: Video[]
  datasets: { game: string; id: string; name: string; spec: string; through: number }[]
  staff: { username: string; role: Role; pending: number }[]
}
export type Me = {
  user: string
  username: string
  expires: number
  teams: Team[]
  files: boolean
  stream: boolean
  stage: string
}
export const uid = () => crypto.randomUUID()
export const remaining = (c: Clock, now = Date.now()) =>
  Math.max(0, c.remaining - (c.running && c.anchor ? Math.max(0, Math.floor((now - c.anchor) / 1000)) : 0))
export const mmss = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((n) => String(n).padStart(2, '0')).join(':')
export const length = (g: Game, p: number) => 60 * (p > g.periods ? g.ot : g.minutes)
export const elapsed = (g: Game, p: number, t: number) =>
  Math.min(p, g.periods) * g.minutes * 60 + Math.max(0, p - g.periods) * g.ot * 60 - t
export const time = (g: Game, e: Play) => elapsed(g, e.period, e.clock)
export const decode = (r: {
  data: string
  seq: number
  rev: number
  user: string
  created: number
  game: string
  op: string
}): Entry => {
  const { data, seq, rev, user, created, game, op } = r
  return { ...JSON.parse(data), seq, rev, user, created, game, op }
}
export const payload = (e: Entry): Play => {
  const { seq, rev, user, created, game, op, ...data } = e
  return data
}
