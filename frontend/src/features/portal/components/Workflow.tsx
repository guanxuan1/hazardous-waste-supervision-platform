import type { RefObject } from 'react'
import { Icon } from '../../../components/Icon'
import { ImsLink } from '../../../components/layout/ImsLink'
import { numberLabel, stages } from '../content/catalog'
import './workflow.css'

export function Workflow({ ref }: { ref: RefObject<HTMLDialogElement | null> }) {
  return (
    <dialog
      id="flow"
      ref={ref}
      aria-labelledby="flow-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close()
      }}
      onClose={() => {
        if (location.hash === '#flow')
          history.replaceState(history.state, '', location.pathname + location.search)
      }}
    >
      <div>
        <header>
          <h2 id="flow-heading">业务流程</h2>
          <button type="button" aria-label="关闭" onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </header>
        {stages.map((stage, i) => (
          <ImsLink to={stage.route === 'dispatch' ? 'handover' : stage.route} key={stage.route}>
            <span>{numberLabel(i)}</span>
            <div>
              <strong>{stage.title}</strong>
              <p>{stage.detail}</p>
            </div>
            <Icon name="launch" />
          </ImsLink>
        ))}
        <nav>
          <ImsLink to="traceability">
            源头溯源查询 <Icon name="launch" />
          </ImsLink>
          <ImsLink to="dispatch">
            收运调度大屏 <Icon name="launch" />
          </ImsLink>
        </nav>
      </div>
    </dialog>
  )
}
