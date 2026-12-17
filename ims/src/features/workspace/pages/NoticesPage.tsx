import type { Operations } from '../../supervision/operations'
export default function NoticesPage({ context }: { context: Operations }) {
  const { today } = context
  return (
    <div className="panel stack">
      <h2>运行公告</h2>
      <p>当前为本地演示环境，样本业务日为 {today}，办理时间以事件记录为准。</p>
      <div className="bar">
        <p>异常工单须检查交接及签收原始记录，填写处理依据后再归档。</p>
        <a className="btn ghost" href="#review">
          查看核查工单
        </a>
      </div>
      <div className="bar">
        <p>可维护产废点液位读数并调整预警阈值，查看超限提醒。</p>
        <a className="btn ghost" href="#monitor">
          查看产废监测
        </a>
      </div>
    </div>
  )
}
