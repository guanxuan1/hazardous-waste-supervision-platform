import { useMemo, useRef, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { openWaterHub } from '../../shared/water/hub'
import { useRegistrationQueue } from '../../workspace/useRegistrationQueue'
import type { View } from '../operations'
import { useWorkspace } from '../stores/workspace'
import { CaseDetail } from './CaseDetail'
import { cases, dateLabel, filters, matches, type Filter } from './queue'
import './branch-desk.css'

const shortcuts = [
  ['registration', '入驻审核', 'BadgeCheck'], ['filing', '报备审核', 'Building2'],
  ['agreement', '合同查询', 'FileCheck2'], ['annual', '年度计划', 'CalendarDays'],
  ['pickup', '收水核查', 'ScanLine'], ['manifest', '联单查询', 'ClipboardList'],
  ['quality', '检测备案', 'Gauge'],
]
const badges: [Filter, string, string][] = [
  ['mine', '待我办理', 'ClipboardCheck'], ['late', '超时事项', 'TriangleAlert'],
  ['pickup', '拉水申请', 'Droplets'], ['done', '已确认对账', 'CheckCheck'],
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
  const all = useMemo(() => cases(c.data.dossiers, registrations), [c.data.dossiers, registrations])
  const results = all.filter(r => filters[filter].test(r) && (!type || type === r.kind) && matches(r, query))
  const pages = Math.max(1, Math.ceil(results.length / size))
  const index = results.findIndex(r => r.id === selected)
  const position = index >= 0 ? Math.floor(index / size) : Math.min(page, pages - 1)
  const visible = results.slice(position * size, (position + 1) * size)
  const active = index >= 0 ? results[index] : visible[0]
  const labels = new Map(all.map(r => [r.kind, r.kind === 'registration' ? '入驻审核' : r.title]))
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
  return <section className="branch-desk" aria-label="环境分局工作台">
    <header className="br-hero">
      <div className="br-heading">
        <div><Icon name="ShieldCheck" size={16}/>环境分局端<i/>{c.current.zone}<i/>{c.role}</div>
        <h2>零散废水监管</h2>
        <span>业务日 {c.today}　·　辖区企业 {c.data.companies.filter(r => r.type === '产废企业').length} 家</span>
      </div>
      <div className="br-metrics">
        {badges.map(([key, title, icon]) => <button key={key} type="button" aria-pressed={filter === key}
          onClick={() => choose(filter === key ? 'all' : key)}>
          <span><Icon name={icon} size={17}/>{title}</span>
          <strong>{counts(key)}</strong><small>{key === 'mine' || key === 'late' ? '项' : '单'}</small>
        </button>)}
      </div>
    </header>
    <nav className="br-links" aria-label="分局业务入口">
      {shortcuts.map(([kind, title, icon]) => <button key={kind}
        className={'sv-water-' + (kind === 'pickup' ? 'inspect' : kind)}
        disabled={pending || kind === 'registration' && !intake.allowed}
        title={kind === 'registration' && !intake.allowed ? '仅审批员可核验企业入驻' : title}
        onClick={() => openWaterHub(kind)}><Icon name={icon} size={17}/>{title}</button>)}
      <button onClick={onRisk} className="br-risk"><Icon name="ShieldAlert" size={17}/>风险与校验<b>{risks}</b></button>
    </nav>
    {intake.error && <div role="alert">{intake.error} <button onClick={intake.reload}>重新加载入驻申请</button></div>}
    <div className="br-body">
      <section className="br-list" aria-label="辖区业务">
        <header><h3>辖区业务<small>{results.length}</small></h3>
          <button className="sv-water-inbox" onClick={() => openWaterHub('inbox')}>废水收件箱<Icon name="ArrowUpRight" size={15}/></button>
        </header>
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
        <footer><span>共 {results.length} 条</span><div>
          <button aria-label="上一页" disabled={!position} onClick={() => reset(position - 1)}>‹</button>
          {position + 1} / {pages}
          <button aria-label="下一页" disabled={position + 1 >= pages} onClick={() => reset(position + 1)}>›</button>
        </div></footer>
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
