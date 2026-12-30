import { Icon } from '../../components/icons/Icon'
import { canVisit } from '../../router/audience'
import { useWorkspace } from '../../features/supervision/stores/workspace'
const guide = [
  ['water/filing', '办理入驻与报备'],
  ['water/agreement', '核对转移合同'],
  ['water/annual', '编制或审核年度转移计划'],
  ['water/pickup', '按计划办理收运'],
  ['cockpit/screen', '查看车次与站点'],
  ['receive', '核对到厂车辆与整车实收量'],
  ['water/manifest', '查询收水联单与处理回执'],
  ['governance/bills', '按本站实测收运量对账'],
]
export function Help({ today }: { today: string }) {
  const current = useWorkspace(s => s.current)
  return (
    <>
      <p>
        按 <kbd>/</kbd> 搜索功能或凭证编号，按 Esc
        关闭弹窗。请从门户登录后查看业务详情。点击右上角账号菜单可查看个人资料、修改密码或退出登录。企业主账号改密后可新增员工。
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
