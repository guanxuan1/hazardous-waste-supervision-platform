import { businessEnd, landingFor, type Identity } from '../../../frontend/src/components/account/audience'
import { identify, titles } from './navigation'

export { businessEnd, landingFor }
export type Item = { path: string; title: string }
export type BusinessModule = {
  name: string
  icon: string
  items: Item[]
  columns?: [string, string, number]
}
type Link = string | [path: string, title: string]
const group = (name: string, icon: string, ...links: Link[]): BusinessModule => ({
  name, icon,
  items: links.map(link => typeof link === 'string'
    ? { path: link, title: titles[link] }
    : { path: link[0], title: link[1] }),
})
const agreement: Link = ['water/agreement', '转移合同']
const manifest: Link = ['water/manifest', '收水联单']
const trace = 'traceability'
const bills: Link = ['governance/bills', '联单对账']
const desk = group('工作台', 'Gauge', ['workbench', '业务待办'])
const tracing = group('联单追溯', 'ScanLine', trace, manifest, ['outfall/outlet', '处理去向'])
const producer = [
  desk,
  group('企业档案', 'FolderOpen', ['water/filing', '入驻与报备'], ['companies', '企业信息'], agreement),
  group('计划与收运', 'Truck', ['water/annual', '年度转移计划'], ['water/pickup', '收运申请']),
  tracing,
  group('台账与对账', 'ChartNoAxesCombined', ['analysis', '业务台账'], bills),
]
const processor = [
  desk,
  group('业务受理', 'ClipboardCheck', ['outfall/pickup', '收运受理'], ['water/agreement', '合同确认']),
  group('整车接收', 'Truck', ['receive', '到厂核验与接收']),
  group('处置管理', 'Recycle', ['disposal', '处理记录与回执'], bills),
  tracing,
  group('运营分析', 'ChartNoAxesCombined', ['analysis', '接收与处置统计']),
]
const branch: BusinessModule[] = [
  group('监管总览', 'Gauge', 'supervision'),
  group('辖区档案', 'FolderOpen', 'registry', 'companies', agreement),
  group('业务审批', 'ClipboardCheck', ['workbench', '审批待办'], ['water/filing', '准入审核'],
    ['water/change', '变更审核'], ['water/annual', '计划审批'],
    ['water/pickup', '收运核查']),
  tracing,
  group('收运监管', 'Truck', ['cockpit/screen', '调度监控'], ['receive', '整车接收记录']),
  { ...group('智能监管', 'ShieldCheck', 'quarter', 'cross', ['variance', '现场偏差分析'],
    'signals', 'alerts', 'grid', ['review', '核查与复核']), columns: ['数据校验', '风险处置', 3] },
  group('统计分析', 'ChartNoAxesCombined', ['analysis', '收运与处置统计']),
]
const center: BusinessModule[] = [
  group('运营总览', 'ChartNoAxesCombined', ['analysis', '运营总览']),
  { ...group('基础档案', 'FolderOpen', 'registry', 'companies', 'sites', 'vehicles', 'people', 'devices'),
    columns: ['单位与站点', '人员与装备', 3] },
  group('收运调度', 'Truck', ['cockpit/screen', '调度大屏'], ['water/pickup', '收运调度台账']),
  group('联单追溯', 'ScanLine', trace, manifest, ['governance/gate', '证据查询']),
  group('风险校验', 'ShieldCheck', 'alerts', 'cross', ['variance', '现场偏差分析']),
  { ...group('平台管理', 'Settings', 'platform', 'maintenance', 'rules', 'models', 'users', 'logs'),
    columns: ['平台与规则', '模型与权限', 3] },
]
const driver = [
  group('任务', 'Truck', ['workbench', '我的任务']),
  group('作业', 'ClipboardCheck', ['water/pickup', '站点作业']),
  group('联单', 'ScanLine', manifest, trace),
  group('通知', 'Bell', ['messages', '作业通知']),
]

export function utilityGroups(actor: Identity) {
  const role = typeof actor === 'string' ? actor : actor.role
  const end = businessEnd(actor)
  const notices: Item[] = []
  if (!['驾驶员', '网格员'].includes(role) && end !== '访客' && end !== '未授权') {
    notices.push({ path: 'messages', title: '业务通知' })
    if (end === '产废企业端' || end === '处置企业端') notices.push({ path: 'alerts', title: '关联工单' })
    else notices.unshift({ path: 'alerts', title: '风险预警' })
  }
  const account: Item[] = []
  if (end === '处置企业端') account.push({ path: 'companies', title: '单位信息' })
  if (end === '产业中心端' && role !== '驾驶员') account.push({ path: 'workbench', title: '我的待办' })
  return { notices, account }
}

function catalog(actor: Identity) {
  if ((typeof actor === 'string' ? actor : actor.role) === '网格员') return [group('网格巡查','MapPin','grid')]
  if ((typeof actor === 'string' ? actor : actor.role) === '驾驶员') return driver
  switch (businessEnd(actor)) {
    case '产废企业端': return producer
    case '处置企业端': return processor
    case '环境分局端': return branch
    case '产业中心端': return center
    default: return []
  }
}

function address(target: string) {
  const [path, search] = target.replace(/^[#/]+/, '').split('?')
  const [first, id = ''] = path.split('/')
  const screen = first === 'cockpit' && id === 'screen'
  const route = identify(screen ? 'dispatch' : path, search)
  return { ...route, path, first, id, params: new URLSearchParams(search) }
}

// Pages and commands are independently checked. URLs are never a source of identity or data access.
export function canVisit(actor: Identity, target: string): boolean {
  const { page, fallback, first, id, params } = address(target)
  if (fallback) return false
  const end = businessEnd(actor)
  const role = typeof actor === 'string' ? actor : actor.role
  if (end === '访客' || end === '未授权') return false
  if (role === '网格员') return page === 'grid' && !id
  if (page === 'workbench' || page === 'messages') return true
  // Moving a link to the bell or account menu must not change direct URL access.
  const { notices, account } = utilityGroups(actor)
  const links = [...catalog(actor).flatMap(mod => mod.items), ...notices, ...account]
  if (page === 'water' || page === 'outfall') {
    if (!id || /^YW-[A-Za-z0-9-]+$/.test(id)) return true
    if (id === 'closure') return end === '产废企业端' || end === '环境分局端'
    return links.some(item => item.path === 'water/' + id || item.path === 'outfall/' + id)
  }
  if (page === 'governance') {
    if (/^YW-[A-Za-z0-9-]+$/.test(id)) return true
    if (id === 'gate') return end === '产业中心端' && role !== '驾驶员'
    return ['bills','eligible','confirm','paid','adjust'].includes(id) && (end === '产废企业端' || end === '处置企业端')
  }
  if (page === 'dispatch') {
    return ['cockpit','dispatch'].includes(first) && (!id || id === 'screen') &&
      !params.get('view') && links.some(link => link.path === 'cockpit/screen')
  }
  if (page === 'analysis' && id) return false
  return links.some(item => item.path.split('/')[0] === page)
}

export function modulesFor(actor: Identity) {
  return catalog(actor)
    .map(mod => ({ ...mod, items: mod.items.filter(item => canVisit(actor, item.path)) }))
    .filter(mod => mod.items.length)
}

export function activeItem(modules: BusinessModule[], target: string) {
  const { page, path, id } = address(target)
  const items = modules.flatMap(group => group.items)
  const exact = items.find(item => item.path === path)
  if (exact) return exact
  if (page === 'water' || page === 'outfall') {
    const kind = id || (page === 'outfall' ? 'pickup' : 'filing')
    if (kind === 'closure') {
      const bureau = items.some(item => item.path === 'supervision')
      return items.find(item => item.path === (bureau ? 'workbench' : 'water/filing'))
    }
    return items.find(item => item.path.endsWith('/' + kind))
  }
  if (page === 'dispatch') return items.find(item => item.path === 'cockpit/screen')
  if (page === 'governance' && ['eligible', 'confirm', 'paid', 'adjust'].includes(id))
    return items.find(item => item.path === 'governance/bills')
  return items.find(item => item.path.split('/')[0] === page)
}

export function activeModule(modules: BusinessModule[], target: string) {
  const item = activeItem(modules, target)
  return item && modules.find(mod => mod.items.includes(item))
}

export function workbenchTitle(actor: Identity) {
  if ((typeof actor === 'string' ? actor : actor.role) === '驾驶员') return '我的收运任务'
  switch (businessEnd(actor)) {
    case '产废企业端': return '企业业务总览'
    case '处置企业端': return '受理与处置待办'
    case '环境分局端': return '辖区监管待办'
    case '产业中心端': return '产业中心工作台'
    default: return '监管工作台'
  }
}
