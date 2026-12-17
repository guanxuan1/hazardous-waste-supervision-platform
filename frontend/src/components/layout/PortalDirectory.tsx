import { useEffect, useRef, useState } from 'react'
import { modules, numberLabel } from '../../features/portal/content/catalog'
import { Icon } from '../Icon'
import { Photo } from '../Photo'
import { Brand, ConsoleLink } from './HeaderLinks'
import { ImsLink } from './ImsLink'

export function PortalDirectory({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const panel = dialog.current
    if (!panel) return
    panel.showModal()
    document.documentElement.classList.add('nav-open')
    return () => {
      document.documentElement.classList.remove('nav-open')
      panel.close()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      id="directory"
      aria-label="业务菜单"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a')) onClose()
      }}
    >
      <div className="directory-top">
        <Brand />
        <div className="tools">
          <ConsoleLink />
          <button
            type="button"
            className="menu-button close"
            aria-label="关闭菜单"
            autoFocus
            onClick={onClose}
          >
            <span />
            <span />
          </button>
        </div>
      </div>
      <div className="directory-body">
        <div className="directory-visual">
          <div className="directory-photo">
            {modules.map((item, i) => (
              <Photo key={item.route} {...item} active={active === i} />
            ))}
          </div>
          <p className="directory-description">{modules[active].detail}</p>
        </div>
        <nav className="directory-list" aria-label="业务入口">
          {modules.map((item, i) => (
            <ImsLink
              key={item.route}
              to={item.route}
              onPreview={() => setActive(i)}
              className={active === i ? 'active' : undefined}
            >
              <span className="index">{numberLabel(i)}</span>
              <span>{item.name}</span>
              <Icon name="launch" />
            </ImsLink>
          ))}
        </nav>
      </div>
      <div className="directory-base">
        <a href="#top">门户首页</a>
        <a href="#flow">业务流程</a>
        <ImsLink to="cockpit">综合驾驶舱</ImsLink>
      </div>
    </dialog>
  )
}
