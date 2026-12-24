import { Icon } from '../../../components/icons/Icon'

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
