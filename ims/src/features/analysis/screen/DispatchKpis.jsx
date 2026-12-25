import { Icon } from '../../../components/icons/Icon'

export function CockpitSummary({ items, model, openWater }) {
  const { awaitingAcceptance, zone } = model
  const next = awaitingAcceptance[0]
  return (
    <div className="dw-cockpit-summary">
      <DispatchKpis items={items} />
      <nav className="dw-water-actions" aria-label="废水收运">
        <button
          className="dw-water-pickup"
          onClick={() => openWater('pickup')}
          aria-haspopup="dialog"
          title={(zone || '全部园区') + ' · 已提交处理中心，等待回复或派车的拉水申请'}
        >
          <span><Icon name="Droplets" size={15} />拉水申请</span>
          <span>待受理 <b>{awaitingAcceptance.length}</b> 单</span>
        </button>
        <button
          className="dw-water-dispatch"
          onClick={() => openWater('pickup', next?.id)}
          aria-haspopup="dialog"
          title={next ? '先查看最早提交的申请 · ' + next.id + ' · ' + next.company : '当前无待受理申请，查看拉水申请列表'}
        >
          受理调度 <Icon name="ArrowRight" size={13} />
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
