import { Icon } from '../../components/icons/Icon'
import { useWorkspace } from '../../features/supervision/stores/workspace'
import type { Operations } from '../../features/supervision/operations'
export function Refresh() {
  const { loading, pending, load } = useWorkspace()
  return (
    <button
      className="btn lime"
      aria-label={loading ? '更新中' : '刷新'}
      onClick={load}
      disabled={loading || pending}
    >
      <Icon name="RefreshCw" size={16} />
      {loading ? '更新中' : '刷新'}
    </button>
  )
}
export function ScopeControls({ context: c }: { context: Operations }) {
  const { scope, filter } = useWorkspace()
  const zones = [...new Set(c.data.companies.map((item) => item.zone))]
  return (
    <div className="scope flex">
      {!c.demoJurisdiction && <label>
        <Icon name="MapPin" size={16} />
        <select
          aria-label="筛选辖区"
          name="zone"
          value={scope.zone}
          onChange={(e) => filter({ zone: e.currentTarget.value })}
        >
          <option value="">全部辖区</option>
          {zones.map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
      </label>}
      <label>
        <select
          name="span"
          value={scope.span}
          aria-label="统计周期"
          onChange={(e) => filter({ span: Number(e.currentTarget.value) })}
        >
          {[1, 7, 14, 30].map((n) => (
            <option key={n} value={n}>
              {n === 1 ? '单日' : '近 ' + n + ' 日'}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="date"
          name="date"
          value={scope.date}
          aria-label="统计截止日"
          min="2026-01-01"
          max={c.today}
          required
          onChange={(e) => {
            if (e.currentTarget.reportValidity()) filter({ date: e.currentTarget.value })
          }}
        />
      </label>
      <Refresh />
    </div>
  )
}
