import { Icon } from '../../../components/icons/Icon'
import { modal, esc, link } from '../../../components/operations/ui.js'
import type { ReportItem } from '../metrics'
export function ZoneOverview({ history }: { history: ReportItem[] }) {
  const batches = history.flatMap((item) => item.list)
  const alerts = history.flatMap((item) => item.issues)
  return (
    <section className="panel stack zone-overview">
      <h2>园区运行概况</h2>
      {Array.from(new Set(batches.map((b) => b.zone))).map((zone) => (
        <button
          key={zone}
          className="btn hit"
          onClick={() =>
            modal(
              zone,
              batches
                .filter((b) => b.zone === zone)
                .map((b) => link(esc(b.id) + '　' + esc(b.company), 'traceability/' + b.id, 'hit'))
                .join(''),
            )
          }
        >
          <span>{zone}</span>
          <span>
            <b>{batches.filter((b) => b.zone === zone).length}</b> 批
          </span>
          <span>
            <b>{alerts.filter((a) => a.zone === zone).length}</b> 条预警
          </span>
          <Icon name="ArrowUpRight" />
        </button>
      ))}
      <a className="btn primary" href="#dispatch/in-transit">
        查看在途任务
      </a>
    </section>
  )
}
