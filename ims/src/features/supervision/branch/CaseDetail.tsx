import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { openWaterHub } from '../../shared/water/hub'
import type { View } from '../operations'
import { useWorkspace } from '../stores/workspace'
import { branchChain, type ChainStep } from './chain'
import { dateLabel, type Case, type WaterRow } from './queue'
import { displayName } from '../../shared/display'

const labels = { done: '已完成', pending: '待办理', unknown: '缺少记录', current: '办理中', blocked: '待处理' }
const mass = (amount?: number) => amount == null ? '未登记' : amount + ' 吨'

const progressGroups = [
  ['入驻与环保审核', 0, 2],
  ['基本信息与合同', 2, 4],
  ['年度计划审批', 4, 5],
  ['收运申请', 5, 6],
  ['受理派车与司机接单', 6, 8],
  ['到场核量与现场影像', 8, 11],
  ['运输与整车接收', 11, 13],
  ['处理凭证与企业对账', 13, 16],
] as const

function compactSteps(steps: ChainStep[]) {
  return progressGroups.map(([title, start, end]) => {
    const group = steps.slice(start, end)
    const active = group.find(step => step.state === 'blocked' || step.state === 'current')
    const missing = group.find(step => step.state === 'unknown')
    const done = group.every(step => step.state === 'done')
    const anchor = active || missing || group.find(step => step.state === 'pending') || group[group.length - 1]
    const owners = [...new Set(group.map(step => step.owner).filter(Boolean))]
    return {
      ...anchor,
      title,
      state: active?.state || (missing ? 'unknown' : done ? 'done' : 'pending'),
      detail: active?.detail || missing?.detail || (done ? group[group.length - 1]?.detail : anchor?.detail) || '待前序环节完成',
      owner: active?.owner || owners.join('、'),
      id: active?.id || group.find(step => step.id)?.id,
      kind: active?.kind || group.find(step => step.kind)?.kind,
    }
  })
}

function Steps({ steps, item }: { steps: ChainStep[]; item: Case }) {
  const [picked, pick] = useState<number>()
  const compacted = compactSteps(steps)
  const first = compacted.findIndex(s => s.state === 'blocked' || s.state === 'current')
  const last = compacted.map(s => s.state).lastIndexOf('done')
  const cursor = picked ?? (first < 0 ? Math.max(last, 0) : first)
  const current = compacted[cursor]
  if (!current) return null
  const canOpen = current.id && current.id !== item.id && current.kind && current.kind !== 'registration'
  return <section className="br-journey">
    <header>
      <h4>全流程进度</h4>
      <span>已完成 <strong>{compacted.filter(s => s.state === 'done').length}</strong> / {compacted.length}</span>
      <div className="br-key"><i/>完成<i/>办理中<i/>待处理<i/>缺少记录</div>
    </header>
    <ol className="br-chain">
      {compacted.map((s, i) => <li key={s.title} data-state={s.state}>
        <button onClick={() => pick(i)} aria-pressed={i === cursor}
          aria-label={s.title + '，' + labels[s.state]} title={s.detail}>
          <span>{s.state === 'done' ? <Icon name="CheckCheck" size={15}/> : String(i + 1).padStart(2, '0')}</span>
          {s.title}
        </button>
      </li>)}
    </ol>
    <div className="br-step-info" aria-live="polite" data-state={current.state}>
      <div><strong>{current.title}</strong><em>{labels[current.state]}</em><span>{current.owner}</span>
        {picked !== undefined && <button onClick={() => pick(undefined)}>跟随进度</button>}
      </div>
      <p>{current.detail || '等待上一步完成'}</p>
      {canOpen && <button onClick={() => openWaterHub(current.kind!, current.id)}>
        关联原单 · {current.id}<Icon name="ArrowUpRight" size={14}/>
      </button>}
      {current.kind === 'registration' && <small>{current.id}</small>}
    </div>
  </section>
}

function Records({ item }: { item: Case }) {
  const row = item.record
  const events = 'name' in row ? [...(row.events || [])].reverse() : [
    ...(row.reviewedAt ? [{ time: row.reviewedAt, action: row.status, role: '审批员' }] : []),
    { time: row.submittedAt, action: row.kind, role: '申请人' },
  ]
  return <div className="br-records">
    {!events.length && <p>原单未记录流转事件，可查看单据详情核对。</p>}
    {events.map((event, i) => <article key={i}>
      <time>{dateLabel(event.time)}</time><strong>{event.action}</strong><span>{event.role}</span>
      {'note' in event && event.note && <p>{event.note}</p>}
    </article>)}
  </div>
}

function Facts({ item }: { item: Case }) {
  const row = item.record
  let pairs: [string, string | undefined][] = [['最近更新', dateLabel(item.date)]]
  if ('name' in row) {
    if (row.kind === 'pickup') {
      pairs = [['废水类别', row.waterType], ['接收单位', displayName(row.destination) as string], ['申请量', mass(row.amount)]]
      const measured = row.collected ?? row.verifiedAmount
      if (measured != null) pairs.push(['本站实测量', mass(measured)])
      if (row.tripNo) pairs.push(['车次号', row.tripNo])
      if (row.received != null) pairs.push([row.tripNo ? '整车实收量' : '接收量', mass(row.received)])
      if (row.disposed != null) pairs.push(['处理量', mass(row.disposed)])
      if (row.billingAmount != null) pairs.push(['本站对账量', mass(row.billingAmount)])
    } else {
      if (row.parent) pairs.push(['上游单号', row.parent])
      if (row.destination) pairs.push(['接收单位', displayName(row.destination) as string])
      if (row.year) pairs.push(['计划年度', String(row.year)])
    }
  } else {
    pairs = [['申请时间', dateLabel(row.submittedAt)]]
    if (row.reviewedAt) pairs.push(['审核时间', dateLabel(row.reviewedAt)])
  }
  return <dl className="br-facts">{pairs.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '未登记'}</dd></div>)}</dl>
}

function PickupLinks({ row }: { row: WaterRow }) {
  return <div className="br-proofs">
    <span>{[row.plate, row.driver, row.receiveId, row.receipt, row.billing].filter(Boolean).join(' · ')}</span>
    {row.evidence && <button onClick={() => openWaterHub('evidence', row.id)}>核对证据<Icon name="ArrowUpRight" size={14}/></button>}
  </div>
}

type Props = View & { item: Case; registrations: Parameters<typeof branchChain>[2] }
export function CaseDetail({ item, context: c, registrations }: Props) {
  const [history, showHistory] = useState(false)
  const pending = useWorkspace(s => s.pending)
  const steps = branchChain(item.record, c.data.dossiers, registrations)
  const row = item.record
  const approved = item.kind === 'registration' && !item.mine
  const settled = row.kind === 'pickup' && row.billing === '已确认'
  const task = settled ? '企业已确认对账' : item.mine ? item.task :
    [item.owner, item.task].filter(Boolean).join(' · ') || item.status
  return <section className="br-detail" data-id={item.id}>
    <header>
      <div><span>{item.title}</span><code>{item.id}</code><em>{item.status}</em></div>
      <h3>{displayName(item.company)}</h3>
    </header>
    <div className="br-next" data-mine={item.mine}>
      <Icon name={item.mine ? 'ClipboardCheck' : 'Route'} size={23}/>
      <div><small>{item.mine ? '待我办理' : item.task ? '当前办理岗位' : '单据状态'}{item.due && ' · ' + item.due}</small>
        <strong>{task}</strong></div>
      <button className="br-handle" disabled={pending} onClick={() => approved ?
        c.go('companies/' + encodeURIComponent('companyId' in row ? row.companyId || '' : '')) : openWaterHub(item.kind, item.id)}>
        {item.mine ? '进入办理' : approved ? '企业档案' : '查看单据'}<Icon name="ArrowRight" size={16}/>
      </button>
    </div>
    <Facts item={item}/>
    {row.kind === 'pickup' && <PickupLinks row={row}/>}
    <div className="br-switch">
      {steps.length > 0 && <button aria-pressed={!history} onClick={() => showHistory(false)}>环节追踪</button>}
      <button aria-pressed={history || !steps.length} onClick={() => showHistory(true)}>流转记录</button>
      {row.kind === 'pickup' && row.batchNo && <span title={row.batchNo}>{row.batchNo}</span>}
    </div>
    {history || !steps.length ? <Records item={item}/> : <Steps steps={steps} item={item}/>}
  </section>
}
