import type { Batch, Company, Dataset, Row, Site } from '../supervision/api/supervision.api'
import { delta, fmt } from '../../components/operations/controls.js'

export type Order = Batch & {
  batchPending?: string
  trust?: {
    status: string
    layers: {
      name: string
      status: string
      passed: number
      total: number
      items: { name: string; stage: string; status: string; detail: string }[]
    }[]
  }
  kind?: string
  day?: string
  collectSource?: string
  collectDay?: string
  receiveDay?: string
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
    card?: 'company' | 'reagent' | 'declaration' | 'receive' | 'disposal' | 'receipt' | 'pickup',
  ) => ({ short, title, icon, summary, info, target, state, event, card })
  if (b.kind === 'pickup') {
    const refs = (key: string) => b.batchLinks?.[key]?.join(' · ') || ''
    const linked = (key: string) => (refs(key) ? 'record' : 'pending')
    return [
      stage('企业', '产水企业', 'Building2', b.company, [refs('企业'), b.zone], '', linked('企业')),
      stage('合同', '收水合同', 'FileCheck2', refs('合同') || '待关联', [b.company], '', linked('合同')),
      stage(
        '计划',
        '申报计划',
        'ClipboardList',
        refs('申报计划') || '待关联',
        [b.waste, refs('合同')],
        '',
        linked('申报计划'),
      ),
      stage(
        '预约',
        '收水预约',
        'CalendarDays',
        [b.day, b.slot].filter(Boolean).join(' · ') || '待预约',
        [refs('预约单'), '预约量 · ' + weight(b.amount)],
        '',
        linked('预约单'),
      ),
      stage(
        '联单',
        '收水联单',
        'Droplets',
        b.id,
        [b.batchNo || '', b.waste, refs('影像附件')],
        '',
        'record',
        undefined,
        'pickup',
      ),
      stage(
        '派车',
        '派车与承运',
        'Truck',
        b.plate || '待派车',
        [refs('派车单'), b.driver || ''],
        '',
        linked('派车单'),
      ),
      stage(
        '计量',
        '收运计量',
        'Activity',
        weight(b.handover),
        [b.collectDay || '', b.collectSource || '', b.batchLinks?.['计量记录']?.[0] || ''],
        '',
        measured ? 'record' : 'pending',
      ),
      stage(
        '接收',
        '处理中心接收',
        'PackageCheck',
        weight(b.received),
        [b.destination, b.receiveDay || '', b.receiveSource || '', b.batchLinks?.['计量记录']?.[1] || ''],
        '',
        b.received != null ? 'record' : 'pending',
      ),
      stage(
        '入库',
        '外部入库单',
        'Package',
        refs('外部入库单') || '待关联',
        [b.destination],
        '',
        linked('外部入库单'),
      ),
      stage(
        '凭证',
        '处置凭证与结算',
        'FileCheck2',
        b.receipt || '凭证待登记',
        ['结算单 · ' + (refs('结算单') || '待关联'), '异常工单 · ' + (refs('异常工单') || '暂无')],
        '',
        linked('处置凭证'),
      ),
    ]
  }
  const company = companyFor(b, data)
  const site: Point | undefined = data.sites.find((s) => s.company === b.company && s.name === b.site)
  const reagents = relatedReagents(b, data)
  const sample = site?.samples?.filter((s) => s.time.startsWith(b.date)).at(-1)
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
      [
        b.batchNo || b.id,
        b.code || '',
        b.storage || '',
        '电子联单 · ' + (b.manifest || '待关联'),
        b.manifestStatus || '',
      ],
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
