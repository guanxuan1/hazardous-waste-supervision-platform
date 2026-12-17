export const chapters = [
  { id: 'top', title: '门户首页' },
  { id: 'flow', title: '业务流程' },
  { id: 'modules', title: '功能导航' },
] as const

export type Chapter = (typeof chapters)[number]['id']

export const modules = [
  { route: 'companies', name: '基础档案', detail: '企业、实验室与设备', image: 'plant', focal: 82 },
  { route: 'trace', name: '源头溯源', detail: '申报、批次与联单', image: 'meter', focal: 74 },
  { route: 'dispatch', name: '收运调度', detail: '预约、派车与轨迹', image: 'road', focal: 87 },
  { route: 'receive', name: '处置监管', detail: '签收、入库与回执', image: 'plant', focal: 98 },
  { route: 'alerts', name: '智能校验与监管', detail: '风险预警与工单复核', image: 'meter', focal: 100 },
  { route: 'cockpit', name: '运营分析', detail: '驾驶舱与统计报表', image: 'river', focal: 77 },
  { route: 'users', name: '平台管理', detail: '权限、接口与运维', image: 'river', focal: 30 },
] as const

export const stages = [
  {
    title: '产废申报',
    route: 'approval',
    link: '查看产废申报',
    detail: '选择产废企业和实验室，\n填报废物类别、数量与暂存位置。',
    image: 'meter',
    focal: 77,
  },
  {
    title: '收运交接',
    route: 'handover',
    link: '查看交接记录',
    detail: '核对收运车次与产废批次，\n记录交接人、时间和现场重量。',
    image: 'road',
    focal: 85,
  },
  {
    title: '到厂签收',
    route: 'receive',
    link: '查看接收记录',
    detail: '核对入厂重量与交接记录。\n发现偏差后，调阅双方计量凭据。',
    image: 'plant',
    focal: 88,
  },
  {
    title: '处置回执',
    route: 'receipts',
    link: '查阅处置凭证',
    detail: '按批次核对处置方式和处置量，\n查阅对应凭证，确认最终去向。',
    image: 'river',
    focal: 66,
  },
] as const

export type ImsRoute = 'home' | (typeof modules)[number]['route'] | (typeof stages)[number]['route']
export const imsHref = (route: ImsRoute) => '/ims/#' + route
export const numberLabel = (index: number) => String(index + 1).padStart(2, '0')
export const wrapStage = (index: number) => ((index % stages.length) + stages.length) % stages.length

export function stageAtProgress(progress: number): number {
  return Math.round(Math.min(1, Math.max(0, progress)) * (stages.length - 1))
}
