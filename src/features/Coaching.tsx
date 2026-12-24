import { useRef, useState } from 'react'
import { Undo2, Download, Save } from 'lucide-react'
import { Rink, cursor } from '../components/Rink'
import { type Point, can } from '../shared/types'
import { useApp } from '../frontend/context'
import { download } from '../shared/data'
import { z } from 'zod'
const tools = ['Move', 'Team', 'Opponent', 'Puck', 'Arrow', 'Pass', 'Draw', 'Erase'] as const
const item = z.object({
  type: z.enum(tools),
  points: z.array(z.tuple([z.number(), z.number()])).min(1),
  label: z.string(),
})
type Item = z.infer<typeof item>
export default function Coaching() {
  const { t, g, save, w, roster, player, notify } = useApp()
  const [tool, pick] = useState<Item['type']>('Move'),
    [label, number] = useState('1'),
    [kind, change] = useState('Observation'),
    [items, set] = useState<Item[]>([]),
    [stack, history] = useState<Item[][]>([])
  const dragging = useRef(-1),
    board = useRef<HTMLDivElement>(null)
  const edit = can(t.role, 'coach')
  function snapshot() {
    history((s) => [...s.slice(-29), items])
  }
  function exportBoard() {
    const svg = board.current!.querySelector('svg')!.cloneNode(true) as SVGSVGElement
    svg.setAttribute('width', '1600')
    svg.setAttribute('height', '680')
    svg.style.setProperty('--accent', t.color)
    download('rinkiq-tactic.svg', new XMLSerializer().serializeToString(svg), 'image/svg+xml')
  }
  return (
    <div className="stack">
      <section className="panel stack board" ref={board}>
        <header>
          <h2>Tactical board</h2>
          <select
            aria-label="Saved diagrams"
            value=""
            onChange={(e) => {
              const d = w.diagrams.find((x) => x.id === e.target.value)
              if (d) {
                const data = z.array(item).safeParse(JSON.parse(d.data))
                if (!data.success) return notify('Invalid diagram')
                snapshot()
                set(data.data)
              }
            }}
          >
            <option value="">Load diagram</option>
            {w.diagrams
              .filter((x) => x.game === g.id)
              .map((d) => (
                <option value={d.id} key={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
          <button onClick={exportBoard}>
            <Download />
            SVG
          </button>
          {edit && (
            <button
              className="primary"
              onClick={() => {
                const name = prompt('Name your diagram')
                if (name) void save('diagram', { game: g.id, name, data: JSON.stringify(items) })
              }}
            >
              <Save />
              Save
            </button>
          )}
        </header>
        <div className="row">
          {tools.map((k) => (
            <button key={k} className={tool === k ? 'chosen' : ''} onClick={() => pick(k)}>
              {k}
            </button>
          ))}
          <input
            type="number"
            min={0}
            max={99}
            aria-label="Marker number"
            value={label}
            onChange={(e) => number(e.target.value)}
          />
          <button
            disabled={!stack.length}
            title="Undo"
            onClick={() => {
              set(stack.at(-1)!)
              history(stack.slice(0, -1))
            }}
          >
            <Undo2 />
          </button>
          <button
            onClick={() => {
              snapshot()
              set([])
            }}
          >
            Clear
          </button>
        </div>
        <Rink
          overlay={{
            onPointerDown: (e) => {
              const p = cursor(e),
                index = items.findLastIndex((d) =>
                  d.points.some(([x, y]) => Math.hypot((x - p[0]) * 1000, (y - p[1]) * 425) < 29),
                )
              e.currentTarget.setPointerCapture(e.pointerId)
              snapshot()
              if (tool === 'Erase') {
                set(items.filter((_, i) => i !== index))
                return
              }
              if (tool === 'Move') {
                dragging.current = index
                return
              }
              dragging.current = items.length
              set([...items, { type: tool, points: [p], label }])
              if (['Team', 'Opponent'].includes(tool)) number(String((+label + 1) % 100))
            },
            onPointerUp: () => (dragging.current = -1),
            onPointerCancel: () => (dragging.current = -1),
            onPointerMove: (e) => {
              const i = dragging.current
              if (i < 0) return
              const p = cursor(e)
              set((prev) =>
                prev.map((d, j) => {
                  if (i !== j) return d
                  const first = d.points[0]
                  const points: Point[] =
                    tool === 'Move'
                      ? d.points.map(([x, y]) => [x + p[0] - first[0], y + p[1] - first[1]])
                      : tool === 'Draw'
                        ? [...d.points, p]
                        : ['Pass', 'Arrow'].includes(tool)
                          ? [first, p]
                          : [p]
                  return { ...d, points }
                }),
              )
            },
          }}
        >
          <defs>
            <marker id="head" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0 0L6 3 0 6Z" fill="#172134" />
            </marker>
          </defs>
          {items.map((d, i) => {
            const [x, y] = d.points[0]
            return ['Arrow', 'Pass', 'Draw'].includes(d.type) ? (
              <polyline
                key={i}
                points={d.points.map((p) => p[0] * 1000 + ',' + p[1] * 425).join(' ')}
                stroke="#172134"
                strokeWidth={5}
                strokeDasharray={d.type === 'Pass' ? '12 8' : undefined}
                fill="none"
                markerEnd={d.type === 'Draw' ? undefined : 'url(#head)'}
              />
            ) : (
              <g key={i} transform={'translate(' + x * 1000 + ' ' + y * 425 + ')'}>
                <circle
                  fill={d.type === 'Puck' ? '#111' : d.type === 'Team' ? t.color : '#eb602a'}
                  stroke="white"
                  strokeWidth="3"
                  r={d.type === 'Puck' ? 10 : 22}
                />
                {d.type !== 'Puck' && (
                  <text fill="white" textAnchor="middle" y={7} style={{ font: 'bold 20px sans-serif' }}>
                    {d.label}
                  </text>
                )}
              </g>
            )
          })}
        </Rink>
        <small>
          Choose a marker and tap the rink. Drag to draw a path or use Move to reposition a marker.
        </small>
      </section>
      <div className="grid">
        <section className="panel stack">
          <h2>Game notebook</h2>
          <p>
            {g.date} · {g.rival}
          </p>
          {edit && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget,
                  b = Object.fromEntries(new FormData(form))
                void save('note', { ...b, game: g.id, kind }).then((id) => {
                  if (id) (form.elements.namedItem('body') as HTMLTextAreaElement).value = ''
                })
              }}
            >
              <select aria-label="Note type" value={kind} onChange={(e) => change(e.target.value)}>
                {['Observation', 'Evaluation', 'Scouting', 'Tactics', 'Checklist'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              {kind === 'Evaluation' && (
                <select required name="player" aria-label="Player">
                  {roster.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
              <textarea name="body" placeholder="Add a note or preparation task…" required maxLength={2000} />
              <button className="primary">Save note</button>
            </form>
          )}
        </section>
        <section className="panel notes">
          <header>
            <h2>Observations and tasks</h2>
          </header>
          {w.notes
            .filter((n) => n.game === g.id)
            .map((n) => (
              <div key={n.id}>
                <h4>
                  {n.kind} {player(n.player || null)?.name}
                </h4>
                <p>
                  {n.kind === 'Checklist' && (
                    <input
                      type="checkbox"
                      aria-label={n.body}
                      checked={!!n.done}
                      disabled={!edit}
                      onChange={() => save('toggle', { id: n.id })}
                    />
                  )}
                  {n.body}
                </p>
              </div>
            ))}
          {!w.notes.some((n) => n.game === g.id) && <p className="sub">No notes saved for this game.</p>}
        </section>
      </div>
    </div>
  )
}
