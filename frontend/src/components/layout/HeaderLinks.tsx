import { Icon } from '../Icon'
import { ImsLink } from './ImsLink'

export function Brand() {
  return (
    <a className="brand" href="#top">
      <img src="/assets/logo.svg" alt="" width="46" height="46" />
      <span>
        危废监管平台<small>Waste Supervision</small>
      </span>
    </a>
  )
}

export function ConsoleLink() {
  return (
    <ImsLink className="console" to="home">
      进入工作台
      <Icon name="launch" />
    </ImsLink>
  )
}
