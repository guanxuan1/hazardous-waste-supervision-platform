import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/global.css'
import { startInertiaScroll } from './components/inertiaScroll'
import { AccountError, loginWorkspace } from './components/account/api'
import { landingFor } from './components/account/audience'
import { supportsWorkspaces, workspaceNumber } from './components/account/loginWindows'
import { App } from './App'

const root = document.getElementById('root')
if (!root) throw new Error('页面缺少根节点')

function Portal() {
  useEffect(startInertiaScroll, [])
  return <App />
}

async function joinWorkspace(container: HTMLElement) {
  const driver = location.hostname === 'driver.localhost'
  const fallback = driver ? '/driver/' : '/index.html#login'
  history.replaceState(null, '', '/')
  const source = document.referrer && new URL(document.referrer)
  if (!source || source.protocol !== location.protocol || source.port !== location.port ||
      !supportsWorkspaces(source.hostname)) {
    location.replace(fallback)
    return
  }
  container.textContent = '正在登录…'

  try {
    const { user } = await loginWorkspace()
    if (!user) throw Error('未能登录，请手动登录。')
    location.replace(driver ? '/driver/' : '/ims/#' + landingFor(user))
  } catch (error) {
    // A previous session may belong to another role. Let the driver explicitly switch it.
    if (driver) {
      location.replace(fallback)
      return
    }
    const link = document.createElement('a')
    const conflict = error instanceof AccountError && error.status === 409
    link.href = '/index.html#login'
    link.textContent = conflict ? '查看当前账号' : '打开登录页'
    container.textContent = (error instanceof Error ? error.message : '一键登录失败') + '　'
    container.append(link)
  }
}

if (location.hash === '#join' && workspaceNumber()) {
  void joinWorkspace(root)
} else if (location.hostname === 'driver.localhost' && (!location.hash || location.hash === '#login')) {
  location.replace('/driver/')
} else {
  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <Portal />
      </BrowserRouter>
    </StrictMode>,
  )
}
