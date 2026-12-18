import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/global.css'
import { startInertiaScroll } from './components/inertiaScroll'
import { App } from './App'

const root = document.getElementById('root')
if (!root) throw new Error('页面缺少根节点')

function Portal() {
  useEffect(startInertiaScroll, [])
  return <App />
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <Portal />
    </BrowserRouter>
  </StrictMode>,
)
