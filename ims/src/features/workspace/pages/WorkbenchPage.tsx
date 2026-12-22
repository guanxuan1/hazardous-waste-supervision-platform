import { useState, type ReactNode } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { delta, fmt } from '../../../components/operations/ui.js'
import { stages } from '../../logistics/domain/stages.js'
import type { View } from '../../supervision/operations'
import './workbench.css'

const weights = [
  ['申报', 'amount'],
  ['交接', 'handover'],
  ['签收', 'received'],
  ['处置', 'disposed'],
] as const

const dispatchStages = [
  ['待派车', 'cockpit/screen?view=routes&metric=待派车'],
  ['已派车', 'cockpit/screen?view=handover&metric=已派车'],
  ['在途', 'cockpit/screen?view=tracking'],
  ['已签收', 'disposal'],
] as const

function BusinessCard({
  title,
  tone,
  icon,
  children,
  actions,
}: {
  title: string
  tone: string
  icon: string
  children: ReactNode
  actions: ReactNode
}) {
  return (
    <section className="workbench-card" data-tone={tone}>
      <header>
        <span className="workbench-icon">
          <Icon name={icon} size={21} />
        </span>
        <h2>{title}</h2>
      </header>
      <div className="workbench-card-body">{children}</div>
      <footer>{actions}</footer>
    </section>
  )
}

function Entry({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a className="workbench-entry" href={'#' + to}>
      {children}
      <Icon name="ArrowUpRight" size={15} />
    </a>
  )
}

export default function WorkbenchPage({ context }: View) {
  const { alerts, batches } = context.data
  const [search, setSearch] = useState('')
  const [selection, setSelection] = useState(context.pageId)
  const query = search.trim().toLowerCase()
  const ordered = [...batches].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  const matches = ordered.filter((batch) =>
    [batch.id, batch.company, batch.site, batch.manifest, batch.receipt].some((value) =>
      (value ?? '').toLowerCase().includes(query),
    ),
  )
  const batch = matches.find((row) => row.id === selection) ?? matches[0]
  const gap = batch ? delta(batch) : null
  const openAlerts = alerts.filter((alert) => alert.status !== '已办结')
  const caseForBatch = batch && openAlerts.find((alert) => alert.batch === batch.id)
  const stageCounts = dispatchStages.map(([stage]) => batches.filter((row) => row.status === stage).length)
  const peak = Math.max(...stageCounts, 1)
  const amountMax = Math.max(batch?.handover ?? 0, batch?.received ?? 0, 0.001)
  const canFollow = batch && stages.slice(1).includes(batch.status)
  const measureStatus = gap == null ? '待计量' : gap === 0 ? '数量一致' : '存在偏差'
  const trace = batch ? 'trace/' + batch.id : 'traceability'

  return (
    <div className="workbench">
      <section className="workbench-focus" aria-labelledby="workbench-focus-title">
        <div className="workbench-focus-info">
          <div className="workbench-label" id="workbench-focus-title">
            当前批次
          </div>
          <div className="workbench-batch-heading">
            <strong>{batch?.id ?? '暂无批次'}</strong>
            {batch && <span className="workbench-status">{batch.status}</span>}
          </div>
          <div className="workbench-label">
            {batch
              ? [batch.company, batch.site].filter(Boolean).join(' · ')
              : '选择批次后可查看溯源与计量记录'}
          </div>
        </div>
        <div className="workbench-focus-controls">
          <label>
            <span>查询批次</span>
            <span className="workbench-search">
              <Icon name="Search" size={17} />
              <input
                type="search"
                value={search}
                placeholder="企业、批次、联单或回执"
                onChange={(event) => setSearch(event.target.value)}
              />
            </span>
          </label>
          <label>
            <span>选择记录</span>
            <select
              value={batch?.id ?? ''}
              disabled={!batch}
              onChange={(event) => setSelection(event.target.value)}
            >
              {matches.length === 0 && (
                <option value="">{search.trim() ? '没有匹配的批次' : '暂无可见批次'}</option>
              )}
              {matches.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.id} · {row.company}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <div className="workbench-grid">
        <BusinessCard
          title="溯源"
          tone="green"
          icon="ScanLine"
          actions={
            <>
              <Entry to={trace}>打开批次追踪</Entry>
              {batch && (
                <button type="button" onClick={() => context.detail(batch.id)}>
                  证据与单据
                </button>
              )}
            </>
          }
        >
          <p className="workbench-label">当前批次流转</p>
          <ol className="workbench-timeline">
            {weights.map(([label, key]) => {
              const value = batch?.[key]
              return (
                <li key={key} data-recorded={value != null}>
                  <span className="workbench-node">
                    {value != null && <Icon name="CheckCheck" size={15} />}
                  </span>
                  <strong>{label}</strong>
                  <small>{value == null ? '待登记' : fmt(value) + ' 吨'}</small>
                </li>
              )
            })}
          </ol>
          <dl className="workbench-docs">
            <div>
              <dt>电子联单</dt>
              <dd>{batch?.manifest || '未登记'}</dd>
            </div>
            <div>
              <dt>处置回执</dt>
              <dd>{batch?.receipt || '未登记'}</dd>
            </div>
          </dl>
        </BusinessCard>

        <BusinessCard
          title="智能调度"
          tone="blue"
          icon="Truck"
          actions={
            <>
              <Entry to={canFollow ? 'cockpit/screen?id=' + encodeURIComponent(batch.id) : 'cockpit/screen'}>
                {canFollow ? '打开本批次调度' : '进入调度大屏'}
              </Entry>
              <a href="#cockpit/screen?view=tasks">任务看板</a>
            </>
          }
        >
          <p className="workbench-label">当前可见任务 · 按状态分布</p>
          <ul className="workbench-dispatch">
            {dispatchStages.map(([label, target], index) => (
              <li key={label}>
                <a href={'#' + target}>
                  <span>{label}</span>
                  <span className="workbench-track" aria-hidden="true">
                    <i style={{ width: (stageCounts[index] / peak) * 100 + '%' }} />
                  </span>
                  <strong>{stageCounts[index]}</strong>
                </a>
              </li>
            ))}
          </ul>
        </BusinessCard>

        <BusinessCard
          title="校验"
          tone="amber"
          icon="ShieldCheck"
          actions={
            <>
              <Entry to="cross">计量校验台</Entry>
              {caseForBatch ? (
                <button type="button" onClick={() => context.alert(caseForBatch)}>
                  打开关联工单
                </button>
              ) : (
                <a href="#review/open">核查工单</a>
              )}
            </>
          }
        >
          <div className="workbench-check-result">
            <span className="workbench-label">本批交接 − 签收</span>
            <strong>{gap == null ? '—' : fmt(gap) + ' 吨'}</strong>
            <span className="workbench-status" data-gap={gap != null && gap !== 0}>
              {measureStatus}
            </span>
          </div>
          <ul className="workbench-measure">
            {(
              [
                ['交接', batch?.handover],
                ['签收', batch?.received],
              ] as const
            ).map(([label, value]) => (
              <li key={label}>
                <span>{label}</span>
                <span className="workbench-track" aria-hidden="true">
                  <i style={{ width: ((value ?? 0) / amountMax) * 100 + '%' }} />
                </span>
                <strong>{value == null ? '待登记' : fmt(value) + ' 吨'}</strong>
              </li>
            ))}
          </ul>
        </BusinessCard>
      </div>

      <section className="workbench-queues" aria-label="业务待办">
        <a href="#approval?metric=待审批">
          <Icon name="ClipboardList" size={19} />
          <span>待审批申报</span>
          <strong>{batches.filter((row) => row.status === '待审批').length}</strong>
          <Icon name="ChevronRight" size={16} />
        </a>
        <a href="#cockpit/screen?view=routes&metric=待派车">
          <Icon name="Route" size={19} />
          <span>待派车任务</span>
          <strong>{stageCounts[0]}</strong>
          <Icon name="ChevronRight" size={16} />
        </a>
        <a href="#review/open">
          <Icon name="ShieldAlert" size={19} />
          <span>未办结工单</span>
          <strong>{openAlerts.length}</strong>
          <Icon name="ChevronRight" size={16} />
        </a>
      </section>
    </div>
  )
}
