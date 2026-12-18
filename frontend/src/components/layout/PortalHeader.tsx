import { Login } from './Login'
import { Brand } from './HeaderLinks'

export function PortalHeader({ workflow }: { workflow: () => void }) {
  return (
    <header className="mast">
      <Brand />
      <div className="tools">
        <button type="button" onClick={workflow} aria-haspopup="dialog">
          业务流程
        </button>
        <Login />
      </div>
    </header>
  )
}
