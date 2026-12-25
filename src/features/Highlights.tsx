import { useApp } from '../frontend/context'
import { can, mmss, payload, type Entry, type Game } from '../shared/types'
import { insights, reviewReasons } from '../analytics/insights'
import { Editor } from './Tracker'
export function Highlights({ data, games, season }: { data: Entry[]; games: Game[]; season: boolean }) {
  const { t, g, roster, modal, room, player, go, choose } = useApp()
  const scope = games.map((x) => (x.id === g.id ? { ...x, status: room.clock.status } : x))
  const items = insights(data, scope, roster, season)
  const pending = data.filter((e) => reviewReasons(e).length)
  const conflicts = scope.filter((x) => {
    if (x.status !== 'Final' || !x.official) return false
    const events = data.filter((e) => e.game === x.id)
    const goals = events.filter((e) => e.type === 'Goal')
    const us = goals.filter((e) => e.side === 'us').length
    const [gf, ga] = x.official.split('-').map(Number)
    return events.length && (gf !== us || ga !== goals.length - us)
  })
  if (!items.length && !pending.length && !conflicts.length) return null
  return (
    <section className="panel highlights">
      <header>
        <h2>{season ? 'Season trends' : 'Game highlights'}</h2>
        <small>Based on recorded plays</small>
      </header>
      {!!items.length && (
        <div className="findings">
          {items.map((item) => (
            <div key={item.label}>
              <small>{item.label}</small>
              <strong>{item.value}</strong>
              <p>{item.detail}</p>
            </div>
          ))}
        </div>
      )}
      {conflicts.map((x) => (
        <p key={x.id} className="score-check">
          {x.date} vs {x.rival} · Tracked goals differ from the official {x.official} score.
        </p>
      ))}
      {!!pending.length && (
        <details>
          <summary>
            Review {pending.length} {pending.length === 1 ? 'play' : 'plays'} missing a player or location
          </summary>
          <div className="fixes">
            {pending.toReversed().map((e) => {
              const match = games.find((x) => x.id === e.game)
              if (!match) return null
              const local = match.id === g.id
              return (
                <button
                  key={e.game + e.id}
                  disabled={local && !can(t.role, 'track')}
                  onClick={() => {
                    if (!local) {
                      choose(match.id)
                      go('Dashboard')
                      return
                    }
                    modal('Edit event', <Editor value={payload(e)} base={e.rev} />)
                  }}
                >
                  <span>
                    <b>
                      {e.type} · P{e.period} {mmss(e.clock)}
                    </b>
                    <small>
                      {season ? match.date + ' · ' : ''}
                      {e.side === 'us' ? (player(e.player)?.name ?? t.name) : match.rival}
                    </small>
                  </span>
                  <span>
                    {reviewReasons(e).join(' + ')}
                    {local ? '' : ' · Open game'}
                  </span>
                </button>
              )
            })}
          </div>
        </details>
      )}
    </section>
  )
}
