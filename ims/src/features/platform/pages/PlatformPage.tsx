import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { useWorkspace } from '../../supervision/stores/workspace'
import type { Row, Alert } from '../../supervision/api/supervision.api'
import type { View } from '../../supervision/operations'
import { Monitor, Mix, Progress } from '../Charts'
import { Banner, Fullscreen } from '../Banner'
import { ServiceArt } from '../ServiceArt'
import { MetricArt } from '../MetricArt'
import { Records, services, type Selection } from '../Records'
import { atStage, batchPeriod, breakdown, countStatus } from '../overview'
import { applications, overdue, pendingTask } from '../../workspace/water-tasks'

const lastTime = (alert: Alert) => alert.events?.at(-1)?.time || alert.date
const tone = ['blue', 'aqua', 'purple', 'gold', 'red']
export default function PlatformPage({ context: c }: View) {
  const { updated, loading, pending, load } = useWorkspace()
  const [zone, setZone] = useState('')
  const [days, setDays] = useState(0)
  const [selection, open] = useState<Selection | null>(null)
  const data = c.data
  const zones = [
    ...new Set(
      Object.values(data)
        .flatMap((rows) => rows.map((row) => row.zone))
        .filter(Boolean),
    ),
  ]
  const region = zones.includes(zone) ? zone : ''
  const match = (row: Row) => !region || region === row.zone
  const companies = data.companies.filter(match)
  const sites = data.sites.filter(match)
  const devices = data.devices.filter(match)
  const online = countStatus(devices, '在线')
  const batches = batchPeriod(data.batches.filter(match), c.today, days)
  const requests = batchPeriod(applications(data.dossiers).filter(match),c.today,days)
  const pendingRequests = requests.filter(pendingTask)
  const late = requests.filter(overdue)
  const ranking = breakdown(batches, 'company').slice(0, 5)
  const alerts = data.alerts.filter(match).sort((a, b) => lastTime(b).localeCompare(lastTime(a)))
  const period = days ? '近 ' + days + ' 天' : '全部批次'
  const metrics = [
    {
      key: 'companies',
      title: '接入企业',
      value: companies.length,
      unit: '家',
      note: '产废企业 ' + companies.filter((r) => r.type === '产废企业').length + ' 家',
    },
    {
      key: 'sites',
      title: '产废点位',
      value: sites.length,
      unit: '处',
      note: '正常运行 ' + countStatus(sites, '正常') + ' 处',
    },
    {
      key: 'devices',
      title: '设备在线率',
      value: devices.length ? ((100 * online) / devices.length).toFixed(1) : '—',
      unit: '%',
      note: online + ' / ' + devices.length + ' 台在线',
    },
    {
      key: 'batches',
      title: '产废批次',
      value: batches.length,
      unit: '批',
      note: '申报量 ' + batches.reduce((sum, r) => sum + r.amount, 0).toFixed(2) + ' 吨',
    },
    {
      key: 'alerts',
      title: '待核查工单',
      value: countStatus(alerts, '待核查'),
      unit: '件',
      note: '复核中 ' + countStatus(alerts, '复核中') + ' 件',
    },
  ] as const
  function records(s: Selection) {
    if (s.key==='dossiers') return s.queue==='late' ? late : s.queue==='pending' ? pendingRequests : requests
    if (s.key === 'batches' && s.stage) return atStage(batches, s.stage)
    if (s.key === 'batches')
      return batches.filter((row) => !s.group || (row[s.group] || '未分类') === s.value)
    const rows: Row[] = s.key === 'alerts' ? alerts : data[s.key]
    return rows.filter((row) => match(row) && (!s.id || s.id === row.id))
  }
  return (
    <div className="pm-board">
      <div className="pm-heading">
        <div className="pm-brand">
          <span>
            <Icon name="CalendarDays" size={16} />
            业务日期 {c.today}
          </span>
          <small aria-live="polite">{loading ? '更新中' : updated + ' 更新'}</small>
        </div>
        <Banner />
        <div className="pm-filters">
          <label>
            <Icon name="MapPin" size={16} />
            <select aria-label="园区范围" value={region} onChange={(e) => setZone(e.target.value)}>
              <option value="">全部园区</option>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
            <Icon name="ChevronDown" size={15} />
          </label>
          <label>
            <select aria-label="批次统计周期" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={0}>全部时间</option>
              {[7, 14, 30].map((d) => (
                <option key={d} value={d}>
                  近 {d} 天
                </option>
              ))}
            </select>
            <Icon name="ChevronDown" size={15} />
          </label>
          <button onClick={load} disabled={loading || pending} aria-label="刷新数据" title="刷新数据">
            <Icon name="RefreshCw" size={16} />
          </button>
          <Fullscreen />
        </div>
      </div>
      <div className="pm-metrics">
        {metrics.map((m, i) => (
          <button
            key={m.key}
            className={'pm-metric pm-' + tone[i]}
            onClick={() =>
              open({
                key: m.key,
                title: m.key === 'alerts' ? '预警工单' : m.title,
                status: m.key === 'alerts' ? '待核查' : undefined,
              })
            }
          >
            <span>{m.title}</span>
            <strong>
              {m.value}
              <small>{m.unit}</small>
            </strong>
            <em>{m.note}</em>
            <MetricArt kind={m.key} />
          </button>
        ))}
        <section className="pm-metric pm-aqua pm-water" aria-label="废水申请概览">
          <MetricArt kind="water"/>
          <button onClick={()=>open({key:'dossiers',title:'企业废水申请'})}>
            <span>企业废水申请</span><strong>{requests.length}<small> 单</small></strong>
          </button>
          <div>
            <button onClick={()=>open({key:'dossiers',title:'废水待办',queue:'pending'})}>待办 {pendingRequests.length}</button>
            <button onClick={()=>open({key:'dossiers',title:'废水超时',queue:'late'})}>超时 {late.length}</button>
          </div>
        </section>
      </div>
      <div className="pm-grid">
        <Monitor sites={sites} open={open} />
        <Mix batches={batches} open={open} />
        <Progress batches={batches} open={open} />
        <article className="pm-panel pm-rank">
          <header>
            <h2>
              <Icon name="ChartNoAxesCombined" />
              企业产废排行
            </h2>
            <small>申报量 (吨)</small>
          </header>
          <div className="pm-rows">
            {!ranking.length && <p>所选周期内暂无批次</p>}
            {ranking.map((r, i) => (
              <button
                key={r.name}
                onClick={() => open({ key: 'batches', group: 'company', value: r.name, title: r.name })}
              >
                <i>{i + 1}</i>
                <span title={r.name}>{r.name}</span>
                <div>
                  <div style={{ width: (r.amount / Math.max(0.001, ranking[0].amount)) * 100 + '%' }} />
                </div>
                <b>{r.amount.toFixed(2)}</b>
              </button>
            ))}
          </div>
        </article>
        <article className="pm-panel pm-events">
          <header>
            <h2>
              <Icon name="TriangleAlert" />
              预警动态
            </h2>
            <button onClick={() => open({ key: 'alerts', title: '预警工单' })}>
              查看全部
              <Icon name="ChevronRight" size={14} />
            </button>
          </header>
          <div className="pm-rows">
            <div className="pm-columns" aria-hidden="true">
              <span>更新时间</span>
              <span>预警事项</span>
              <span>所属单位</span>
              <span>风险等级</span>
              <span>处理状态</span>
            </div>
            {!alerts.length && <p>暂无可见预警</p>}
            {alerts.slice(0, 5).map((a) => (
              <button key={a.id} onClick={() => open({ key: 'alerts', title: a.name, id: a.id })}>
                <i title={a.level} data-risk={a.level} />
                <time title={lastTime(a)}>
                  {lastTime(a).startsWith(c.today + ' ')
                    ? lastTime(a).slice(11, 16)
                    : lastTime(a).slice(5, 10)}
                </time>
                <b>{a.name}</b>
                <span title={a.company}>{a.company}</span>
                <small data-risk={a.level}>{a.level}</small>
                <em data-status={a.status}>{a.status}</em>
              </button>
            ))}
          </div>
        </article>
        <article className="pm-panel pm-tools">
          <header>
            <h2>
              <Icon name="Settings" />
              管理中心
            </h2>
            <small>共 {services.length} 项</small>
          </header>
          <div>
            {services.map(([key, title]) => (
              <button key={key} onClick={() => open({ key, title })}>
                <ServiceArt kind={key} />
                {title}
              </button>
            ))}
          </div>
        </article>
      </div>
      {selection && (
        <Records
          context={c}
          selection={selection}
          rows={records(selection)}
          scope={(region || '全部园区') + (selection.key === 'batches' ? ' · ' + period : selection.key==='dossiers' ? ' · '+(days?'近 '+days+' 天':'全部时间') : '')}
          onClose={() => open(null)}
        />
      )}
    </div>
  )
}
