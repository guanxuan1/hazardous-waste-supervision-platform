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
export function ShellDialogs({ panel, context, close }: DialogProps & { panel: Panel }) {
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
  const screens: Record<Panel, [string, ReactNode]> = {
    account: ['切换演示岗位', <Accounts context={context} close={done} />],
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
