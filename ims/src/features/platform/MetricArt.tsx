import { useId } from 'react'

// Separate facets keep the illustrations crisp at any pixel density.
export function MetricArt({ kind }: { kind: string }) {
  const id = useId().replaceAll(':', '')
  const face = 'url(#' + id + 'face)'
  const side = 'url(#' + id + 'side)'
  const top = 'url(#' + id + 'top)'
  const chrome = 'url(#' + id + 'chrome)'
  const window = 'url(#' + id + 'windows)'
  function tower(x: number, y: number, h: number) {
    return (
      <g transform={`translate(${x} ${y})`} strokeWidth=".7" stroke="currentColor">
        <path d={`M0 0l16 8v${h}l-16 -8z`} fill={side} />
        <path d={`M16 8l19 -9v${h}l-19 9z`} fill={face} />
        <path d="M0 0l19 -9 16 8 -19 9z" fill={top} stroke="#d5fcff" />
        <rect transform="translate(19 10) skewY(-25)" width="14" height={h - 6} fill={window} stroke="none" />
        <path d={`M5 6v${h - 6} M10 8v${h - 6}`} opacity=".6" />
        <path d="M3 0l16-7 13 7-16 6Z" fill={side} opacity=".65" />
        <path d={`M1 2v${h - 3} M16 9v${h - 2}`} stroke="#fff" opacity=".75" />
        {h > 30 && <path d="M18 0v-13m-4 8v-4" stroke="#dbf8ff" strokeWidth="1.6" />}
      </g>
    )
  }
  return (
    <svg className="pm-art" viewBox="0 0 140 112" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'chrome'}>
          <stop stopColor="var(--deep)" />
          <stop offset=".15" stopColor="currentColor" />
          <stop offset=".24" stopColor="white" />
          <stop offset=".37" stopColor="currentColor" />
          <stop offset=".8" stopColor="var(--deep)" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
        <radialGradient id={id + 'glow'}>
          <stop stopColor="#fff" />
          <stop offset=".35" stopColor="currentColor" stopOpacity=".85" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + 'side'} x2="0.3" y2="1">
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="var(--deep)" />
        </linearGradient>
        <linearGradient id={id + 'face'} x1="0" x2="1" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".32" stopColor="currentColor" />
          <stop offset="1" stopColor="var(--deep)" />
        </linearGradient>
        <linearGradient id={id + 'top'} x2="1" y2=".4">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
        <pattern id={id + 'windows'} width="5" height="6" patternUnits="userSpaceOnUse">
          <rect width="3" height="3" fill="#09242e" opacity=".64" />
        </pattern>
      </defs>
      <g stroke="currentColor" strokeWidth=".9" fill="none">
        <ellipse cx="70" cy="80" rx="65" ry="27" strokeDasharray="32 4 2 5" opacity=".6" />
        <ellipse cx="70" cy="80" rx="60" ry="24" strokeDasharray="1 4" strokeWidth="2.5" />
        <path d="M18 75v7a52 19 0 0 0 104 0v-7Z" fill={chrome} opacity=".65" />
        <ellipse cx="70" cy="75" rx="52" ry="19" fill="var(--at-bg)" strokeWidth="2" />
        <ellipse cx="70" cy="75" rx="45" ry="16" strokeDasharray="30 4 4 4" strokeWidth="1.6" />
        <ellipse cx="70" cy="74" rx="39" ry="13" fill={'url(#' + id + 'glow)'} />
        <path d="M21 66V36 M113 57V27 M37 60V22 M103 60V39" opacity=".4" />
        <path d="M30 60V50 M104 69V40 M38 35v-6 M118 63v-9" strokeWidth="2" opacity=".7" />
      </g>
      <g fill="currentColor">
        <circle cx="27" cy="65" r="2" />
        <circle cx="114" cy="85" r="1.8" />
        <circle cx="105" cy="31" r="1.5" />
        <circle cx="40" cy="26" r="1.3" />
      </g>
      <g className="pm-float">
        {kind === 'water' && (
          <g stroke="#cdfbff" strokeWidth="1.2">
            <path d="M70 6C62 22 41 39 41 53a29 29 0 0 0 58 0C99 39 78 22 70 6Z" fill={face} />
            <path d="M43 49q13-8 27 0t27 0A27 27 0 1 1 43 49Z" fill={side} />
            <path d="M71 11c1 18 17 23 22 37q-7 5-17 2Z" fill={top} opacity=".65" stroke="none" />
            <path d="M51 54q1 13 14 17m-10-35l-3 6" fill="none" stroke="white" strokeLinecap="round" strokeWidth="3.6"/>
          </g>
        )}
        {kind === 'companies' && (
          <>
            {tower(37, 43, 24)}
            {tower(57, 21, 45)}
            {tower(67, 49, 24)}
          </>
        )}
        {kind === 'sites' && (
          <g stroke="currentColor">
            <path d="M43 29V66a27 11 0 0 0 54 0V29" fill={side} />
            <path d="M43 45V66a27 11 0 0 0 54 0V45" fill={chrome} />
            <ellipse cx="70" cy="45" rx="27" ry="11" fill="currentColor" />
            <ellipse cx="70" cy="29" rx="27" ry="11" fill={top} />
            <ellipse cx="70" cy="29" rx="21" ry="7" fill={side} />
            <path d="M49 38V66 M54 40V69" stroke="white" opacity=".65" strokeWidth="2" />
            <path
              d="M97 39h-8m8 6h-5m5 6h-8m8 6h-5m5 6h-8M44 65q24 15 52 0"
              stroke="#eff"
              strokeWidth="1.4"
            />
            <path d="M57 26V15h12" stroke={chrome} strokeWidth="6" fill="none" />
            <path d="M75 37q-10 13 -10 19a10 10 0 0 0 20 0q0 -6 -10 -19Z" fill="#ecffff" />
          </g>
        )}
        {kind === 'devices' && (
          <g stroke="currentColor">
            {[0, -13, -26].map((y) => (
              <g key={y} transform={`translate(0 ${y})`}>
                <path d="M40 58l30 -14 30 14v10L70 82 40 68Z" fill={side} />
                <path d="M70 72l30 -14v10L70 82Z" fill={face} />
                <path d="M40 58l30 -14 30 14 -30 14Z" fill={top} />
                <path d="M46 66l9 4m4 2 3 1.5" stroke="#fff" strokeWidth="2" />
                <path d="M80 70l14-7m-14 4 14-7" stroke="var(--deep)" opacity=".8" />
              </g>
            ))}
            <path d="M53 32l17 -8 17 8 -17 8Z" fill={side} />
            <path d="M57 32l13 -6 13 6 -13 6Z" fill={chrome} stroke="white" />
          </g>
        )}
        {kind === 'batches' && (
          <g stroke="currentColor" strokeLinejoin="round">
            <path d="M41 32L70 18 99 32v34L70 81 41 66Z" fill={side} />
            <path d="M70 47L99 32v34L70 81Z" fill={face} />
            <path d="M41 32L70 18 99 32 70 47Z" fill={top} />
            <path d="M53 26L82 41v12l6 -3V38L59 23" fill="var(--deep)" opacity=".72" />
            <path d="M48 58l13 7m-13 -3 9 5" stroke="#fff" strokeWidth="2" />
            <path d="M75 63v9m3-11v9m4-11v9m2-10v9m3-10v9m5-12v9" stroke="#6c320a" strokeWidth="1.6" />
            <path d="M42 33l28 14v32m0-32 28-14" stroke="white" strokeWidth="1.4" />
            <path d="M33 45v-12h5m65 0h4v12M33 58v12h6m62 0h6V58" fill="none" strokeWidth="2" />
          </g>
        )}
        {kind === 'alerts' && (
          <g stroke="currentColor">
            <ellipse
              cx="70"
              cy="42"
              rx="55"
              ry="42"
              fill={'url(#' + id + 'glow)'}
              stroke="none"
              opacity=".65"
            />
            <path d="M36 65V73a34 10 0 0 0 68 0V65Z" fill={chrome} />
            <ellipse cx="70" cy="65" rx="34" ry="10" fill="#521b4b" />
            <path d="M42 64L47 38a23 21 0 0 1 46 0l5 26a28 8 0 0 1-56 0Z" fill={chrome} />
            <path d="M44 63l5-26a21 18 0 0 1 42 0l5 26a26 7 0 0 1-52 0Z" fill={side} opacity=".65" />
            <path
              d="M51 54l3-18q2-10 13-11M70 10V4M41 22l-7-7M99 22l7-7M32 42h-9m85 0h9"
              fill="none"
              stroke="#ffdde3"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path d="M72 35v14m0 10v.3" stroke="white" strokeWidth="6" strokeLinecap="round" />
          </g>
        )}
      </g>
    </svg>
  )
}
