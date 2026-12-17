type Section = [name: string, icon: string, pages: Record<string, string>]
export const menus: Section[] = [
  [
    '基础档案',
    'FolderOpen',
    {
      companies: '企业档案',
      sites: '实验室与产废点档案',
      storage: '暂存设施档案',
      vehicles: '车辆档案',
      people: '人员档案',
      devices: '设备档案',
      wastes: '废物分类与代码',
      contracts: '合同与资质管理',
    },
  ],
  [
    '源头溯源',
    'ScanLine',
    {
      reagents: '试剂管理',
      profiles: '产废画像',
      monitor: '产废监测',
      approval: '产废申报与审批',
      batches: '产废批次管理',
      manifests: '电子联单关联',
      trace: '全过程追溯',
    },
  ],
  [
    '收运调度',
    'Truck',
    {
      booking: '收运预约',
      forecast: '收运需求预测',
      tasks: '收运任务管理',
      dispatch: '智能派车与配载',
      routes: '路径优化',
      tracking: '车辆在途监控',
      handover: '现场计量与交接',
    },
  ],
  [
    '处置监管',
    'Recycle',
    {
      receive: '末端接收',
      stock: '入库与库存管理',
      disposal: '处置记录',
      reuse: '资源化利用',
      receipts: '处置凭证',
      destinations: '最终去向查询',
    },
  ],
  [
    '智能校验与监管',
    'ShieldCheck',
    {
      theory: '理论产废核算',
      cross: '多源计量校验',
      variance: '账实偏差分析',
      anomalies: 'AI 异常识别',
      alerts: '风险预警',
      review: '核查工单与人工复核',
      checks: '双随机抽查',
      mobile: '移动执法',
    },
  ],
  [
    '运营分析',
    'ChartNoAxesCombined',
    {
      cockpit: '综合驾驶舱',
      generation: '产废分析',
      transport: '收运与调度分析',
      treatment: '处置分析',
      risks: '风险统计',
      summary: '综合统计报表',
    },
  ],
  [
    '平台管理',
    'Settings',
    {
      messages: '政企协同',
      reports: '数据报送',
      maintenance: '设备运维',
      interfaces: '接口管理',
      models: '模型管理',
      rules: '校验规则配置',
      users: '用户与权限',
      logs: '系统审计日志',
    },
  ],
]
export const titles: Readonly<Record<string, string>> = Object.freeze({
  home: '监管工作台',
  notices: '系统公告',
  ...Object.fromEntries(menus.flatMap(([, , pages]) => Object.entries(pages))),
})
export function identify(pathname: string) {
  const [key, rawId] = pathname.replace(/^\//, '').split('/')
  const page = Object.hasOwn(titles, key) ? key : 'home'
  const pageId = rawId && /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : ''
  const section = menus.findIndex(([, , pages]) => Object.hasOwn(pages, page))
  const banner = ['plant', 'meter', 'road', 'plant', 'river', 'river', 'meter'][section] ?? 'plant'
  return { page, pageId, section, banner }
}
export type RouteInfo = ReturnType<typeof identify>
