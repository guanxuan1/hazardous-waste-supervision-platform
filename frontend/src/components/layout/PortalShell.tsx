import { Outlet } from 'react-router-dom'
import { TransitionProvider } from './ImsLink'
import { PortalSession } from './Login'
import './layout.css'

export function PortalShell() {
  return (
    <PortalSession>
      <TransitionProvider>
        <Outlet />
      </TransitionProvider>
    </PortalSession>
  )
}
