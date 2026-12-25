import { useId, type ReactNode, useState } from 'react'
import type { Point, Play } from '../shared/types'
import { normalize } from '../models/xg'
export const cursor = (e: { currentTarget: SVGSVGElement; clientX: number; clientY: number }): Point => {
  const r = e.currentTarget.getBoundingClientRect(),
    clamp = (x: number) => Math.max(0, Math.min(1, x))
  return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]
}
export function Rink({
  events = [],
  onTap,
  marker,
  children,
  flip = false,
  heat = false,
  dimensions = [200, 85],
  overlay,
}: {
  events?: Play[]
  onTap?: (xy: Point) => void
  marker?: Point | null
  children?: ReactNode
  flip?: boolean
  heat?: boolean
  dimensions?: Point
  overlay?: React.SVGProps<SVGSVGElement>
}) {
  const key = useId().replace(/:/g, ''),
    [keyPoint, setKeyPoint] = useState<Point>([0.5, 0.5])
  const red = '#e4939d',
    blue = '#83b7ed',
    W = 1000,
    H = 425
  return (
    <svg
      className={'rink ' + (onTap ? 'clickable' : '')}
      viewBox="0 0 1000 425"
      preserveAspectRatio="none"
      style={{ aspectRatio: dimensions[0] + '/' + dimensions[1] }}
      aria-label="Hockey rink. Arrow keys move, Enter places a marker."
      role={onTap ? 'application' : 'img'}
      tabIndex={onTap ? 0 : undefined}
      onClick={(e) => onTap?.(cursor(e))}
      onKeyDown={(e) => {
        if (!onTap) return
        const [x, y] = keyPoint
        if (e.key === 'Enter') onTap(keyPoint)
        if (e.key.startsWith('Arrow')) {
          e.preventDefault()
          let a: Point = [
            Math.max(
              0,
              Math.min(1, x + ((e.key === 'ArrowRight' ? 1 : 0) - (e.key === 'ArrowLeft' ? 1 : 0)) * 0.025),
            ),
            Math.max(
              0,
              Math.min(1, y + ((e.key === 'ArrowDown' ? 1 : 0) - (e.key === 'ArrowUp' ? 1 : 0)) * 0.05),
            ),
          ]
          setKeyPoint(a)
          onTap(a)
        }
      }}
      {...overlay}
    >
      <defs>
        <clipPath id={key}>
          <rect x="3" y="3" width="994" height="419" rx="135" />
        </clipPath>
        <radialGradient id={key + 'h'}>
          <stop stopColor="#f44" stopOpacity=".8" />
          <stop offset=".4" stopColor="#ffa11a" stopOpacity=".5" />
          <stop offset="1" stopColor="#ffcc26" stopOpacity="0" />
        </radialGradient>
        <marker id={key + 'a'} markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
          <path d="M0 0L5 3 0 6" fill="#2447a3" />
        </marker>
      </defs>
      <g clipPath={'url(#' + key + ')'} fill="none">
        <rect width="1000" height="425" fill="#f8fbff" />
        <path d="M375 0V425H625V0Z" fill="#eff6ff" />
        <path d="M500 0V425" stroke={red} strokeWidth={7} />
        <path d="M500 0V425" stroke="white" strokeDasharray="4 8" strokeWidth="2" />
        <circle cx={500} cy={212.5} r="75" stroke={blue} strokeWidth="3" />
        <circle cx={500} cy={212.5} r="6" fill={blue} />
        {[0, 1].map((i) => (
          <g key={i} transform={i ? 'translate(1000 0) scale(-1 1)' : ''}>
            <path d="M375 0V425" stroke={blue} strokeWidth="8" />
            <path d="M55 0V425" stroke={red} strokeWidth="3" />
            <path d="M55 188H74Q99 212.5 74 237H55Z" stroke={red} fill="#c1e4fc" strokeWidth="2.5" />
            <path
              d="M55 195H43Q34 195 34 204V221Q34 230 43 230H55Z"
              stroke="#c86471"
              strokeWidth="3"
              fill="#e5ebf2"
            />
            <path d="M55 157L0 130M55 268L0 295" stroke={red} strokeWidth="2" />
            {[102.5, 322.5].map((y) => (
              <g transform={'translate(155 ' + y + ')'} key={y} stroke={red} strokeWidth="2.5">
                <circle r="75" />
                <circle r="6" fill={red} />
                <circle cx="245" r="5" fill={red} />
                <path d="M-21 -7H-8V-18M21 -7H8V-18M-21 7H-8V18M21 7H8V18M-12 -74V-84M12 -74V-84M-12 74V84M12 74V84" />
              </g>
            ))}
          </g>
        ))}
        <path d="M451 425a49 49 0 0 1 98 0" stroke={red} strokeWidth={2.5} />
        {events.map((e, i) => {
          if (!e.xy) return null
          const left = (e.side === 'them') !== flip,
            [x, y] = normalize(e.xy, left),
            end = e.to && normalize(e.to, left)
          const goal = e.type === 'Goal',
            color = e.side === 'us' ? 'var(--accent)' : '#ee682c'
          return (
            <g key={i} transform={'translate(' + x * W + ' ' + y * H + ')'}>
              <title>
                {e.type} · P{e.period} · {e.side}
              </title>
              {end && (
                <path
                  d={'M0 0L' + (end[0] - x) * W + ' ' + (end[1] - y) * H}
                  stroke="#2447a3"
                  strokeWidth="3"
                  markerEnd={'url(#' + key + 'a)'}
                />
              )}
              <circle
                r={heat ? 75 : goal ? 14 : 8.6}
                fill={heat ? 'url(#' + key + 'h)' : color}
                stroke={heat ? 'none' : '#fff'}
                strokeWidth={2.7}
                opacity={goal ? 1 : 0.89}
              />
              {goal && !heat && (
                <path d="M0 -10L2.5 -3 10 -3 4 2 6 9 0 5 -6 9 -4 2 -10 -3 -2.5 -3Z" fill="white" />
              )}
            </g>
          )
        })}
        {marker && (
          <g
            transform={'translate(' + marker[0] * W + ' ' + marker[1] * H + ')'}
            stroke="#102039"
            strokeWidth="3"
          >
            <circle r={14} />
            <path d="M-22 0H22M0 -22V22" />
          </g>
        )}
        {children}
      </g>
      <rect
        x="3"
        y="3"
        width="994"
        height="419"
        rx="135"
        stroke="#a9bccf"
        fill="none"
        strokeWidth="4"
        pointerEvents="none"
      />
    </svg>
  )
}
