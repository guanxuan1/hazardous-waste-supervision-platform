import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { devices } from '../registry/resources/devices.js'
import { companies } from '../registry/resources/companies.js'
import { sites } from '../registry/resources/sites.js'
import { canEdit, editRecord, removeRecord } from '../registry/record-actions.js'
import type { Operations } from '../supervision/operations'
import type { Row } from '../supervision/api/supervision.api'
import { interfaces, logs, messages, models, reports, rules, users } from './resources.js'
import { countStatus, type Stage } from './overview'
import { SampleChart } from './Charts'
import type { Application } from '../workspace/water-tasks'
import { openWaterHub } from '../shared/water/hub'

export const services = [
  ['messages', '政企协同'],
  ['reports', '数据报送'],
  ['devices', '设备运维'],
  ['interfaces', '接口管理'],
  ['models', '模型管理'],
  ['rules', '校验规则'],
  ['users', '用户权限'],
  ['logs', '审计日志'],
] as const
const fields = (entries: Record<string, string>) =>
  Object.entries(entries).map(([key, label]) => ({ key, label }))
const records = {
  messages,
  reports,
  devices,
  interfaces,
  models,
  rules,
  users,
  logs,
  companies,
  sites,
  dossiers: {
    title: '废水申请',
    fields: fields({
      company: '申请企业',
      destination: '处理中心',
      reference: '业务编号',
      taskRole: '办理岗位',
      taskLabel: '下一步',
      dueDay: '反馈期限',
      transferDueDay: '转运期限',
      manifestNo: '联单号',
      receipt: '处理回执',
      billing: '对账状态',
    }),
  },
  batches: {
    title: '批次',
    fields: fields({
      company: '产废企业',
      site: '产废点',
      waste: '废物类别',
      amount: '申报量 (吨)',
      handover: '交接量 (吨)',
      received: '接收量 (吨)',
      disposed: '处置量 (吨)',
      destination: '处置去向',
      manifest: '联单编号',
    }),
  },
  alerts: {
    title: '预警',
    fields: fields({
      company: '所属单位',
      level: '风险等级',
      reason: '预警原因',
      source: '来源编号',
      batch: '关联批次',
      owner: '负责人',
    }),
  },
}
const notes: Partial<Record<keyof typeof records, string>> = {
  users: '岗位账号由演示管理员维护',
  logs: '审计日志只读',
  reports: '本机模拟报送',
  interfaces: '仅登记接口信息，请勿填写凭证',
  models: '仅登记模型信息',
  devices: '设备读数为模拟数据',
  sites: '模拟监测数据',
  dossiers: '按申请记录日期统计，时限按演示工作日计算',
}
export type Selection = {
  key: keyof typeof records
  title: string
  status?: string
  id?: string
  group?: 'company' | 'waste'
  stage?: Stage
  value?: string
  queue?: 'pending' | 'late'
}
type DetailRow = Row & {
  events?: { time: string; action?: string; role?: string; note?: string }[]
  samples?: { time: string; level: number; water: number }[]
}
type Props = {
  selection: Selection
  rows: DetailRow[]
  context: Operations
  onClose: () => void
  scope: string
}
function read(row: Row, key: string) {
  const value: unknown = Reflect.get(row, key)
  return value == null || value === '' ? '—' : String(value)
}
export function Records({ selection, rows, context, onClose, scope }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState(selection.status ?? '')
  const key = selection.key
  const record = records[key]
  const editable = canEdit(record, context)
  const canRemove = editable && context.role === '演示管理员'
  const statuses = [...new Set(rows.map((row) => row.status).filter(Boolean))]
  const columns: { key: string; label: string }[] = record.fields
  const filtered = rows.filter(
    (row) =>
      (!status || row.status === status) &&
      ['id', 'name', 'zone', ...columns.map((c) => c.key)].some((k) =>
        read(row, k).toLowerCase().includes(query.trim().toLowerCase()),
      ),
  )
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className="pm-drawer"
      ref={ref}
      aria-label={selection.title}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="pm-sheet">
        <header>
          <strong>{selection.id ? record.title + '详情' : selection.title}</strong>
          <button onClick={onClose} aria-label="关闭明细">
            <Icon name="X" />
          </button>
        </header>
        <p>
          {scope}
          {notes[key] && ' · ' + notes[key]}
        </p>
        {!selection.id && (
          <>
            <div className="pm-search">
              <Icon name="Search" size={16} />
              <input
                type="search"
                aria-label="搜索记录"
                placeholder="搜索名称、编号或关联信息"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {editable && (
                <button onClick={() => editRecord(record, {}, context)}>＋ 新增{record.title}</button>
              )}
            </div>
            <div className="pm-tabs">
              <button aria-pressed={!status} onClick={() => setStatus('')}>
                全部 {rows.length}
              </button>
              {statuses.map((s) => (
                <button key={s} aria-pressed={status === s} onClick={() => setStatus(s)}>
                  {s} {countStatus(rows, s)}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="pm-items">
          {!filtered.length && <p>{query || status ? '没有符合条件的记录' : '当前范围暂无可见记录'}</p>}
          {filtered.map((row) => (
            <details key={row.id} open={filtered.length === 1}>
              <summary>
                <div>
                  <b>{row.name || row.id}</b>
                  <small>
                    {row.id}　{row.zone}
                  </small>
                </div>
                <span data-status={row.status}>{row.status}</span>
                <Icon name="ChevronDown" size={16} />
              </summary>
              {selection.id && key === 'sites' && !!row.samples?.length && (
                <SampleChart samples={row.samples} />
              )}
              <dl>
                {[...columns, { key: 'date', label: '记录日期' }].map((field) => (
                  <div key={field.key}>
                    <dt>{field.label}</dt>
                    <dd>{read(row, field.key)}</dd>
                  </div>
                ))}
              </dl>
              {key==='dossiers'&&<button className="pm-source-link" onClick={() => {
                onClose()
                openWaterHub((row as Application).kind, row.id)
              }}>打开原单 →</button>}
              {(key === 'alerts' || key === 'batches' || key==='dossiers') && !!row.events?.length && (
                <ol className="pm-history" aria-label="处理流程">
                  {row.events.map((event, index) => (
                    <li key={index}>
                      <b>{event.action}</b> <small>{event.role}</small>
                      <time>{event.time}</time>
                      {event.note && <p>{event.note}</p>}
                    </li>
                  ))}
                </ol>
              )}
              {editable && (
                <footer>
                  {canRemove && (key !== 'users' || users.canDelete(row)) && (
                    <button onClick={() => removeRecord(record, row, context)}>删除</button>
                  )}
                  <button onClick={() => editRecord(record, row, context)}>编辑{record.title}</button>
                </footer>
              )}
            </details>
          ))}
        </div>
      </div>
    </dialog>
  )
}
