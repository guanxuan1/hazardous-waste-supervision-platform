export const modules = [
  {
    route: 'registry',
    name: '基础档案',
    label: 'REGISTRY',
    detail: '企业、站点与设备',
    image: 'plant',
    color: '#4bddd1',
  },
  {
    route: 'water',
    name: '源头溯源',
    label: 'TRACEABILITY',
    detail: '联单、车次与凭证',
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
    detail: '收运、接收与处理统计',
    image: 'river',
    color: '#78ebe7',
  },
  {
    route: 'platform',
    name: '平台管理',
    label: 'PLATFORM',
    detail: '运维、规则与权限',
    image: 'river',
    color: '#ce9df8',
  },
] as const

export const stages = [
  {
    title: '年度转移计划',
    route: 'water/annual',
    detail: '按有效合同中的废水类别编制年度转移计划，提交审批。',
  },
  {
    title: '收运申请',
    route: 'outfall',
    detail: '选择已批计划、站点和预约时段，由处置企业受理。',
  },
  {
    title: '现场交接',
    route: 'water/manifest',
    detail: '按站核对申请量和实测收运量，记录交接意见和影像。',
  },
  {
    title: '整车接收与回执',
    route: 'receive',
    detail: '按车次登记实收量和处理结果，凭本站实测收运量对账。',
  },
] as const

export type ImsRoute = (typeof modules)[number]['route'] | (typeof stages)[number]['route']
export const imsHref = (route: ImsRoute) =>
  '/ims/#' +
  (route === 'dispatch' ? 'cockpit/screen' : route === 'water' ? 'water/manifest' :
    route === 'outfall' ? 'water/pickup' : route)
export const numberLabel = (index: number) => String(index + 1).padStart(2, '0')
