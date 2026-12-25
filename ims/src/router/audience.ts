import { businessEnd, landingFor, type Identity } from '../../../frontend/src/components/account/audience'
import { identify, menus, titles } from './navigation'

export { businessEnd, landingFor }
type Item = { path: string; title: string }
export type BusinessModule = { name: string; icon: string; items: Item[] }
type Link = string | [path: string, title: string]
const group = (name: string, icon: string, ...links: Link[]): BusinessModule => ({
  name, icon,
  items: links.map(link => typeof link === 'string'
    ? { path: link, title: titles[link] }
    : { path: link[0], title: link[1] }),
})
const pages = (landing: string) => Object.keys(menus.find(([, , items]) => Object.hasOwn(items, landing))![2])
const archives = pages('registry')
const trace = pages('traceability')
const analysis = pages('analysis')
const supervision = pages('supervision')
const platform = pages('platform')
const disposal = pages('disposalOverview').filter(id => id !== 'outfall')
const dispatch: Link = ['cockpit/screen', '调度驾驶舱']
const messages = group('消息中心', 'Bell', ['messages', '业务消息'], 'notices', 'alerts')
const records: Link[] = [['water/filing', '基本信息'], ['water/change', '信息变更'], ['water/agreement', '合同管理']]
const documents: Link[] = [['water/annual', '申报计划'], ['outfall/quality', '检测报告']]
const water: Link[] = [...records, ...documents, ['water/manifest', '收水联单'],
  ['water/monthly', '储水能耗'], ['outfall/outlet', '处理排放']]
const oversight: Link[] = [['governance/gate', '准入核查'], ['governance/bills', '运营对账']]
const producer = [
  group('企业档案', 'FolderOpen', ...archives.filter(id => id !== 'vehicles'), ...records),
  group('产废申报', 'ClipboardList', ['approval', '危废申报'], ...documents, 'reagents', 'profiles', 'monitor', ['outfall/outlet', '排放记录']),
  group('收运预约', 'Truck', ['water/pickup', '拉水申请'], ['batches', '危废预约与交接']),
  group('联单追溯', 'ScanLine', 'traceability', 'manifests', ['water/manifest', '收水联单'], 'receipts', 'destinations'),
  group('台账报表', 'ChartNoAxesCombined', 'generation', 'balance', ['water/monthly', '储水能耗'], ['governance/bills', '对账确认'], 'summary'),
  messages,
]
const processor = [
  group('基础档案', 'FolderOpen', ...archives.filter(id => !['sites', 'storage', 'labs'].includes(id))),
  group('业务受理', 'ClipboardCheck', ['outfall/pickup', '收水受理'], ['water/agreement', '转移合同'], ['water/annual', '关联计划'], 'batches'),
  group('收运调度', 'Truck', dispatch, ['cockpit/screen?view=driver', '司机任务'], ['cockpit/screen?view=handover', '现场交接'], 'manifests', ['water/manifest', '收水联单'], 'traceability'),
  group('处置管理', 'Recycle', ...disposal, ['outfall/outlet', '处理排放'], ['governance/bills', '发起对账']),
  group('运营分析', 'ChartNoAxesCombined', ...analysis),
  messages,
]
const branch = [
  group('辖区档案', 'FolderOpen', ...archives),
  group('业务审批', 'ClipboardCheck', ['approval', '危废审批'], ['workbench', '分局待办'], ...records, ...documents,
    ['water/pickup', '收水核查'], ['governance/gate', '准入核查']),
  group('源头溯源', 'ScanLine', ...trace.filter(id => !['approval','water'].includes(id)), ['water/manifest', '收水联单']),
  group('收运监管', 'Truck', ['cockpit/screen', '收运监控'], ['outfall/pickup', '收水记录'], ...disposal, ['outfall/outlet', '排放记录']),
  group('智能校验与监管', 'ShieldCheck', ...supervision, 'rules', 'models', 'messages'),
  group('统计分析', 'ChartNoAxesCombined', ...analysis, ['water/monthly', '储水能耗']),
]
const center = [
  group('基础档案', 'FolderOpen', ...archives),
  group('源头溯源', 'ScanLine', ...trace.filter(id => id !== 'water'), ...water),
  group('收运调度', 'Truck', dispatch, ['outfall/pickup', '拉水申请'], ...disposal),
  group('智能校验与监管', 'ShieldCheck', ...supervision, ...oversight),
  group('运营分析', 'ChartNoAxesCombined', ...analysis, ['governance/metrics', '运营验收'], ['governance/decisions', '改派复盘']),
  group('平台管理', 'Settings', ...platform, ['governance/matrix', '规则矩阵']),
]

function catalog(actor: Identity) {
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
  if (page === 'workbench' || role === '演示管理员') return true
  if (page === 'analysis' && id === 'trial') return end === '产业中心端'
  if (page === 'notices' || page === 'messages') return true
  if (page === 'water' || page === 'outfall') {
    if (!id || /^YW-/.test(id) || ['pickup', 'manifest'].includes(id)) return true
    if (end !== '处置企业端') return true
    return ['agreement','annual','outlet'].includes(id)
  }
  if (page === 'governance') {
    if (/^(YW|PC)-/.test(id)) return true
    if (['matrix', 'metrics', 'decisions'].includes(id)) return end === '产业中心端'
    if (['bills','eligible','confirm','paid','adjust'].includes(id)) return end !== '环境分局端'
    return true
  }
  if (page === 'dispatch') {
    const view = params.get('view') || (['cockpit','dispatch'].includes(first) ? '' : first)
    if (end === '产废企业端') return ['tracking', 'booking', 'handover'].includes(view) || (!view && !!(params.get('id') || first === 'dispatch' && id))
    if (end === '环境分局端' && ['routes', 'campus', 'booking', 'driver', 'weekly'].includes(view)) return false
    return true
  }
  return catalog(actor).some(mod => mod.items.some(item => item.path.split('/')[0] === page))
}

export function modulesFor(actor: Identity) {
  return catalog(actor)
    .map(mod => ({ ...mod, items: mod.items.filter(item => canVisit(actor, item.path)) }))
    .filter(mod => mod.items.length)
}

export function activeModule(modules: BusinessModule[], target: string) {
  const { page, path, id } = address(target)
  const exact = modules.find(mod => mod.items.some(item => item.path.split('?')[0] === path))
  if (exact) return exact
  if (page === 'outfall' || page === 'water') {
    const kind = id || (page === 'outfall' ? 'pickup' : 'filing')
    const alias = modules.find(mod => mod.items.some(item => item.path.endsWith('/' + kind)))
    if (alias) return alias
  }
  if (page === 'dispatch') return modules.find(mod => mod.items.some(item => item.path.startsWith('cockpit/screen')))
  if (page === 'governance' && ['eligible', 'confirm', 'paid', 'adjust'].includes(id))
    return modules.find(mod => mod.items.some(item => item.path === 'governance/bills'))
  return modules.find(mod => mod.items.some(item => item.path.split('/')[0] === page))
}

export function workbenchTitle(actor: Identity) {
  switch (businessEnd(actor)) {
    case '产废企业端': return '企业业务总览'
    case '处置企业端': return '收运与处置待办'
    case '环境分局端': return '辖区监管待办'
    case '产业中心端': return '产业中心工作台'
    default: return '监管工作台'
  }
}
