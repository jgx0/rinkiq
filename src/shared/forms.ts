import { z } from 'zod'
import { id, label } from './types'
export const player = z.object({
  id: id.optional(),
  name: label,
  number: z.int().min(0).max(99),
  hand: z.enum(['L', 'R', 'Unknown']),
  pos: z.enum(['C', 'LW', 'RW', 'D', 'G', 'F', 'Unknown']),
  season: id,
})
export const fixture = z.object({
  id: id.optional(),
  season: id,
  rival: label,
  date: z.iso.date(),
  home: z.boolean(),
  kind: z.enum(['Preseason', 'Regular season', 'Playoff', 'Exhibition']),
  minutes: z.int().min(1).max(60),
  periods: z.int().min(1).max(10),
  ot: z.int().min(0).max(60),
  notes: z.string().max(1500).default(''),
  official: z
    .string()
    .regex(/^\d{1,2}-\d{1,2}$/)
    .nullable()
    .default(null),
})
