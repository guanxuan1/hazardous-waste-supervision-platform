import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from '../components/icons/Icon'
import type { Operations } from '../features/supervision/operations'
import { Accounts } from './dialogs/Accounts'
import { Search } from './dialogs/Search'
import { Help } from './dialogs/Help'

export type Panel = 'help' | 'search' | 'account'
export interface DialogProps {
  context: Operations
  close: () => void
}
export function ShellDialogs(props: DialogProps & { panel: Panel }) {
  if (props.panel === 'account') return <Accounts close={props.close} />
  return <WorkspaceDialog {...props} panel={props.panel} />
}

type WorkspacePanel = Exclude<Panel, 'account'>
function WorkspaceDialog({ panel, context, close }: DialogProps & { panel: WorkspacePanel }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    dialog?.querySelector('input')?.focus()
    return () => dialog?.close()
  }, [])
  const done = () => {
    ref.current?.close()
    close()
  }
  const screens: Record<WorkspacePanel, [string, ReactNode]> = {
    search: ['全局搜索', <Search context={context} close={done} />],
    help: ['使用帮助', <Help today={context.today} />],
  }
  const [title, content] = screens[panel]
  return (
    <dialog
      ref={ref}
      aria-labelledby="shell-dialog-title"
      onCancel={done}
      onClick={(e) => {
        if (e.target === ref.current) done()
      }}
    >
      <div className="modalTop bar">
        <h2 id="shell-dialog-title">{title}</h2>
        <button className="ib" aria-label="关闭" onClick={done}>
          <Icon name="X" />
        </button>
      </div>
      <div className="modalBody stack">{content}</div>
    </dialog>
  )
}
