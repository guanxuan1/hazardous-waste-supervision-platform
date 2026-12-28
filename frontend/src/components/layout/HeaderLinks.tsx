import { systemLogo, systemName, systemSubtitle } from '../brand'

export function Brand() {
  return (
    <a className="brand" href="#top">
      <img src={systemLogo} alt="" width="46" height="46" />
      <span>
        {systemName}<small lang="en">{systemSubtitle}</small>
      </span>
    </a>
  )
}
