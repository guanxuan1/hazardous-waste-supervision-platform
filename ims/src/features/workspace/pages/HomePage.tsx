import { useWorkspace } from '../../supervision/stores/workspace'
import type { View } from '../../supervision/operations'
import { inZone } from '../../analysis/metrics'
import { CollectionMap } from '../../analysis/components/CollectionMap'
import { Metrics } from '../../analysis/components/Metrics'
import { TodoPanel } from '../components/TodoPanel'
import { AlertPanel } from '../components/AlertPanel'

export default function HomePage({ context: c }: View) {
  const { zone, date } = useWorkspace((s) => s.scope)
  const alerts = c.data.alerts.filter((r) => inZone(r, zone) && r.date === date)
  const batches = c.data.batches.filter((r) => inZone(r, zone) && r.date === date)
  return (
    <div className="stack">
      <Metrics context={c} />
      <div className="double">
        <CollectionMap context={c} />
        <TodoPanel context={c} batches={batches} alerts={alerts} />
      </div>
      <AlertPanel context={c} alerts={alerts} />
    </div>
  )
}
