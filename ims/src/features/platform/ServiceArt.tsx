import type { ReactElement } from 'react'
import type { services } from './Records'

type Service = (typeof services)[number][0]
const accent = 'var(--pm-level)'

const symbols = {
  messages: (
    <>
      <path d="M7 5h13a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-9l-6 5v-5a2 2 0 0 1-2-2V9a4 4 0 0 1 4-4Z" />
      <path stroke={accent} d="M9 12h.1m4 0h.1m4 0h.1M27 12q2 0 2 3v7q0 2-2 2v4l-5-4h-8" />
    </>
  ),
  reports: (
    <>
      <path d="M17 28H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11l6 6v4M18 4v6h6M10 13h5M10 18h5M10 23h3" />
      <path stroke={accent} d="M23 28V17m-5 5 5-5 5 5" />
    </>
  ),
  devices: (
    <>
      <rect x="3" y="5" width="24" height="8" rx="2" />
      <path d="M8 9h5m9 0h.1M13 17H5q-2 0-2 2v4q0 2 2 2h4m-1-4h3" />
      <path stroke={accent} d="M24 16a5 5 0 0 0-6 6l-5 5 2 2 5-5a5 5 0 0 0 7-5l-3 3-3-3Z" />
    </>
  ),
  interfaces: (
    <>
      <path d="m10 8-8 8 8 8m12-16 8 8-8 8" />
      <path stroke={accent} d="M19 5 13 27" />
    </>
  ),
  models: (
    <>
      <path d="m3 16 13 7 13-7M3 22l13 7 13-7" />
      <path stroke={accent} fill={accent} fillOpacity=".12" d="m3 10 13-7 13 7-13 7Z" />
    </>
  ),
  rules: (
    <>
      <path d="M16 3Q11 6 5 7v8q0 9 11 14 11-5 11-14V7q-6-1-11-4Z" />
      <path stroke={accent} d="m11 16 3.5 3.5 7-8" />
    </>
  ),
  users: (
    <>
      <circle cx="13" cy="10" r="6" />
      <path d="M3 27a10 10 0 0 1 13-9.5" />
      <g stroke={accent}>
        <rect x="18" y="20" width="11" height="9" rx="2" />
        <path d="M20.5 20v-3a3 3 0 0 1 6 0v3m-3 4v1" />
      </g>
    </>
  ),
  logs: (
    <>
      <path d="M9 6H7q-2 0-2 2v18q0 2 2 2h8M19 6h2q2 0 2 2v5M10 13h7m-7 5h3m-3 5h2" />
      <rect x="9" y="3" width="10" height="5" rx="1.5" />
      <circle stroke={accent} cx="22" cy="21" r="5.5" />
      <path stroke={accent} d="m26 25 4 4" />
    </>
  ),
} satisfies Record<Service, ReactElement>

export function ServiceArt({ kind }: { kind: Service }) {
  return (
    <svg
      className="pm-service-art"
      viewBox="0 0 32 32"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {symbols[kind]}
    </svg>
  )
}
