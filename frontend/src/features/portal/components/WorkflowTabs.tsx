import { useRef, type KeyboardEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { numberLabel, stages, wrapStage } from '../content/catalog'

type Props = {
  compact: boolean
  index: number
  select: (next: number) => void
}

export function WorkflowTabs({ compact, index, select }: Props) {
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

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

  return (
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
  )
}
