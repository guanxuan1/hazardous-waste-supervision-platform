import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { Refresh } from '../../../layouts/components/ScopeControls'
import { businessEnd, canVisit } from '../../../router/audience'
import { openWaterHub } from '../../shared/water/hub'
import { waterKinds } from '../../shared/water/sections'
import type { View } from '../../supervision/operations'
import { useRegistrationQueue } from '../useRegistrationQueue'
import { workQueue } from '../work-queue'
import './workbench.css'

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
    [row.id, row.reference, row.title, row.company, row.next, row.status].join(' ').toLowerCase().includes(term))
  const groups = [...new Set(tasks.map(row => row.group))]
  const active = groups.find(group => group === filter) || ''
  const rows = active ? matches.filter(row => row.group === active) : matches
  const pages = Math.ceil(rows.length / pageSize)
  const index = Math.max(0, Math.min(page, pages - 1))
  const personal = !!c.current && c.role !== '运维员'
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
        <input type="search" aria-label="搜索待办" value={query} placeholder="单号、车次、企业或事项"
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
          <span className="wb-code">{row.id}{row.reference && <small>{row.reference}</small>}</span>
          <span>{row.title}<small>{row.legacyPickup ? '历史补录' : row.group}</small></span>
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
  const jurisdiction = c.demoJurisdiction || c.current?.zone
  const organization = c.actorScope || (c.current ? c.actorName : '演示数据')
  if (end === '未授权') return <p role="status">当前账号没有业务权限，请联系管理员核对岗位。</p>
  return <div className="workbench" data-end={end}>
    <header className="wb-account">
      <h1>{c.role === '驾驶员' ? '我的任务' : end === '环境分局端' ? '审批待办' : end === '产业中心端' ? '我的待办' : '业务待办'}</h1>
      <strong>{organization}</strong>
      <span>{c.current ? [jurisdiction !== organization && jurisdiction, c.role].filter(Boolean).join(' · ') : '访客只读'}</span>
      <div>
        {c.current && c.role === '审批员' && <button type="button" data-water-action="registration"
          onClick={() => openWaterHub('registration')}>入驻审核</button>}
        {waterKinds(actor).length > 0 && <button type="button" data-water-action="inbox"
          onClick={() => openWaterHub('inbox')}>{c.role === '企业经办人' ? '我的废水台账' : '废水收件箱'}</button>}
        {c.role === '企业经办人' && canVisit(actor, 'water/pickup') &&
          <a href="#water/pickup"><Icon name="Plus" size={16} />发起收运申请</a>}
        <Refresh />
      </div>
    </header>
    <Queue context={c} />

  </div>
}
