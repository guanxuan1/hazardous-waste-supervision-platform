import { Icon } from '../Icon'
import { workspaceNumber, workspaces, workspaceUrl } from './loginWindows'
import './workspaces.css'

export function Workspaces({ back, demo }: { back: () => void; demo: boolean }) {
  const active = workspaceNumber()
  return (
    <div className="account-workspaces">
      <p>不同编号可独立登录，共享业务数据。相同编号共用登录状态，权限由实际账号决定。</p>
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
          <summary>如何演示一笔东部园区拉水业务</summary>
          <p>在窗口 1 注册东部园区企业，在窗口 2 选“环境分局端”审核。通过后，企业登录并报备基本信息，与东莞东部处理中心（模拟）签订合同，提交年度计划。</p>
          <p>窗口 5 用东部处理中心的处置账号确认合同。中心企业主可在个人中心添加调度员，供窗口 3 登录。选择粤S·T0001 和王磊，窗口 4 使用司机账号 demo04 及本机管理员分发的口令。四端快捷登录中的处置企业属于西部中心。</p>
          <p>分局批准计划后，企业发起拉水核查。分局核查定性、核验资质，企业再提交申请。按同一联单办理派车、收水、接收、处理回执和对账。请使用演示业务日作为当天作业日期。</p>
        </details>
      )}
      <button type="button" className="account-secondary" onClick={back}>返回</button>
    </div>
  )
}
