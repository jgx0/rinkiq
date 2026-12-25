import { useEffect, useRef, useState } from 'react'
import { useApp } from '../frontend/context'
import { type Play, uid } from '../shared/types'
import { creditCurrent, creditRole, creditWindow, withCredit, type CreditTarget } from '../shared/capture'

export function useQuickCredit(enabled: boolean, onError: () => void) {
  const { room, roster } = useApp()
  // Synchronous ref also covers a keyboard sequence that outruns React and IndexedDB.
  const active = useRef<CreditTarget | null>(null)
  const [target, display] = useState<CreditTarget | null>(null)
  const timer = useRef<number | undefined>(undefined)
  function clear() {
    window.clearTimeout(timer.current)
    active.current = null
    display(null)
  }
  function watch(play: Play, rev: number, op: string) {
    clear()
    if (!enabled || !roster.length || !creditRole(play)) return
    const next = { play, rev, op, until: performance.now() + creditWindow }
    active.current = next
    display(next)
    timer.current = window.setTimeout(clear, creditWindow)
  }
  function valid(item: CreditTarget) {
    return (
      enabled &&
      !room.problem &&
      creditCurrent(
        item,
        room.clock.period,
        performance.now(),
        room.events.find((e) => e.id === item.play.id),
      )
    )
  }
  function apply(id: string) {
    const item = active.current
    if (!item) return false
    if (!valid(item)) {
      clear()
      return false
    }
    const updated = withCredit(item.play, id)
    if (updated === item.play) return true
    const op = uid()
    watch(updated, item.rev + 1, op)
    // Only update the credit. Never retrigger clock changes or create a second play.
    void room.commit(updated, item.rev, undefined, op).catch(() => {
      if (active.current?.play.id === item.play.id) clear()
      onError()
    })
    return true
  }
  useEffect(() => {
    if (target && active.current === target && !valid(target)) clear()
  }, [target, room.events, room.clock.period, room.problem, enabled])
  useEffect(() => {
    document.addEventListener('visibilitychange', clear)
    return () => {
      document.removeEventListener('visibilitychange', clear)
      window.clearTimeout(timer.current)
    }
  }, [])
  return { target, active, clear, watch, apply }
}
