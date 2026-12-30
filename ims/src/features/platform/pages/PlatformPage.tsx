import { isManifest } from '../../shared/water/records.js'
import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { useWorkspace } from '../../supervision/stores/workspace'
import type { Row, Alert } from '../../supervision/api/supervision.api'
import type { View } from '../../supervision/operations'
import { Banner, Fullscreen } from '../Banner'
import { ServiceArt } from '../ServiceArt'
import { MetricArt } from '../MetricArt'
import { Records, services, type Selection } from '../Records'
import { countStatus } from '../overview'
import './platform-focus.css'
import { applications } from '../../workspace/water-tasks'
import { jurisdictionRows } from '../../shared/jurisdiction'

const lastTime = (alert: Alert) => alert.events?.at(-1)?.time || alert.date
const tone = ['blue', 'aqua', 'purple', 'gold', 'red']
export default function PlatformPage({ context: c }: View) {
  const { updated, loading, pending, load } = useWorkspace()
  const [zone, setZone] = useState('')
  const [selection, open] = useState<Selection | null>(null)
  const data = c.data
  const zones = c.demoJurisdiction ? [] : [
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
  const requests = applications(data.dossiers).filter(r=>match(r)&&r.kind==='pickup')
  const manifests = requests.filter(isManifest)
  const pendingRequests = requests.filter(r=>r.status==='待调度')
  const alerts = data.alerts.filter(match).sort((a, b) => lastTime(b).localeCompare(lastTime(a)))
  const recent = data.logs.filter(match).slice(0,8)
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
      title: '收运站点',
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
      key: 'dossiers',
      title: '收水联单',
      value: manifests.length,
      unit: '单',
      note: '待调度 ' + pendingRequests.length + ' 单',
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
    if (s.key==='dossiers') return manifests
    const rows: Row[] = s.key === 'alerts' ? alerts : data[s.key]
    return rows.filter((row) => match(row) && (!s.id || s.id === row.id))
  }
  return (
    <div className="pm-board pm-focus">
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
          {c.demoJurisdiction ? <span>{c.demoJurisdiction}</span> : <label>
            <Icon name="MapPin" size={16} />
            <select aria-label="园区范围" value={region} onChange={(e) => setZone(e.target.value)}>
              <option value="">全部园区</option>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
            <Icon name="ChevronDown" size={15} />
          </label>}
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
      </div>
      <div className="pm-grid">
        <article className="pm-panel pm-monitor">
          <header><h2><Icon name="Activity"/>设备状态</h2><a href="#maintenance">设备运维 →</a></header>
          <div className="pm-items">
            {devices.length > 0 ? [...devices].sort((a,b)=>Number(a.status==='在线')-Number(b.status==='在线')).slice(0,8).map(d=>
              <button key={d.id} onClick={()=>open({key:'devices',title:'设备信息',id:d.id})}>
                <span>{d.name}</span><small data-ok={d.status==='在线'}>{d.status}</small>
              </button>) : <p>暂无设备</p>}
          </div>
        </article>
        <article className="pm-panel pm-events">
          <header><h2><Icon name="ClipboardList"/>{recent.length?'最近操作':'风险工单'}</h2>
            {recent.length?<a href="#logs">审计日志 →</a>:<a href="#alerts">风险预警 →</a>}</header>
          <div className="pm-items">
            {recent.map(log=>
              <a key={log.id} href="#logs"><span>{String(Reflect.get(log,'action') || log.name)}</span><small>{log.date}</small></a>)}
            {!recent.length && alerts.slice(0,8).map(a=>
              <button key={a.id} onClick={()=>c.alert(a)}><span>{a.type} · {a.company}</span><small data-ok={a.status==='已办结'}>{a.status}</small></button>)}
            {!recent.length && !alerts.length && <p>暂无风险工单</p>}
          </div>
        </article>
        <article className="pm-panel pm-tools">
          <header>
            <h2>
              <Icon name="Settings" />
              管理工具
            </h2>
            <small>共 {services.length} 项</small>
          </header>
          <div>
            {services.map(([key, title]) => (
              <button key={key} onClick={() => c.go(key === 'devices' ? 'maintenance' : key)}>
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
          rows={jurisdictionRows(c, records(selection))}
          scope={c.demoJurisdiction || region || '全部园区'}
          onClose={() => open(null)}
        />
      )}
    </div>
  )
}
