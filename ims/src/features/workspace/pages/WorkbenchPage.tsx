import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { businessEnd, canVisit } from '../../../router/audience'
import { openWaterHub } from '../../shared/water/hub'
import { waterKinds, waterTitle } from '../../shared/water/sections'
import type { View } from '../../supervision/operations'
import { BatchOverview } from '../BatchOverview'
import { useRegistrationQueue } from '../useRegistrationQueue'
import { workQueue } from '../work-queue'
import './workbench.css'

const routes: Record<string, [string, string][]> = {
  产废企业端: [['产废申报','approval'],['预约交接','batches'],['电子联单','manifests'],['批次追溯','traceability'],['证据核对','governance/gate'],['对账确认','governance/bills']],
  处置企业端: [['任务调度','cockpit/screen'],['司机任务','cockpit/screen?view=driver'],['现场交接','cockpit/screen?view=handover'],['末端接收','receive'],['登记处置','disposal'],['处置凭证','receipts'],['准入与补证','governance/gate'],['发起对账','governance/bills']],
  环境分局端: [['申报与审批','approval'],['辖区预警','alerts'],['核查复核','review'],['多源计量','cross'],['准入核查','governance/gate'],['处置待闭环','governance/open']],
  产业中心端: [['监管对象','wastes'],['规则矩阵','governance/matrix'],['准入核查','governance/gate'],['改派复盘','governance/decisions'],['运营验收','governance/metrics'],['运营对账','governance/bills']],
}

function Shortcuts({ context: c }: View) {
  const actor = c.current ?? c.role
  const end = businessEnd(actor)
  const water = waterKinds(actor)
  const links = (routes[end] || []).filter(([, path]) => canVisit(actor, path))
  return <div className="wb-shortcuts">
    {!!water.length && <nav aria-label="零散工业废水台账">
      <strong><Icon name="Droplets" size={17} />零散废水</strong>
      {water.map(kind => <button type="button" key={kind} data-water-action={kind}
        onClick={() => openWaterHub(kind)}>{waterTitle(actor, kind)}</button>)}
    </nav>}
    {!!links.length && <nav aria-label="常用业务">
      <strong><Icon name="ClipboardList" size={17} />常用业务</strong>
      {links.map(([title, path]) => <a key={path} href={'#' + path}>{title}</a>)}
    </nav>}
  </div>
}

const pageSize = 5

function Queue({ context: c }: View) {
  const registration = useRegistrationQueue()
  const actor = c.current ?? c.role
  const tasks = workQueue(c, registration.rows)
  const [filter, choose] = useState('')
  const [query, search] = useState('')
  const [page, turn] = useState(0)
  const term = query.trim().toLowerCase()
  const matches = tasks.filter(row =>
    [row.id, row.title, row.company, row.next, row.status].join(' ').toLowerCase().includes(term))
  const groups = [...new Set(tasks.map(row => row.group))]
  const active = groups.find(group => group === filter) || ''
  const rows = active ? matches.filter(row => row.group === active) : matches
  const pages = Math.ceil(rows.length / pageSize)
  const index = Math.max(0, Math.min(page, pages - 1))
  const personal = !!c.current && businessEnd(actor) !== '产业中心端'
  const enterprise = c.role === '企业经办人'
  const start = enterprise && !c.data.dossiers.some(row => 'kind' in row && row.kind === 'filing')

  return <section className="wb-queue" aria-label="业务待办">
    <header>
      <h2>{personal ? '待我办理' : '待跟进事项'} <b>{tasks.length}</b></h2>
      {!!groups.length && <nav aria-label="待办类型">
        {['', ...groups].map(key => <button type="button" key={key} aria-pressed={active === key}
          onClick={() => { choose(key); turn(0) }}>
          {key || '全部'} <b>{key ? matches.filter(row => row.group === key).length : matches.length}</b>
        </button>)}
      </nav>}
      <label className="wb-search">
        <Icon name="Search" size={16} />
        <input type="search" aria-label="搜索待办" value={query} placeholder="单号、企业、事项或状态"
          onChange={e => { search(e.target.value); turn(0) }} />
      </label>
    </header>
    {registration.error && <p role="alert">{registration.error} <button onClick={registration.reload}>重试加载入驻申请</button></p>}
    {!rows.length ? <div className="wb-blank" role="status">
      {term ? <>未找到符合条件的事项。<button onClick={() => search('')}>清除筛选</button></>
        : registration.loading ? '正在加载入驻申请…'
        : start ? <>暂无待办。首次办理零散废水业务，请先提交企业基本信息。<button onClick={() => openWaterHub('filing')}>填写基本信息 →</button></>
        : <>当前没有{personal ? '需要您办理' : '待跟进'}的事项。
          {waterKinds(actor).length > 0 && <button onClick={() => openWaterHub('inbox')}>查看废水台账 →</button>}</>}
    </div> : <>
      <div className="wb-line wb-label" aria-hidden="true">
        <span>业务编号</span><span>办理事项</span><span>关联单位</span><span>当前状态</span><span>下一步</span>
      </div>
      {rows.slice(index * pageSize, (index + 1) * pageSize).map(row =>
        <div key={row.id} className="wb-line" data-work-id={row.id}>
          <span className="wb-code">{row.id}</span>
          <span>{row.title}<small>{row.group}</small></span>
          <span>{row.company}</span>
          <span data-warn={!!row.warning}>{row.status}{row.warning && <small>{row.warning}</small>}</span>
          <button type="button" onClick={row.open} aria-label={row.next + ' · ' + row.id}>
            {row.next}<Icon name="ChevronRight" size={14} />
          </button>
        </div>)}
      {pages > 1 && <footer>
        <span aria-live="polite">共 {rows.length} 笔</span>
        <button disabled={!index} onClick={() => turn(index - 1)}>上一页</button>
        <span>{index + 1} / {pages}</span>
        <button disabled={index + 1 === pages} onClick={() => turn(index + 1)}>下一页</button>
      </footer>}
    </>}
  </section>
}

export default function WorkbenchPage({ context: c }: View) {
  const actor = c.current ?? c.role
  const end = businessEnd(actor)
  if (end === '未授权') return <p role="status">当前账号没有业务权限，请联系管理员核对岗位。</p>
  return <div className="workbench" data-end={end}>
    <div className="wb-account">
      <strong>{c.actorCompany || c.current?.zone || (c.current ? c.actorName : '演示数据')}</strong>
      <span>{c.current ? [c.current.zone !== c.actorCompany && c.current.zone, c.role].filter(Boolean).join(' · ') : '访客只读'}</span>
      <div>
        {c.current && (end === '环境分局端' || end === '产业中心端') && <button type="button" data-water-action="registration"
          disabled={!c.can('审批员')} title={c.can('审批员') ? '查看入驻申请' : '仅审批岗位可办理'}
          onClick={() => openWaterHub('registration')}>入驻审核</button>}
        {waterKinds(actor).length > 0 && <button type="button" data-water-action="inbox"
          onClick={() => openWaterHub('inbox')}>{c.role === '企业经办人' ? '我的废水台账' : '废水收件箱'}</button>}
        {c.current && canVisit(actor, 'messages') && <a href="#messages">业务消息</a>}
      </div>
    </div>
    <Shortcuts context={c} />
    <Queue context={c} />
    <BatchOverview context={c} />
  </div>
}
