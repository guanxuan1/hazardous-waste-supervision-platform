import { useRef } from 'react'
import { Icon } from '../../../components/icons/Icon'
import type { Panel } from '../../../layouts/ShellDialogs'
import { menus } from '../../../router/navigation'
import type { Operations } from '../../supervision/operations'
import { Refresh } from '../../../layouts/components/ScopeControls'
import { DispatchSwitch } from '../components/DispatchSession'
import { chapters } from './sections'

type Props = { context: Operations; open: (panel: Panel) => void; enter: () => void }

export function FleetHeader({ context, open, enter }: Props) {
  const directory = useRef<HTMLDialogElement>(null)
  const show = (panel: Panel) => {
    directory.current?.close()
    open(panel)
  }
  function visit(id: string) {
    directory.current?.close()
    if (id === context.page && !context.pageId) enter()
  }
  return (
    <>
      <header className="fleet-header">
        <a className="fleet-mark" href="#home" aria-label="收运调度，返回监管工作台">
          <svg aria-hidden="true" width="36" height="25" viewBox="0 0 36 25" fill="currentColor">
            <path d="M0 10h4V6h4V2h12v5H10v4H6v4h6v5H0zM15 18h10v-4h4v-4h-6V5h12v12h-4v4h-4v2H15z" />
          </svg>
          收运调度
        </a>
        {context.page === 'dispatch' ? (
          <DispatchSwitch />
        ) : (
          <nav aria-label="收运调度功能">
            {chapters.map((item) => (
              <a
                key={item.id}
                href={'#' + item.id}
                aria-label={item.title}
                aria-current={context.page === item.id ? 'page' : undefined}
                onClick={() => visit(item.id)}
              >
                {item.short}
              </a>
            ))}
          </nav>
        )}
        <div className="fleet-tools">
          <button type="button" aria-label="全局搜索" onClick={() => show('search')}>
            <Icon name="Search" size={19} />
          </button>
          <button
            type="button"
            aria-label="展开导航"
            aria-haspopup="dialog"
            onClick={() => directory.current?.showModal()}
          >
            <span>菜单</span>
            <i />
          </button>
        </div>
      </header>
      <dialog
        ref={directory}
        className="fleet-directory"
        aria-label="平台导航"
        onClick={(e) => {
          if (e.target === directory.current) directory.current?.close()
        }}
      >
        <div className="fleet-dir-head">
          <a href="#home" onClick={() => visit('home')}>
            监管工作台
          </a>
          <a href="/">门户首页</a>
          <a href="#notices" onClick={() => visit('notices')}>
            系统公告
          </a>
          <button type="button" aria-label="关闭导航" onClick={() => directory.current?.close()}>
            <Icon name="X" size={24} />
          </button>
        </div>
        <div id="rail" aria-label="业务导航">
          {menus.map(([label, , pages]) => (
            <section key={label}>
              <h2>{label}</h2>
              <div className="sub">
                {Object.entries(pages).map(([id, title]) => (
                  <a
                    key={id}
                    href={'#' + id}
                    aria-current={id === context.page ? 'page' : undefined}
                    onClick={() => visit(id)}
                  >
                    {title}
                  </a>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="fleet-dir-foot">
          <button type="button" onClick={() => show('account')} aria-label="切换演示岗位">
            <Icon name="UserRound" />
            {context.role}
          </button>
          {context.page === 'dispatch' && <Refresh />}
          <button type="button" onClick={() => show('help')}>
            <Icon name="CircleHelp" />
            使用帮助
          </button>
        </div>
      </dialog>
    </>
  )
}
