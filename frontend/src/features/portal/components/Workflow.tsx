import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Photo } from '../../../components/Photo'
import { ImsLink } from '../../../components/layout/ImsLink'
import { numberLabel, stages, wrapStage } from '../content/catalog'
import { useWorkflow } from '../hooks/useWorkflow'
import './workflow.css'

export function Workflow() {
  const { flow, stage, compact, tracking, index, select } = useWorkflow()
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const current = stages[index]

  function keys(event: KeyboardEvent) {
    const targets: Record<string, number | undefined> = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index - 1,
      ArrowDown: index + 1,
      Home: 0,
      End: stages.length - 1,
    }
    const next = targets[event.key]
    if (next === undefined) return
    event.preventDefault()
    select(next)
    tabs.current[wrapStage(next)]?.focus({ preventScroll: true })
  }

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
    <section id="flow" className={tracking ? 'tracking' : ''} ref={flow} aria-labelledby="flow-heading">
      <div className="flow-stage" ref={stage}>
        <div className="flow-caption" data-enter>
          <p className="eyebrow">
            业务流程 <i /> <span lang="en">Workflow</span>
          </p>
          <h2 id="flow-heading">从申报到处置</h2>
          <div
            className="steps"
            role="tablist"
            aria-label="选择业务流程阶段"
            aria-orientation={compact ? 'horizontal' : 'vertical'}
            onKeyDown={keys}
          >
            {stages.map((item, i) => (
              <button
                key={item.route}
                role="tab"
                id={'tab-' + i}
                aria-controls="stage-content"
                className="step"
                ref={(button) => {
                  tabs.current[i] = button
                }}
                onClick={() => select(i)}
                tabIndex={index === i ? 0 : -1}
                aria-selected={index === i}
              >
                <span className="index">{numberLabel(i)}</span>
                {item.title}
                <Icon name="arr" />
              </button>
            ))}
          </div>
        </div>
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
      </div>
    </section>
  )
}
