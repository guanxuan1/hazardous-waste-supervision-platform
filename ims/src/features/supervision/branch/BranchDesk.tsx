import { useMemo, useRef, useState } from 'react'
import { Refresh } from '../../../layouts/components/ScopeControls'
import { Icon } from '../../../components/icons/Icon'
import { openWaterHub } from '../../shared/water/hub'
import { waterKinds } from '../../shared/water/sections'
import { useRegistrationQueue } from '../../workspace/useRegistrationQueue'
import type { View } from '../operations'
import { useWorkspace } from '../stores/workspace'
import { CaseDetail } from './CaseDetail'
import { cases, dateLabel, filters, matches, type Filter } from './queue'
import './branch-desk.css'

const shortcuts = [
  ['filing', '准入审核', 'Building2'],
  ['change', '变更审核', 'PencilLine'], ['closure', '注销审核', 'Building2'],
  ['agreement', '转移合同', 'FileCheck2'], ['annual', '计划审批', 'CalendarDays'],
  ['pickup', '收运核查', 'ScanLine'], ['manifest', '收水联单', 'ClipboardList'],
]
const bureauFormUrl = '/ims/assets/templates/bureau-water-form.xlsx'
const badges: [Filter, string, string][] = [
  ['mine', '待我办理', 'ClipboardCheck'], ['late', '超时事项', 'TriangleAlert'],
  ['pickup', '收运申请', 'Droplets'], ['done', '已对账', 'CheckCheck'],
]
const tabs: Filter[] = ['all', 'mine', 'pending', 'late']
const size = 6

export function BranchDesk({ context: c, onRisk }: View & { onRisk: () => void }) {
  const intake = useRegistrationQueue()
  const pending = useWorkspace(s => s.pending)
  const [query, search] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [type, setType] = useState('')
  const [selected, select] = useState('')
  const [page, turn] = useState(0)
  const details = useRef<HTMLDivElement>(null)
  const registrations = useMemo(() => {
    const approved = c.data.companies.flatMap(org => org.registration ? [org.registration] : [])
    const known = new Set(approved.map(r => r.id))
    return [...approved, ...intake.rows.filter(r => !known.has(r.id))]
  }, [c.data.companies, intake.rows])
  const kinds = useMemo(() => waterKinds(c.current), [c.current])
  const all = useMemo(() => cases(c.data.dossiers, registrations)
    .filter(r => r.kind === 'registration' || kinds.includes(r.kind)), [c.data.dossiers, registrations, kinds])
  const results = all.filter(r => filters[filter].test(r) && (!type || type === r.kind) && matches(r, query))
  const pages = Math.max(1, Math.ceil(results.length / size))
  const index = results.findIndex(r => r.id === selected)
  const position = index >= 0 ? Math.floor(index / size) : Math.min(page, pages - 1)
  const visible = results.slice(position * size, (position + 1) * size)
  const active = index >= 0 ? results[index] : visible[0]
  const labels = new Map(all.map(r => [r.kind, r.kind === 'registration' ? '入驻审核' : r.kind === 'pickup' ? '收运申请' : r.title]))
  const reset = (n = 0) => { select(''); turn(n) }
  function choose(f: Filter) {
    setFilter(f)
    setType('')
    search('')
    reset()
  }
  function focusRow(id: string) {
    select(id)
    if (matchMedia('(max-width: 900px)').matches) {
      requestAnimationFrame(() => {
        details.current?.focus({ preventScroll: true })
        details.current?.scrollIntoView({ block: 'start' })
      })
    }
  }
  const counts = (key: Filter) => all.filter(filters[key].test).length
  const risks = c.data.alerts.filter(a => a.status !== '已办结').length
  return <section className="branch-desk" aria-label="环境局工作台">
    <header className="br-hero">
      <div className="br-heading">
        <div><Icon name="ShieldCheck" size={16}/>环境局端<i/>{c.demoJurisdiction || c.current.zone}<i/>{c.role}</div>
        <h1>零散废水监管</h1>
        <span>业务日 {c.today}　·　辖区企业 {c.data.companies.length} 家</span>
      </div>
      <div className="br-metrics">
        {badges.map(([key, title, icon]) => <button key={key} type="button" aria-pressed={filter === key}
          onClick={() => choose(filter === key ? 'all' : key)}>
          <span><Icon name={icon} size={17}/>{title}</span>
          <strong>{counts(key)}</strong><small>{key === 'mine' || key === 'late' ? '项' : '单'}</small>
        </button>)}
      </div>
    </header>
    <div className="br-links" role="group" aria-label="环境局业务入口">
      {intake.allowed && <button className="sv-water-registration" disabled={pending}
        onClick={() => openWaterHub('registration')}><Icon name="BadgeCheck" size={17} />入驻审核</button>}
      <button onClick={onRisk} className="br-risk"><Icon name="ShieldAlert" size={17}/>风险与校验<b>{risks}</b></button>
      <a className="br-form-link" href={bureauFormUrl} download="环保局端零散工业废水字段表单.xlsx">
        <Icon name="Download" size={17}/>字段表单
      </a>
      <details onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
      }} onKeyDown={e => {
        if (e.key === 'Escape') {
          e.currentTarget.open = false
          e.currentTarget.querySelector('summary')?.focus()
        }
      }}>
        <summary>更多业务<Icon name="ChevronDown" size={14} /></summary>
        <div>
          {shortcuts.filter(([kind]) => kinds.includes(kind)).map(([kind, title, icon]) =>
            <button key={kind} disabled={pending} onClick={event => {
              const disclosure = event.currentTarget.closest('details')!
              disclosure.open = false
              disclosure.querySelector('summary')?.focus()
              openWaterHub(kind)
            }}><Icon name={icon} size={17}/>{title}</button>)}
        </div>
      </details>
      <Refresh />
    </div>
    {intake.error && <div role="alert">{intake.error} <button onClick={intake.reload}>重新加载入驻申请</button></div>}
    <div className="br-body">
      <section className="br-list" aria-label="辖区业务">
        <header><h3>辖区业务<small>{results.length}</small></h3></header>
        <div className="br-options">
          <label><Icon name="Search" size={16}/><input type="search" aria-label="搜索企业或单号" placeholder="搜索企业或单号"
            value={query} onChange={e => { search(e.target.value); reset() }}/></label>
          <select aria-label="业务类型" value={type} onChange={e => { setType(e.target.value); reset() }}>
            <option value="">全部类型</option>
            {[...labels].map(([key,title]) => <option key={key} value={key}>{title}</option>)}
          </select>
        </div>
        <div className="br-tabs">
          {(tabs.includes(filter) ? tabs : [...tabs, filter]).map(key => <button key={key} aria-pressed={filter === key}
            onClick={() => { setFilter(key); reset() }}>{filters[key].title}</button>)}
        </div>
        <div className="br-cases">
          {visible.map(r => <button className="br-row" data-id={r.id} key={r.id} aria-pressed={active?.id === r.id}
            onClick={() => focusRow(r.id)}>
            <span><strong>{r.company}</strong><em data-tone={r.late ? 'late' : r.mine ? 'mine' : r.task ? 'doing' : ''}>
              {r.late && '超时 · '}{r.mine ? r.task : r.status}</em></span>
            <span><b>{r.title}</b><code>{r.id}</code><time>{dateLabel(r.date).slice(5,10)}</time></span>
          </button>)}
          {!active && <div className="br-empty">没有符合条件的事项<button onClick={() => choose('all')}>查看全部</button></div>}
        </div>
        {pages > 1 && <footer><div>
          <button aria-label="上一页" disabled={!position} onClick={() => reset(position - 1)}>‹</button>
          {position + 1} / {pages}
          <button aria-label="下一页" disabled={position + 1 >= pages} onClick={() => reset(position + 1)}>›</button>
        </div></footer>}
      </section>
      <div ref={details} className="br-side" tabIndex={-1}>
        <button className="br-to-list" onClick={() => {
          const list = details.current?.parentElement?.querySelector('.br-list')
          const target = list?.querySelector<HTMLElement>('.br-row[aria-pressed=true]') || list?.querySelector('input')
          target?.focus({ preventScroll: true })
          target?.scrollIntoView({ block: 'center' })
        }}>↑ 返回业务列表</button>
        {active ? <CaseDetail key={active.id} context={c} item={active} registrations={registrations} /> :
          <div className="br-empty"><Icon name="ClipboardList" size={32}/>选择辖区业务查看原单和办理进度</div>}
      </div>
    </div>
  </section>
}
