import { createContext, useContext, type ReactNode } from 'react'
import type { Game, Team, Workspace, Me, Player, Line, Entry } from '../shared/types'
import type { useRoom } from '../offline/store'
export type AppState = {
  me: Me
  w: Workspace
  t: Team
  g: Game
  season: string
  roster: Player[]
  lines: Line[]
  room: ReturnType<typeof useRoom>
  plays: Entry[]
  events: Entry[]
  games: Game[]
  page: string
  go: (name: string) => void
  choose: (id: string) => void
  changeSeason: (id: string) => void
  save: (action: string, value: any) => Promise<string>
  refresh: () => Promise<void>
  notify: (text: string) => void
  modal: (title: string, node: ReactNode) => void
  close: () => void
  player: (id: string | null) => Player | undefined
  update: () => Promise<void>
  newTeam: () => void
  lane: string
  setLane: (s: string) => void
  theme: string
  toggle: () => void
}
export const Context = createContext<AppState>(null!)
export const useApp = () => useContext(Context)
