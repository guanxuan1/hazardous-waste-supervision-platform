import { useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { btn, icon, link, modal, esc, toneFor } from '../../components/operations/ui.js'
import { useWorkspace } from '../supervision/stores/workspace'
import { inZone } from './metrics'
import { CollectionMap, Metrics, type View } from './Overview'

const headers = ['预警时间', '风险等级', '预警类型', '关联对象', '触发条件', '处理状态', '操作']
const steps = [
  ['产废申报待审批', '待审批', 'approval', 'ClipboardCheck', '件', '查看申请'],
  ['收运任务待派车', '待派车', 'dispatch', 'Truck', '单', '查看任务'],
  ['到厂批次待签收', '在途', 'receive', 'PackageCheck', '批', '查看批次'],
  ['异常工单待复核', '复核中', 'review', 'ShieldAlert', '单', '去复核'],
]

export default function DashboardPage({ context: c }: View) {
  const { zone, date } = useWorkspace((s) => s.scope)
  const [status, set] = useState('')
  const alerts = c.data.alerts.filter((r) => inZone(r, zone) && r.date === date)
  const batches = c.data.batches.filter((r) => inZone(r, zone) && r.date === date)
  const tasks = steps.map(([text, stage, page, glyph, unit, label]) => {
    const items = (page === 'review' ? alerts : batches).filter((b) => b.status === stage)
    const open = () => {
      const buttons = items.map((row) =>
        btn(
          '<strong>' + esc(row.id) + '</strong> ' + esc(row.company) + ' ' + icon('ArrowUpRight', 15),
          () => ('reason' in row ? c.alert(row) : c.detail(row.id)),
          'hit',
        ),
      )
      modal(
        text,
        '<div class="stack">' +
          (buttons.join('') || '<div class="empty">当前范围没有待办</div>') +
          '</div>' +
          link('进入' + c.titles[page], page, 'primary'),
      )
    }
    return { text, glyph, label, unit, open, count: items.length }
  })
  const showAll = () =>
    modal('业务待办', tasks.map((t) => btn(t.text + '　' + t.count + t.unit, t.open, 'hit')).join(''))
  const rows = alerts.filter((a) => !status || status === a.status).slice(0, 5)
  return (
    <div className="stack">
      <Metrics context={c} />
      <div className="double">
        <CollectionMap context={c} />
        <section className="panel todos">
          <div className="bar">
            <h2>
              业务待办 <b>{tasks.reduce((n, r) => n + r.count, 0)}</b>
            </h2>
            <button className="btn ghost" onClick={showAll}>
              全部待办
              <Icon name="ChevronRight" size={15} />
            </button>
          </div>
          {tasks.map((t) => (
            <button key={t.text} className="todo" onClick={t.open}>
              <i>
                <Icon name={t.glyph} size={21} />
              </i>
              <span>{t.text}</span>
              <b>{t.count}</b> {t.unit}
              <em>
                {t.label}
                <Icon name="ChevronRight" size={14} />
              </em>
            </button>
          ))}
        </section>
      </div>
      <section className="panel gridcard">
        <div className="bar">
          <h2>风险预警</h2>
          <div className="flex tabs">
            {['', '待核查', '待补证', '复核中', '已办结'].map((k) => (
              <button
                type="button"
                className={'btn ghost ' + (status === k ? 'on' : '')}
                aria-pressed={status === k}
                key={k}
                onClick={() => set(k)}
              >
                {k || '全部'}
              </button>
            ))}
          </div>
          <a className="btn ghost" href="#alerts">
            查看全部
            <Icon name="ChevronRight" size={16} />
          </a>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td data-label={headers[0]}>{a.events[0]?.time.slice(5, 16)}</td>
                  <td data-label={headers[1]}>
                    <span className={'tag ' + toneFor(a.level)}>{a.level}</span>
                  </td>
                  <td data-label={headers[2]}>{a.type}</td>
                  <td data-label={headers[3]}>{a.company}</td>
                  <td data-label={headers[4]}>
                    <span className="cellText wideCell">{a.reason}</span>
                  </td>
                  <td data-label={headers[5]}>
                    <span className={'tag ' + toneFor(a.status)}>{a.status}</span>
                  </td>
                  <td data-label={headers[6]}>
                    <button className="btn ghost" onClick={() => c.alert(a)}>
                      查看工单
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <div className="empty">当前条件下没有预警</div>}
        </div>
      </section>
    </div>
  )
}
