import { useEffect, useRef, useState } from 'react'
import { systemName, systemSubtitle } from '../../../components/brand'
import { Icon } from '../../../components/Icon'
import './opening.css'

function Prelude() {
  const [visible, setVisible] = useState(() => !matchMedia('(prefers-reduced-motion:reduce)').matches)
  const readout = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!visible) return
    const start = performance.now()
    // The short intro never takes focus or delays the controls or the static fallback.
    const ticker = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / 1280)
      if (readout.current)
        readout.current.textContent = t === 1 ? '>>>' : '/' + String(Math.floor(t * 100)).padStart(2, '0')
      if (t === 1) window.clearInterval(ticker)
    }, 50)
    const finish = window.setTimeout(() => setVisible(false), 2050)
    return () => {
      window.clearInterval(ticker)
      window.clearTimeout(finish)
    }
  }, [visible])
  if (!visible) return null
  return (
    <div className="opening-prelude" aria-hidden="true">
      <div className="opening-halo">
        <svg viewBox="-220 -220 440 440" fill="none">
          <defs>
            <linearGradient id="halo-stroke" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#308fc9" stopOpacity=".1" />
              <stop offset=".62" stopColor="#6cf5f9" />
              <stop offset="1" stopColor="#308fc9" stopOpacity="0" />
            </linearGradient>
          </defs>
          {Array.from({ length: 14 }, (_, i) => (
            <path
              key={i}
              d="M 105 -7 C 117 -53 188 55 212 -7"
              stroke="url(#halo-stroke)"
              strokeWidth="2.2"
              transform={'rotate(' + (i * 360) / 14 + ')'}
            />
          ))}
        </svg>
        <div className="opening-counter">
          <span ref={readout}>/00</span>
        </div>
      </div>
    </div>
  )
}

interface Props {
  about: boolean
  first: boolean
  select: (chapter: number) => void
}
export function Opening({ about, first, select }: Props) {
  return (
    <>
      {first && !about && <Prelude />}
      <section aria-label={about ? '平台介绍' : '开场动画'} className="portal-intro">
        {!about ? (
          <div className="opening-title">
            <p lang="en">{systemSubtitle}</p>
            <h2>{systemName}</h2>
          </div>
        ) : (
          <div className="opening-story">
            <h2>
              从产废申报
              <br />
              到处置回执
            </h2>
            <div>
              <span lang="en">WASTE TRACEABILITY</span>
              <p>按批次查询危废的产生单位、收运车辆和最终处置单位。</p>
              <p>核对电子联单、交接重量和处置凭证，定位异常发生的环节。</p>
            </div>
          </div>
        )}
      </section>
      <nav className="opening-controls" aria-label="门户导览">
        <div className="opening-steps">
          {['开场', '平台介绍', '业务模块'].map((name, i) => (
            <button
              key={name}
              aria-label={name}
              aria-current={i === Number(about) ? 'step' : undefined}
              onClick={() => select(i)}
            >
              0{i + 1}
            </button>
          ))}
        </div>
        <button className="opening-next" onClick={() => select(about ? 2 : 1)}>
          <span className="down-arrow">
            <Icon name="arr" />
          </span>
          {about ? '进入业务模块' : '浏览平台介绍'}
        </button>
        {about ? (
          <button onClick={() => select(0)}>返回开场</button>
        ) : (
          <button onClick={() => select(2)}>
            跳过开场
            <Icon name="launch" />
          </button>
        )}
      </nav>
    </>
  )
}
