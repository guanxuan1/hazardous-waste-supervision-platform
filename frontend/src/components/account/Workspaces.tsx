import { Icon } from '../Icon'
import { workspaceNumber, workspaces, workspaceUrl } from './loginWindows'
import './workspaces.css'

export function Workspaces({ back, hosts, signedIn }: { back: () => void; hosts: string[]; signedIn: boolean }) {
  const active = workspaceNumber()
  return (
    <div className="account-workspaces">
      <p>各窗口独立登录，按联单号跟进收运与对账。</p>
      <ol aria-label="独立登录窗口">
        {workspaces.map(({ host, name, work, icon }, index) => {
          const quick = hosts.includes(host)
          const number = index + 1
          const row = <>
            <i><Icon name={icon} /></i>
            <span><strong>{name}</strong><small>{work}</small></span>
          </>
          return (
            <li key={name}>
              {number === active && (signedIn || !quick) ? (
                <button type="button" onClick={back}>{row}<em>当前窗口</em></button>
              ) : (
                <a href={workspaceUrl(number, quick)} target="_blank" rel="noopener" referrerPolicy="origin"
                  aria-label={'打开' + name + '窗口'}>
                  {row}<em>{quick ? '一键登录' : '打开'} <Icon name="launch" /></em>
                </a>
              )}
            </li>
          )
        })}
      </ol>
      <button type="button" className="account-secondary" onClick={back}>返回</button>
    </div>
  )
}
