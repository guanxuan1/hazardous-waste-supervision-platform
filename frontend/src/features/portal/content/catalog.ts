export const modules = [
  {
    route: 'registry',
    name: '基础档案',
    label: 'REGISTRY',
    detail: '企业、实验室与设备',
    image: 'plant',
    color: '#4bddd1',
  },
  {
    route: 'traceability',
    name: '源头溯源',
    label: 'TRACEABILITY',
    detail: '申报、批次与联单',
    image: 'meter',
    color: '#94a8ff',
  },
  {
    route: 'dispatch',
    name: '收运调度',
    label: 'LOGISTICS',
    detail: '预约、派车与轨迹',
    image: 'road',
    color: '#60bcff',
  },
  {
    route: 'disposalOverview',
    name: '处置监管',
    label: 'DISPOSAL',
    detail: '签收、入库与回执',
    image: 'plant',
    color: '#b79afc',
  },
  {
    route: 'supervision',
    name: '智能校验与监管',
    label: 'SUPERVISION',
    detail: '风险预警与工单复核',
    image: 'meter',
    color: '#ff997b',
  },
  {
    route: 'analysis',
    name: '运营分析',
    label: 'ANALYTICS',
    detail: '驾驶舱与统计报表',
    image: 'river',
    color: '#78ebe7',
  },
  {
    route: 'platform',
    name: '平台管理',
    label: 'PLATFORM',
    detail: '权限、接口与运维',
    image: 'river',
    color: '#ce9df8',
  },
] as const

export const stages = [
  {
    title: '产废申报',
    route: 'approval',
    detail: '选择产废企业和实验室，填报废物类别、数量与暂存位置。',
  },
  {
    title: '收运交接',
    route: 'dispatch',
    detail: '核对收运车次与产废批次，记录交接人、时间和现场重量。',
  },
  {
    title: '到厂签收',
    route: 'receive',
    detail: '核对入厂重量与交接记录。发现偏差后，调阅双方计量凭据。',
  },
  {
    title: '处置回执',
    route: 'receipts',
    detail: '按批次核对处置方式和处置量，查阅对应凭证，确认最终去向。',
  },
] as const

export type ImsRoute =
  | 'trace'
  | 'handover'
  | (typeof modules)[number]['route']
  | (typeof stages)[number]['route']
export const imsHref = (route: ImsRoute) =>
  '/ims/#' +
  (route === 'dispatch' ? 'cockpit/screen' : route === 'handover' ? 'cockpit/screen?view=handover' : route)
export const numberLabel = (index: number) => String(index + 1).padStart(2, '0')
