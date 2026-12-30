import { useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { csv } from '../../components/operations/download.js'
import { canVisit } from '../../router/audience'
import { openWaterHub } from '../shared/water/hub'
import { waterRecord } from '../shared/jurisdiction'
import { waterKinds, waterTitle } from '../shared/water/sections'
import type { View } from '../supervision/operations'
import { actionPath, applications, applicationTypes, deadline, latest, overdue, pendingTask, type Application } from './water-tasks'
import './water-inbox.css'

const pageSize = 8

export function WaterInbox({ context: c, initialKind = '' }: View & { initialKind?: string }) {
  const actor = c.current ?? c.role
  const kinds = waterKinds(actor).filter(k => Object.hasOwn(applicationTypes, k))
  const enterprise = c.role === '企业经办人'
  const supervisor = !c.current || c.can('运维员')
  const [filter, choose] = useState(!c.current ? '全部单据' : supervisor ? '待办理' : '待我办理')
  const [query, search] = useState('')
  const [kind, select] = useState(kinds.includes(initialKind) ? initialKind : '')
  const [page, turn] = useState(0)
  const groups: Record<string, (r: Application) => boolean> = {
    [supervisor ? '待办理' : '待我办理']: supervisor ? pendingTask : r => r.mine === true && pendingTask(r),
    ...(enterprise ? {
      '草稿': (r: Application) => r.status === '草稿' && !pendingTask(r),
      '待确认': (r: Application) => r.billing === '待企业确认',
    } : {}),
    '退回补正': r => r.status === '退回修改',
    '已撤回': r => Boolean(r.withdrawnAt) && r.status === '草稿',
    '已超时': overdue,
    '全部单据': () => true,
  }
  const active = Object.hasOwn(groups, filter) ? filter : Object.keys(groups)[0]
  const term = query.trim().toLowerCase()
  const base = applications(c.data.dossiers).map(row => waterRecord(c, row)).filter(r => kinds.includes(r.kind) && (!kind || r.kind === kind) &&
    [r.id, r.company, r.zone, r.status, r.destination, r.reference, r.tripNo, r.station, r.plate, r.manifestNo, r.receipt, r.billing, r.taskLabel]
      .join(' ').toLowerCase().includes(term))
  const rows = base.filter(groups[active]).sort((a,b) => Number(!!a.legacyPickup) - Number(!!b.legacyPickup) || Number(overdue(b)) - Number(overdue(a)) ||
    (latest(b)?.time || b.date).localeCompare(latest(a)?.time || a.date) || b.id.localeCompare(a.id))
  const pages = Math.ceil(rows.length / pageSize)
  const index = Math.max(0, Math.min(page, pages - 1))

  function download() {
    csv('废水业务-' + active, [['编号','事项','提交企业','辖区','处理中心','车次号','业务状态','对账状态','下一步','办理岗位','期限','最近办理时间','办理机构','办理结果'],
      ...rows.map(r => [r.id,waterTitle(actor, r.kind),r.company,r.zone,r.destination,r.tripNo,r.status,r.billing,r.taskLabel,r.taskRole,deadline(r),
        latest(r)?.time,latest(r)?.organization,latest(r)?.action])])
  }

  return (
    <section className="water-inbox" aria-label="零散废水业务收件箱">
      <header>
        <h2><Icon name="ClipboardCheck" size={18}/>{enterprise ? '我的废水台账' : '废水业务收件箱'}</h2>
        <div className="wi-search">
          <select aria-label="业务类型" value={kind} onChange={e => { select(e.target.value); turn(0) }}>
            <option value="">全部事项</option>
            {kinds.map(k => <option key={k} value={k}>{waterTitle(actor, k)}</option>)}
          </select>
          <input type="search" aria-label="筛选废水单据" placeholder="联单、车次、车牌或企业" value={query}
            onChange={e => { search(e.target.value); turn(0) }} />
          {c.current && c.role !== '驾驶员' && <button disabled={!rows.length} onClick={download}>导出</button>}
        </div>
      </header>
      <nav aria-label="收件箱分类">
        {Object.entries(groups).map(([label, matches]) =>
          <button key={label} aria-pressed={active === label} onClick={() => { choose(label); turn(0) }}>
            {label} <b>{base.filter(matches).length}</b>
          </button>)}
      </nav>
      {!rows.length ? <div className="wi-blank" role="status">
        <span>{term || kind ? '没有匹配当前筛选的单据' : active === '全部单据' ? '还没有废水业务记录' : '当前没有“' + active + '”事项'}</span>
        {term || kind ? <button onClick={() => { select(''); search(''); turn(0) }}>清除筛选</button>
          : enterprise && !base.length && kinds.includes('filing') ?
            <button onClick={() => openWaterHub('filing')}>填写基本信息 →</button>
          : active !== '全部单据' && base.length > 0 ?
            <button onClick={() => { choose('全部单据'); turn(0) }}>查看全部单据 →</button> : null}
      </div> : <>
        <div className="wi-columns" aria-hidden="true">
          <span>单据 / 事项</span><span>单位 / 最近办理</span><span>状态 / 下一步</span><span>操作</span>
        </div>
        {rows.slice(index * pageSize, (index + 1) * pageSize).map(r => {
          const event = latest(r)
          const mine = c.current && r.mine && pendingTask(r)
          const draft = enterprise && r.status === '草稿' && !pendingTask(r)
          const target = actionPath(r, c.role)
          const evidence = mine && target.startsWith('governance/') && canVisit(actor, target)
          const next = mine ? r.taskLabel : draft ? '继续填报' : '查看原单'
          return <div key={r.id} className="wi-line">
            <div>
              <button className="wi-id" onClick={() => openWaterHub(r.kind, r.id)}>{r.id}</button>
              <small>{waterTitle(actor, r.kind)} · {r.zone}{mine && r.legacyPickup && ' · 历史补录'}</small>
              {r.tripNo && <small>{r.tripNo}</small>}
            </div>
            <div><strong>{enterprise ? r.destination || r.company : r.company}</strong>
              <small>{[event?.time || r.date, event?.organization || event?.role, event?.action].filter(Boolean).join(' · ')}</small>
              {event?.note && <small className="wi-note" title={event.note}>{event.note}</small>}
            </div>
            <div>
              <span data-warn={overdue(r) || r.status === '退回修改'}>{r.billing || r.status}</span>
              <small>{[r.recipient || r.taskRole, r.taskLabel].filter(Boolean).join(' · ')}</small>
              {deadline(r) && <small data-warn={overdue(r)}>{overdue(r) ? '已超时 · ' : ''}{deadline(r)}</small>}
            </div>
            <button className="wi-action" onClick={() => openWaterHub(evidence ? 'evidence' : r.kind, r.id)}>{next} →</button>
          </div>
        })}
      </>}
      <footer>
        <span aria-live="polite">共 {rows.length} 笔</span>
        {pages > 1 && <div>
          <button disabled={!index} onClick={() => turn(index - 1)}>上一页</button>
          <span>{index + 1} / {pages}</span>
          <button disabled={index + 1 === pages} onClick={() => turn(index + 1)}>下一页</button>
        </div>}
        {c.current && canVisit(actor, 'messages') &&
          <button onClick={() => openWaterHub('messages')}>政企协同与办理通知 →</button>}
      </footer>
    </section>
  )
}
