import type { Batch, Company, Dataset, Row, Site } from '../supervision/api/supervision.api'
import { delta, fmt } from '../../components/operations/controls.js'

export type Order = Batch & {
  events?: { action: string; time: string; role: string; note: string }[]
  driver?: string
  method?: string
  code?: string
  slot?: string
  storage?: string
  handoverSource?: string
  receiveSource?: string
  manifestStatus?: string
}
type Material = Row & { company?: string; site?: string; usage?: number }
type Point = Site & { samples?: { time: string; level: number; water: number }[] }
export const weight = (value: number | null) => (value == null ? '待登记' : fmt(value) + ' 吨')

export function relatedReagents(b: Order, data: Pick<Dataset, 'reagents'>) {
  return (data.reagents as Material[]).filter(
    (r) => r.company === b.company && r.site === b.site && r.date === b.date,
  )
}
type CompanyFile = Company & { address?: string; contact?: string; phone?: string }
export function companyFor(b: Order, data: Pick<Dataset, 'companies'>): CompanyFile | undefined {
  const matches = data.companies.filter((c) => c.name === b.company)
  return matches.length === 1 ? matches[0] : undefined
}

export function stages(b: Order, data: Pick<Dataset, 'companies' | 'sites' | 'reagents'>) {
  const company = companyFor(b, data)
  const site: Point | undefined = data.sites.find((s) => s.company === b.company && s.name === b.site)
  const reagents = relatedReagents(b, data)
  const sample = site?.samples?.filter((s) => s.time.startsWith(b.date)).at(-1)
  const ev = (pattern: RegExp) => b.events?.filter((e) => pattern.test(e.action)).at(-1)
  const measured = b.handover != null
  const stage = (
    short: string,
    title: string,
    icon: string,
    summary: string,
    info: string[],
    target: string,
    state: 'record' | 'pending' | 'related' | 'returned',
    event?: ReturnType<typeof ev>,
    card?: 'company' | 'reagent' | 'declaration' | 'receive' | 'disposal' | 'receipt',
  ) => ({ short, title, icon, summary, info, target, state, event, card })
  return [
    stage(
      '企业',
      '企业档案',
      'Building2',
      b.company,
      [company?.id || '未匹配企业档案', b.zone, b.site],
      '',
      company ? 'record' : 'pending',
      undefined,
      'company',
    ),
    stage(
      '试剂',
      '试剂采购 / 领用 / 消耗',
      'Droplets',
      reagents.length ? '同日同点位 · ' + reagents.length + ' 条消耗记录' : '未匹配同日消耗记录',
      [
        '采购、领用及批次对应关系未登记',
        ...reagents.map((r) => r.id + ' · ' + r.name + ' · ' + fmt(r.usage) + ' kg · ' + r.status),
      ],
      '',
      reagents.length ? 'related' : 'pending',
      undefined,
      'reagent',
    ),
    stage(
      '申报',
      '产废申报',
      'Activity',
      b.site + ' · ' + weight(b.amount),
      [
        sample
          ? '参考 · 同点位采样 ' +
            sample.time +
            ' · 液位 ' +
            sample.level +
            '% · 用水 ' +
            fmt(sample.water) +
            ' m³'
          : '无同日监测采样',
        ev(/审批/)?.action || b.status,
      ],
      '',
      b.status === '已退回' ? 'returned' : 'record',
      ev(/产废申报/),
      'declaration',
    ),
    stage(
      '批次',
      '产废批次',
      'Package',
      b.waste + ' · ' + b.id,
      [b.code || '', b.storage || '', '电子联单 · ' + (b.manifest || '待关联'), b.manifestStatus || ''],
      '',
      'record',
      ev(/审批/),
    ),
    stage(
      '预约',
      '收运预约与任务',
      'CalendarDays',
      b.slot || '待预约',
      [b.destination || '接收单位待定', b.slot ? '任务关联批次 · ' + b.id : ''],
      b.slot ? 'tasks/' + b.id : b.status === '已批准' ? 'booking/' + b.id : '',
      b.slot ? 'record' : 'pending',
      ev(/预约/),
    ),
    stage(
      '计量',
      '派车与现场计量',
      'Truck',
      [b.plate || '待派车', b.driver, weight(b.handover)].filter(Boolean).join(' · '),
      [
        '驾驶员 · ' + (b.driver || '待登记'),
        '交接来源 · ' + (b.handoverSource || '未登记'),
        ev(/派车|改派/)?.time || '',
      ],
      b.plate ? 'handover/' + b.id : '',
      measured ? 'record' : b.plate ? 'related' : 'pending',
      ev(/现场交接/),
    ),
    stage(
      '轨迹',
      '车辆轨迹',
      'Route',
      b.plate ? b.plate + (measured ? ' · 模拟轨迹' : ' · 路线预演') : '等待派车',
      [b.site + ' → ' + (b.destination || '待确定'), '未接入实车定位'],
      b.plate ? 'dispatch/' + b.id : '',
      b.plate ? 'related' : 'pending',
    ),
    stage(
      '签收',
      '末端接收',
      'PackageCheck',
      weight(b.received) + (b.destination ? ' · ' + b.destination : ''),
      [
        measured && b.received != null ? '交接量 − 签收量 · ' + weight(delta(b)) : '',
        '签收来源 · ' + (b.receiveSource || '未登记'),
      ],
      '',
      b.received != null ? 'record' : 'pending',
      ev(/末端签收|更正签收/),
      'receive',
    ),
    stage(
      '处置',
      '处置 / 资源化利用',
      'Recycle',
      [b.method, weight(b.disposed)].filter(Boolean).join(' · '),
      [b.destination || '接收单位待定'],
      '',
      b.disposed != null ? 'record' : 'pending',
      ev(/完成处置/),
      'disposal',
    ),
    stage(
      '凭证',
      '处置凭证与电子联单',
      'FileCheck2',
      b.receipt || b.manifest || '回执待登记',
      ['电子联单 · ' + (b.manifest || '待关联'), '处置回执 · ' + (b.receipt || '待登记')],
      '',
      b.receipt ? 'record' : b.manifest ? 'related' : 'pending',
      ev(/凭证|联单|回执/),
      'receipt',
    ),
  ]
}
export type Journey = ReturnType<typeof stages>
export type Branch = { order: Order; steps: Journey }
