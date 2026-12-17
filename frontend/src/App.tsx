import { Link, Route, Routes } from 'react-router-dom'
import { PortalShell } from './components/layout/PortalShell'
import { HomePage } from './views/home/HomePage'

export function App() {
  return (
    <Routes>
      <Route element={<PortalShell />}>
        <Route index element={<HomePage />} />
        <Route path="/index.html" element={<HomePage />} />
      </Route>
      <Route
        path="*"
        element={
          <main className="min-h-screen flex flex-col items-center justify-center gap-6 text-portal-ivory">
            <h1>当前页面不存在</h1>
            <Link to="/" className="console">
              返回门户首页
            </Link>
          </main>
        }
      />
    </Routes>
  )
}
