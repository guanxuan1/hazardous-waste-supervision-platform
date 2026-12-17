import { useEffect, useRef, useState } from 'react'
import { chapters, modules, numberLabel, type Chapter } from '../../features/portal/content/catalog'
import { Icon } from '../Icon'
import { Photo } from '../Photo'
import { ImsLink } from './ImsLink'

function Brand() {
  return (
    <a className="brand" href="#top">
      <img src="/assets/logo.svg" alt="" width="46" height="46" />
      <span>
        危废监管平台<small>Waste Supervision</small>
      </span>
    </a>
  )
}

function ConsoleLink() {
  return (
    <ImsLink className="console" to="home">
      进入工作台
      <Icon name="launch" />
    </ImsLink>
  )
}

function Directory({ onClose }: { onClose: () => void }) {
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

export function PortalHeader() {
  const [condensed, setCondensed] = useState(false)
  const [current, setCurrent] = useState<Chapter>('top')
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (open) {
      restoreFocus.current = true
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      trigger.current?.focus({ preventScroll: true })
    }
  }, [open])
  useEffect(() => {
    const update = () => {
      setCondensed(window.scrollY > 55)
      const active = chapters
        .filter(({ id }) => {
          const section = document.getElementById(id)
          return section && section.getBoundingClientRect().top < window.innerHeight * 0.3
        })
        .at(-1)
      setCurrent(active?.id ?? 'top')
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  return (
    <>
      <a className="skip" href="#flow">
        跳至业务流程
      </a>
      <header className={condensed ? 'mast condensed' : 'mast'} tabIndex={-1}>
        <Brand />
        <nav aria-label="主导航" className="anchors">
          {chapters.map(({ id, title }) => (
            <a key={id} href={'#' + id} aria-current={current === id ? 'location' : undefined}>
              {title}
            </a>
          ))}
          <ImsLink to="cockpit">综合驾驶舱</ImsLink>
        </nav>
        <div className="tools">
          <ConsoleLink />
          <button
            ref={trigger}
            className="menu-button"
            type="button"
            aria-haspopup="dialog"
            aria-controls={open ? 'directory' : undefined}
            aria-label="打开业务菜单"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <span />
            <span />
          </button>
        </div>
      </header>
      {open && <Directory onClose={() => setOpen(false)} />}
    </>
  )
}
