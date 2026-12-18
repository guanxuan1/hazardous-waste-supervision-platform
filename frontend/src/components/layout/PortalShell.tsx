import { Outlet } from 'react-router-dom'
import { TransitionProvider } from './ImsLink'
import './layout.css'

export function PortalShell() {
  return (
    <TransitionProvider>
      <Outlet />
    </TransitionProvider>
  )
}
