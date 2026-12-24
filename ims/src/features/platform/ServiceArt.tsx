import { useId } from 'react'
import type { services } from './Records'

type Service = (typeof services)[number][0]
const palette = {
  messages: ['#5ceaff', '#1062f5'],
  reports: ['#57ffdf', '#029491'],
  devices: ['#cab4ff', '#6434e8'],
  interfaces: ['#ffd47b', '#ff7311'],
  models: ['#4febff', '#077ddd'],
  rules: ['#8cbbff', '#474bee'],
  users: ['#63ffbe', '#00a692'],
  logs: ['#ffadc0', '#d94082'],
}

export function ServiceArt({ kind }: { kind: Service }) {
  const id = useId().replaceAll(':', '')
  const [ice, base] = palette[kind]
  const enamel = 'url(#' + id + 'coat)'
  const light = 'url(#' + id + 'ice)'
  const alloy = 'url(#' + id + 'alloy)'
  const highlight = <path d="M20 16h21m-21 6h13" stroke="white" strokeWidth="3" strokeLinecap="round" />
  function art() {
    switch (kind) {
      case 'messages':
        return (
          <>
            <path d="M28 20h20q10 0 10 10v11q0 8-7 8v7l-11-7H28Z" fill={light} />
            <path
              d="M16 9h22q10 0 10 10v13q0 9-10 9H25L13 51V41Q5 40 5 31V20Q5 9 16 9Z"
              fill={enamel}
              stroke={ice}
            />
            <path d="M10 24v-6q0-5 6-5h16" stroke="white" opacity=".7" strokeWidth="2" />
            {[17, 27, 37].map((x) => (
              <circle key={x} cx={x} cy="25" r="3.2" fill="white" />
            ))}
          </>
        )
      case 'reports':
        return (
          <>
            <rect x="11" y="6" width="36" height="47" rx="5" fill={light} transform="rotate(-11 29 29)" />
            <rect x="14" y="10" width="36" height="47" rx="5" fill={enamel} stroke={ice} />
            {highlight}
            <path d="M22 46v-9m8 9V31" stroke="#ecffff" strokeWidth="4" />
            <circle cx="46" cy="43" r="14" fill={light} stroke="#fff" />
            <path d="M46 51V35m-6 6 6-6 6 6" stroke={base} strokeWidth="4" />
          </>
        )
      case 'devices':
        return (
          <>
            {[6, 22, 38].map((y) => (
              <g key={y} transform={'translate(6 ' + y + ')'}>
                <rect x="0" width="45" height="17" rx="4" fill={enamel} stroke={ice} />
                <path d="M6 8h11" stroke="white" strokeWidth="2.5" />
                <circle cx="37" cy="8" r="2.4" fill={ice} />
              </g>
            ))}
            <path
              d="M29 51l12-12a11 11 0 0 1 13-14l-7 8 5 5 8-7a11 11 0 0 1-13 14L35 57a4.3 4.3 0 1 1-6-6Z"
              fill={alloy}
              stroke="#fff"
            />
          </>
        )
      case 'interfaces':
        return (
          <>
            <path
              d="M10 20v22q0 10 10 10h5m28-8V22q0-10-10-10h-6"
              stroke={ice}
              strokeWidth="3"
              strokeDasharray="5 4"
            />
            <g transform="rotate(40 32 32)">
              <rect x="19" y="2" width="26" height="35" rx="12" stroke="#af6827" strokeWidth="9" />
              <rect x="19" y="2" width="26" height="35" rx="12" stroke={enamel} strokeWidth="7" />
              <path d="M45 40v8a13 13 0 0 1-26 0v-9a13 13 0 0 1 19-12" stroke={light} strokeWidth="8" />
            </g>
          </>
        )
      case 'models':
        return (
          <>
            {[22, 11, 0].map((y) => (
              <g key={y} transform={'translate(0 ' + y + ')'}>
                <path d="M5 19 32 5l27 14v5L32 38 5 24Z" fill={base} stroke={ice} />
                <path d="M5 19 32 5l27 14-27 14Z" fill={y ? enamel : light} stroke={ice} />
              </g>
            ))}
            <path d="M19 19l13-7 13 7-13 7Z" fill={enamel} />
          </>
        )
      case 'rules':
        return (
          <>
            <path d="M31 4q12 7 23 8v17q0 18-23 30Q8 47 8 29V12q11-1 23-8Z" fill={alloy} stroke={ice} />
            <path d="M31 9q10 6 18 7v14q0 13-18 24Q13 43 13 30V16q8-1 18-7Z" fill={enamel} />
            <path d="M31 10v43Q14 43 14 30V16q7-1 17-6Z" fill="white" opacity=".25" />
            <path d="M21 30l7 7 13-14" stroke="white" strokeWidth="5" />
          </>
        )
      case 'users':
        return (
          <>
            <circle cx="40" cy="20" r="10" fill={light} />
            <path d="M35 32q21-5 23 15H34" fill={light} />
            <circle cx="24" cy="18" r="12" fill={enamel} stroke={ice} />
            <path d="M4 48q2-15 20-15t20 15v2q0 5-19 5T4 50Z" fill={enamel} stroke={ice} />
            <path d="M44 39l11 3v6q0 6-11 12-11-6-11-12v-6Z" fill={light} />
            <path d="M40 49l3 3 6-7" stroke={base} strokeWidth="3" />
          </>
        )
      case 'logs':
        return (
          <>
            <rect x="8" y="8" width="39" height="48" rx="5" fill={enamel} stroke={ice} />
            <rect x="16" y="5" width="22" height="8" rx="4" fill={alloy} />
            <path d="M16 22h22M16 30h13M16 38h7" stroke="white" strokeWidth="3" />
            <path d="M49 46l10 10" stroke={ice} strokeWidth="7" />
            <circle cx="42" cy="39" r="12" fill="#462560" stroke={light} strokeWidth="5" />
            <path d="M37 38q1-4 5-4" stroke="#fff" strokeWidth="2" />
          </>
        )
    }
  }
  return (
    <svg
      className="pm-service-art"
      viewBox="0 0 64 66"
      fill="none"
      aria-hidden="true"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={id + 'coat'} x2=".55" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".23" stopColor={ice} />
          <stop offset=".84" stopColor={base} />
          <stop offset="1" stopColor={ice} />
        </linearGradient>
        <linearGradient id={id + 'ice'} x2=".6" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".46" stopColor="#f4ffff" />
          <stop offset="1" stopColor={ice} />
        </linearGradient>
        <linearGradient id={id + 'alloy'} x2=".7" y2="1">
          <stop stopColor="#bcddff" />
          <stop offset=".32" stopColor="white" />
          <stop offset=".75" stopColor="#b5cdff" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
        <radialGradient id={id + 'beam'}>
          <stop stopColor={ice} stopOpacity=".58" />
          <stop offset="1" stopColor={base} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="32" cy="59" rx="31" ry="6" fill={'url(#' + id + 'beam)'} />
      <g className="pm-symbol">{art()}</g>
    </svg>
  )
}
