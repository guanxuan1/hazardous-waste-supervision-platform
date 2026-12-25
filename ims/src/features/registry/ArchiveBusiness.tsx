import { Icon } from '../../components/icons/Icon'
import { openWaterHub } from '../shared/water/hub'
import { useWorkspace } from '../supervision/stores/workspace'
import './archive-business.css'
import { canVisit } from '../../router/audience'

const entries = [
  ['filing', '基本信息', 'Building2'],
  ['change', '信息变更', 'PencilLine'],
  ['agreement', '合同管理', 'FileCheck2'],
  ['registration', '入驻审核', 'ShieldCheck'],
] as const

// Separate from the rotating collection so the ten covers keep their order, counts and focus.
export function ArchiveBusiness() {
  const current = useWorkspace(state => state.current)
  const role = current?.role
  const canReview = role === '审批员' || role === '演示管理员'
  const available = entries.filter(([key]) => key === 'registration' ? canReview : current && canVisit(current, 'water/' + key))
  if (!available.length) return null
  return (
    <div className="archive-business" role="group" aria-label="企业档案办理">
      <strong>企业档案办理</strong>
      {available.map(([action, title, icon]) => (
          <button
            type="button"
            key={action}
            data-archive-action={action}
            aria-haspopup="dialog"
            onClick={() => openWaterHub(action)}
          >
            <Icon name={icon} size={17} />
            {title}
          </button>
        ),
      )}
    </div>
  )
}
