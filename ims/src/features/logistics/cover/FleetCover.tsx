import { useRef, useState } from 'react'
import type { Operations } from '../../supervision/operations'
import { summary, type Chapter } from './sections'
import { DisplayWord } from './DisplayWord'
import { useCoverMotion } from './useCoverMotion'
import { Icon } from '../../../components/icons/Icon'

type Props = { context: Operations; chapter: Chapter; enter: () => void }

export function FleetCover({ context, chapter, enter }: Props) {
  const ref = useRef<HTMLElement>(null)
  const [paused, setPaused] = useState(false)
  const [amount, note] = summary(context)
  useCoverMotion(ref, paused)
  return (
    <section className="fleet-cover" ref={ref} aria-label="收运调度概览">
      <div className="fleet-light" aria-hidden="true" />
      <div className="fleet-type">
        <div className="fleet-line">
          <DisplayWord word="WASTE" />
          <DisplayWord word="COLLECTION" />
        </div>
        <div className="fleet-line fleet-swap" key={chapter.id}>
          {chapter.words.map((word) => (
            <DisplayWord key={word} word={word} />
          ))}
        </div>
        <div className="fleet-line fleet-chinese">
          <h1>{chapter.title}</h1>
          <button type="button" className="fleet-go" onClick={enter} aria-label={'进入' + chapter.title}>
            <svg aria-hidden="true" viewBox="0 0 90 90" fill="none" stroke="currentColor" strokeWidth="7">
              <path d="M7 7L81 81M11 81H81V11" />
            </svg>
          </button>
        </div>
        <canvas className="fleet-prism fleet-pin" aria-hidden="true" />
        <canvas className="fleet-prism fleet-pointer" aria-hidden="true" />
      </div>
      <button type="button" className="fleet-summary" onClick={enter}>
        <span>{amount}</span>
        <span>{note}</span>
        <span>
          {chapter.action}
          <Icon name="ArrowUpRight" size={16} />
        </span>
      </button>
      <button type="button" className="fleet-scroll" onClick={enter} aria-label="向下滚动至业务区">
        SCROLL
        <svg width="14" height="8" viewBox="0 0 14 8" aria-hidden="true" fill="currentColor">
          <path d="M0 0h2v2h2v2h2v2h2V4h2V2h2V0h2v2h-2v2h-2v2H8v2H6V6H4V4H2V2H0z" />
        </svg>
      </button>
      <button
        className="fleet-motion"
        type="button"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? '播放动效' : '暂停动效'}
        title={paused ? '播放动效' : '暂停动效'}
      >
        <Icon name={paused ? 'Play' : 'Pause'} size={15} />
      </button>
    </section>
  )
}
