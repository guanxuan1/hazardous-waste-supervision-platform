import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { App } from './App'
import './styles/index.css'

const root = document.getElementById('shell')
if (!root) throw new Error('无法加载工作台')
createRoot(root).render(
  <HashRouter>
    <Routes>
      <Route path="*" element={<App />} />
    </Routes>
  </HashRouter>,
)
