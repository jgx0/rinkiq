import { useId, type ReactNode, useState } from 'react'
import type { Point, Play } from '../shared/types'
import { normalize } from '../models/xg'
export function Crest({
  away = false,
  size = 60,
  color = 'var(--accent)',
}: {
  away?: boolean
  size?: number
  color?: string
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {away ? (
        <g transform="translate(1 7)">
          <path
            d="M3 5L65 14 96 43 81 61 77 50 65 50 74 60 27 88 34 67 9 73 25 52 3 53 21 38 5 30 19 26Z"
            fill="#101929"
            stroke="white"
            strokeWidth="4"
          />
          <path d="M6 6L64 15 88 37 59 30 53 38 27 20 45 23Z" fill="#ff7338" />
          <path
            d="M25 31L51 45 61 36 88 41 80 48 66 44 53 47 63 56 35 74 46 53 20 64 37 46 19 48 31 40Z"
            fill="white"
          />
          <path d="M62 24L73 28 66 30Z" fill="white" />
        </g>
      ) : (
        <g>
          <path
            d="M50 4L89 16 86 58Q83 78 50 95Q17 78 14 58L11 16Z"
            fill="#101d35"
            stroke="#fff"
            strokeWidth="4"
          />
          <path d="M50 10L83 20 80 56Q78 73 50 88Q22 73 20 56L17 20Z" fill={color} />
          <path d="M19 63L13 48 34 24 43 35 55 16 90 62Z" fill="#0a1830" />
          <path
            d="M8 62L34 30 43 42 55 22 92 64 72 53 56 36 60 52 52 47 37 66 40 53 34 41 24 56Z"
            fill="#fff"
          />
          <path d="M24 61L38 51 30 65 48 58 55 52 78 64 56 62 45 69 62 67 50 79Z" fill="#64dbff" />
        </g>
      )}
    </svg>
  )
}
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
        <g transform="translate(449 161)" opacity=".15">
          <Crest size={102} />
        </g>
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
