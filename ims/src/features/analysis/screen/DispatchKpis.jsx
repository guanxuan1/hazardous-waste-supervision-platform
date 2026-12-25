import { Icon } from '../../../components/icons/Icon'

export function CockpitSummary({ items, model, current, openWater }) {
  const { awaitingAcceptance, zone } = model
  const role = current?.role
  const driver = role === '驾驶员'
  const operator = role === '处置员'
  const personal = driver || operator || (role === '调度员' && current.companyId)
  const queue = personal ? model.tickets.filter(row => row.mine) : awaitingAcceptance
  const next = queue[0]
  const label = driver ? '我的收水' : operator ? '收水办理' : '拉水申请'
  const action = personal ? next?.taskLabel || '查看任务' : '受理调度'
  return (
    <div className="dw-cockpit-summary">
      <DispatchKpis items={items} />
      <nav className="dw-water-actions" aria-label="废水收运">
        <button
          className="dw-water-pickup"
          onClick={() => personal ? openWater('inbox', undefined, 'pickup') : openWater('pickup')}
          aria-haspopup="dialog"
          title={(zone || '全部园区') + (personal ? ' · 本人待办的收水联单' : ' · 已提交处理中心，等待回复或派车的拉水申请')}
        >
          <span><Icon name="Droplets" size={15} />{label}</span>
          <span>{personal ? '待办' : '待受理'} <b>{queue.length}</b> 单</span>
        </button>
        <button
          className="dw-water-dispatch"
          onClick={() => openWater('pickup', next?.id)}
          aria-haspopup="dialog"
          title={next ? action + ' · ' + next.id + ' · ' + next.company : '当前无待办，查看拉水申请列表'}
        >
          {action.length > 5 ? '去办理' : action} <Icon name="ArrowRight" size={13} />
        </button>
        <button className="dw-water-manifest" onClick={() => openWater('manifest')} aria-haspopup="dialog">
          <Icon name="FileCheck2" size={13} /> 查看联单
        </button>
      </nav>
    </div>
  )
}

export function DispatchKpis({ items }) {
  return (
    <section className="ds-kpis" aria-label="调度指标">
      {items.map(({ label, icon, value, unit, note, color = 'aqua', onClick, active }) => {
        const Card = onClick ? 'button' : 'div'
        return (
          <Card
            key={label}
            className={'dw-stat ' + color}
            onClick={onClick}
            aria-pressed={active}
            title={typeof note === 'string' ? label + ' · ' + note : label}
          >
            <span className="ds-stat-icon">
              <Icon name={icon} size={18} />
            </span>
            <span className="ds-stat-body">
              <span>{label}</span>
              <strong>
                {value}
                <small>{unit}</small>
              </strong>
              <em>{note}</em>
            </span>
          </Card>
        )
      })}
    </section>
  )
}
