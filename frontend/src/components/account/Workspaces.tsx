import { Icon } from '../Icon'
import { workspaceNumber, workspaces, workspaceUrl } from './loginWindows'
import './workspaces.css'

export function Workspaces({ back, demo }: { back: () => void; demo: boolean }) {
  const active = workspaceNumber()
  return (
    <div className="account-workspaces">
      <p>四个端可同时登录，各自保留登录状态。可见数据和办理权限由登录账号决定。</p>
      <ol aria-label="独立登录窗口">
        {workspaces.map(({ name, work, icon }, index) => {
          const number = index + 1
          const row = <>
            <i><Icon name={icon} /></i>
            <span><strong>{name}</strong><small>{work}</small></span>
          </>
          return (
            <li key={name}>
              {number === active ? (
                <button type="button" onClick={back}>{row}<em>当前窗口</em></button>
              ) : (
                <a href={workspaceUrl(number)} target="_blank" rel="noopener noreferrer"
                  aria-label={'打开' + name + '窗口'}>
                  {row}<em>窗口 {number} <Icon name="launch" /></em>
                </a>
              )}
            </li>
          )
        })}
      </ol>
      {demo && (
        <details>
          <summary>如何演示四端协作</summary>
          <p>打开窗口后，系统会填好该端的演示账号和密码。点击“登录”进入对应工作台。自行改密后，请手动输入新密码。</p>
          <p>按联单编号核对申请、核验、收运和处置记录。跨单位演练请选用对应辖区和签约单位的账号。司机小程序待接入。</p>
        </details>
      )}
      <button type="button" className="account-secondary" onClick={back}>返回</button>
    </div>
  )
}
