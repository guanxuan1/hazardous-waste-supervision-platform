import { useState } from 'react'
import type { Alert } from '../../supervision/api/supervision.api'
import { Icon } from '../../../components/icons/Icon'
import { toneFor } from '../../../components/operations/ui.js'
import type { View } from '../../supervision/operations'
const headers = ['预警时间', '风险等级', '预警类型', '关联对象', '触发条件', '处理状态', '操作']
export function AlertPanel({ context: c, alerts }: View & { alerts: Alert[] }) {
  const [status, set] = useState('')
  const rows = alerts.filter((a) => !status || status === a.status).slice(0, 5)
  return (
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
  )
}
