import { useRef, type PointerEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Photo } from '../../../components/Photo'
import { ImsLink } from '../../../components/layout/ImsLink'
import { numberLabel, stages } from '../content/catalog'

type Props = {
  index: number
  select: (next: number) => void
}

export function WorkflowGallery({ index, select }: Props) {
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const current = stages[index]

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      (event.target instanceof Element && event.target.closest('a'))
    )
      return
    swipe.current = { x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    if (!swipe.current || !event.isPrimary) return
    const dx = event.clientX - swipe.current.x
    const dy = event.clientY - swipe.current.y
    swipe.current = null
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.3 * Math.abs(dy)) select(index + (dx > 0 ? -1 : 1))
  }

  return (
    <div className="gallery" data-enter>
      <div
        className="story"
        role="tabpanel"
        id="stage-content"
        tabIndex={0}
        aria-labelledby={'tab-' + index}
        onPointerDown={startSwipe}
        onPointerUp={finishSwipe}
        onPointerCancel={() => {
          swipe.current = null
        }}
      >
        <div className="photos" aria-hidden="true">
          {stages.map((item, i) => (
            <Photo key={item.route} {...item} active={index === i} />
          ))}
        </div>
        <div className="story-overlay" key={current.route}>
          <span className="ordinal" aria-hidden="true">
            {numberLabel(index)}
          </span>
          <div>
            <p className="event-text">{current.detail}</p>
            <ImsLink className="text-link" id="event-link" to={current.route}>
              {current.link}
              <Icon name="launch" />
            </ImsLink>
          </div>
        </div>
      </div>
      <div className="gallery-controls">
        <div className="progress" aria-hidden="true">
          01
          <span
            className="progress-rail"
            ref={(el) => {
              el?.style.setProperty('--advance', index * 100 + '%')
            }}
          />
          {numberLabel(stages.length - 1)}
        </div>
        <button className="previous circle" aria-label="上一环节" onClick={() => select(index - 1)}>
          <Icon name="arr" />
        </button>
        <button className="next circle" aria-label="下一环节" onClick={() => select(index + 1)}>
          <Icon name="arr" />
        </button>
      </div>
    </div>
  )
}
