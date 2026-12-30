import type { Batch, Company, Dataset, Row, Site } from '../supervision/api/supervision.api'
import { variance, type WaterTrace } from './water-trace'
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

export type EvidenceStage = { name: string; done: boolean; detail: string }
type Context = Pick<Dataset, 'companies' | 'sites' | 'reagents'>
type Step = {
  short: string
  title: string
  icon: string
  summary: string
  info: string[]
  target: string
  state: 'record' | 'pending' | 'returned'
  event?: NonNullable<Order['events']>[number]
  card?: 'company' | 'reagent' | 'declaration' | 'receive' | 'disposal' | 'receipt' | 'pickup'
}

function pickupStages(b: WaterTrace): Step[] {
  const refs = (key: string) => b.batchLinks?.[key]?.join(' · ') || ''
  const files = (type: string) => b.files?.filter(f => f.purpose === type).map(f => f.name).join(' · ')
  const actual = b.handover ?? b.verifiedAmount
  const diff = variance(b)
  const step = (short: string, title: string, icon: string, summary: string, info: (string | undefined)[],
    done: boolean, event?: RegExp): Step => ({
    short, title, icon, summary, info: info.filter((s): s is string => Boolean(s)), target: '',
    state: done ? 'record' : 'pending',
    event: event ? b.events?.filter(e => event.test(e.action)).at(-1) : undefined,
  })
  const stages: Step[] = [
    step('企业', '产废企业与站点', 'Building2', b.company, [b.station, b.zone], !!b.company),
    step('合同', '转移合同', 'FileCheck2', refs('合同') || '无可见合同',
      [b.company, b.destination], !!refs('合同')),
    step('计划', '年度转移计划', 'ClipboardList', refs('申报计划') || '无可见计划',
      [b.waste, refs('合同')], !!refs('申报计划')),
    step('预约', '收运申请与受理', 'CalendarDays', [b.workDay || b.day, b.workSlot || b.slot].filter(Boolean).join(' · ') || '未记录时段',
      ['收运申请 · ' + b.id, '申请量 · ' + weight(b.amount), b.destination], true, /受理|确认时段/),
    { ...step('联单', '收水联单', 'Droplets', b.manifest || b.id,
      [b.batchNo, b.waste, b.station], true), card: 'pickup' },
    step('车次', '车次与运输', 'Truck', b.tripNo || b.plate || '待派车',
      [b.stopIndex ? '第 ' + b.stopIndex + ' 站' : '', b.plate, b.driver, b.pickupStage], !!(b.plate || b.tripNo), /派车|改派|接单/),
    step('计量', '本站计量与交接', 'Activity', weight(actual ?? null),
      [b.collectDay, b.collectSource || b.verifiedSource, b.batchLinks?.['计量记录']?.[0],
        diff == null ? '' : '现场偏差 · ' + weight(diff), b.differenceReason, files('现场影像'),
        b.handoverDecision, b.handoverAlert, refs('异常工单') && '工单 · ' + refs('异常工单')],
      b.handover != null, /收水|交接|核量|认可实测量/),
    step('接收', '整车接收', 'PackageCheck', weight(b.received),
      [b.destination, b.receiveId, b.receiveDay, b.receiveSource, b.batchLinks?.['计量记录']?.[1]],
      b.received != null, /接收/),
    step('处理', '整车处理与去向', 'Recycle', weight(b.disposed),
      [b.disposeDay, b.discharge, b.destinationAfter], b.disposed != null, /登记处理/),
    step('凭证', '处理回执与凭证', 'FileCheck2', b.receipt || '待出具',
      [b.destination, b.receiveId, files('处置凭证')], !!b.receipt, /处置凭证|回执/),
  ]
  if (b.driverView) return stages.filter(s => !['合同', '计划'].includes(s.short))
  stages.push(step('对账', '联单对账', 'ClipboardCheck', b.billing || '待发起',
    [b.billingAmount == null ? '' : '本站对账量 · ' + weight(b.billingAmount), refs('结算单')],
    b.billing === '已确认', /对账/))
  return stages
}

// The server owns the sequence and evidence decisions. Enrich the returned rows
// with the same display text and record links for both the grid and the journey.
function batchSteps(b: Order, data: Context, evidence: EvidenceStage[]): Step[] {
  const ev = (pattern: RegExp) => b.events?.filter((e) => pattern.test(e.action)).at(-1)
  const company = companyFor(b, data)
  const site: Point | undefined = data.sites.find((s) => s.company === b.company && s.name === b.site)
  const sample = site?.samples?.filter((s) => s.time.startsWith(b.date)).at(-1)
  const reagents = relatedReagents(b, data)
  const receipt = ['电子联单 · ' + (b.manifest || '待关联'), '处置回执 · ' + (b.receipt || '待登记')]
  const route = b.site + ' → ' + (b.destination || '待确定')
  const gap = b.handover != null && b.received != null ? '交接量 − 签收量 · ' + weight(delta(b)) : ''
  const specs: Record<string, Pick<Step, 'short' | 'icon'> & Partial<Omit<Step, 'state' | 'title'>>> = {
    属性判定: { short: '属性', icon: 'ShieldCheck', info: [b.waste, b.code || ''] },
    试剂消耗: {
      short: '试剂', icon: 'Droplets', card: 'reagent',
      info: [
        '采购、领用及同日消耗记录仅供参考，分摊以本批登记为准',
        ...reagents.map((r) => r.id + ' · ' + r.name + ' · ' + fmt(r.usage) + ' kg · ' + r.status),
      ],
    },
    产废监测: {
      short: '监测', icon: 'Activity',
      info: [sample
        ? '参考 · 同点位采样 ' + sample.time + ' · 液位 ' + sample.level + '%'
        : '无同日监测采样'],
    },
    申报审批: {
      short: '申报', icon: 'ClipboardList', card: 'declaration',
      summary: b.site + ' · ' + weight(b.amount),
      info: [ev(/审批/)?.action || b.status], event: ev(/产废申报/),
    },
    批次建立: {
      short: '批次', icon: 'Package', card: 'company',
      info: [b.company, company?.id || '未匹配企业档案', b.zone, b.waste, b.code || '', b.storage || ''],
      event: ev(/审批/),
    },
    收运预约: {
      short: '预约', icon: 'CalendarDays', summary: b.slot || '待预约',
      info: [b.destination || '接收单位待定', b.slot ? '任务关联批次 · ' + b.id : ''],
      target: b.slot ? 'tasks/' + b.id : b.status === '已批准' ? 'booking/' + b.id : '',
      event: ev(/预约/),
    },
    接收资质: { short: '资质', icon: 'BadgeCheck', info: [route] },
    任务派车: {
      short: '派车', icon: 'Truck', summary: [b.plate || '待派车', b.driver].filter(Boolean).join(' · '),
      info: [route], event: ev(/派车|改派/), target: b.plate ? 'tasks/' + b.id : '',
    },
    现场影像: { short: '影像', icon: 'Paperclip', event: ev(/现场影像/) },
    现场计量: {
      short: '计量', icon: 'Scale', info: ['交接来源 · ' + (b.handoverSource || '未登记')],
      event: ev(/现场交接/), target: b.plate ? 'handover/' + b.id : '',
    },
    在途定位: {
      short: '轨迹', icon: 'Route', target: b.plate ? 'dispatch/' + b.id : '',
      info: [route, b.plate ? '车辆 · ' + b.plate + ' · 模拟路线仅供参考' : '等待派车'],
    },
    末端签收: {
      short: '签收', icon: 'PackageCheck', card: 'receive',
      summary: [weight(b.received), b.destination].filter(Boolean).join(' · '),
      info: [gap, '签收来源 · ' + (b.receiveSource || '未登记')], event: ev(/末端签收|更正签收/),
    },
    处置回执: {
      short: '处置', icon: 'Recycle', card: 'disposal',
      summary: [b.receipt || '回执待登记', b.method, weight(b.disposed)].filter(Boolean).join(' · '),
      info: [b.destination || '接收单位待定'], event: ev(/完成处置/),
    },
    联单确认: {
      short: '联单', icon: 'Link', card: 'receipt', info: [...receipt, b.manifestStatus || ''],
      event: ev(/联单/),
    },
    凭证回传: {
      short: '凭证', icon: 'FileCheck2', card: 'receipt', info: receipt, event: ev(/凭证|回执/),
    },
  }
  return evidence.map(({ name, detail, done }) => {
    const spec = specs[name] || { short: name, icon: 'ClipboardCheck' }
    const returned = name === '申报审批' && b.status === '已退回'
    const summary = name === '现场计量'
      ? [b.handover != null ? '交接 ' + weight(b.handover) : '', detail].filter(Boolean).join(' · ')
      : detail === '不适用' ? '本批无需核验此项' : spec.summary || detail || '暂无记录'
    return {
      target: '', ...spec, title: name, summary,
      state: returned ? 'returned' : done ? 'record' : 'pending',
      info: [...(spec.info || []), ...(detail && !summary.includes(detail) ? [detail] : [])],
    }
  })
}

export function stages(b: Order, data: Context, evidence: EvidenceStage[]) {
  const water = b.kind === 'pickup'
  const steps = water ? pickupStages(b as WaterTrace) : batchSteps(b, data, evidence)
  const checks = b.trust?.layers.flatMap((l) => l.items) ?? []
  const labels = { record: '已记录', pending: water ? '待记录' : '待补齐', returned: '已退回' }
  return steps.map((s, i) => {
    const items = checks.filter((item) => {
      if (water) return item.stage === s.short
      // Open cases apply to the whole batch and are already shown in the trust panel.
      if (item.name === '人工复核') return false
      if (item.name === '电子联单') return s.short === '联单'
      if (item.name === '车辆资质' || item.name === '人员资质') return s.short === '派车'
      return item.stage === s.short
    })
    const review = items.some((item) => item.status === '待复核')
    const label = !water && evidence[i].detail === '不适用' ? '不适用' : labels[s.state]
    const status = review ? (water ? '待复核' : label + ' · 待复核') : label
    return { ...s, items, status, review }
  })
}

export type Journey = ReturnType<typeof stages>
export type Branch = { order: Order }
