import { Outlet } from 'react-router-dom'
import { Icon } from '../Icon'
import { ImsLink, TransitionProvider } from './ImsLink'
import { PortalHeader } from './PortalHeader'
import './layout.css'

export function PortalShell() {
  return (
    <TransitionProvider>
      <PortalHeader />
      <main>
        <Outlet />
      </main>
      <footer>
        <ImsLink className="footer-main" to="home">
          进入监管工作台
          <Icon name="launch" />
        </ImsLink>
        <div className="footer-bottom">
          <small>危废监管平台　演示环境</small>
          <a
            href="#top"
            onClick={(event) => {
              event.preventDefault()
              history.replaceState(history.state, '', location.pathname + location.search)
              window.scrollTo({ top: 0, behavior: 'instant' })
              document.querySelector<HTMLElement>('.mast')?.focus({ preventScroll: true })
            }}
          >
            回到顶部
            <Icon name="arr" />
          </a>
        </div>
      </footer>
    </TransitionProvider>
  )
}
