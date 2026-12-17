import { useEffect, useRef, useState } from 'react'
import { chapters, type Chapter } from '../../features/portal/content/catalog'
import { Brand, ConsoleLink } from './HeaderLinks'
import { ImsLink } from './ImsLink'
import { PortalDirectory } from './PortalDirectory'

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
      {open && <PortalDirectory onClose={() => setOpen(false)} />}
    </>
  )
}
