import { Icon } from '../../components/icons/Icon'
import { canVisit } from '../../router/audience'
import { useWorkspace } from '../../features/supervision/stores/workspace'
const guide = [
  ['approval', '提交产废申报并审批'],
  ['cockpit/screen?view=booking', '选择处置单位和预约时间'],
  ['cockpit/screen?view=routes&metric=待派车', '匹配运力并派车'],
  ['cockpit/screen?view=handover', '登记现场交接量'],
  ['receive', '按实签收'],
  ['disposal', '完成处置并登记回执'],
  ['review', '核查差异并复核归档'],
]
export function Help({ today }: { today: string }) {
  const current = useWorkspace(s => s.current)
  return (
    <>
      <p>
        按 <kbd>/</kbd> 搜索功能或凭证编号，按 Esc
        关闭弹窗。请从门户登录后查看业务详情。点击右上角姓名可查看个人资料、修改密码或退出登录。企业主账号改密后可新增员工。
      </p>
      <div className="guide">
        {guide.filter(([page]) => current && canVisit(current, page)).map(([page, text], i) => (
          <a key={page} href={'#' + page} className="btn ghost">
            0{i + 1}　{text}
            <Icon name="ArrowRight" />
          </a>
        ))}
      </div>
      <p className="muted">演示业务日为 {today}。地图点位和轨迹为示意。请勿录入真实敏感数据。</p>
    </>
  )
}
