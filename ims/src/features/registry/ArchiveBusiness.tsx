import { Icon } from '../../components/icons/Icon'
import { openWaterHub } from '../shared/water/hub'
import { useWorkspace } from '../supervision/stores/workspace'
import './archive-business.css'
import { canVisit } from '../../router/audience'

const entries = [
  ['filing', '入驻与报备', 'Building2'],

  ['agreement', '合同管理', 'FileCheck2'],
  ['registration', '入驻审核', 'ShieldCheck'],
] as const

export function ArchiveBusiness() {
  const current = useWorkspace(state => state.current)
  const role = current?.role
  const canReview = role === '审批员'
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
