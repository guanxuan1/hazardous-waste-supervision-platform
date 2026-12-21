import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { App } from './App'
import { startInertiaScroll } from '../../frontend/src/components/inertiaScroll'
import './styles/index.css'

const root = document.getElementById('shell')
if (!root) throw new Error('无法加载工作台')

function Shell() {
  useEffect(startInertiaScroll, [])
  return (
    <HashRouter>
      <Routes>
        <Route path="*" element={<App />} />
      </Routes>
    </HashRouter>
  )
}

createRoot(root).render(
  <StrictMode>
    <Shell />
  </StrictMode>,
)
