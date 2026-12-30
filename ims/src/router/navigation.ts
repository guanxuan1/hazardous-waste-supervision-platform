type Menu = {
  order: number
  title: string
  icon: string
  banner: string
  landing?: string
  pages: { id: string; title: string }[]
}
type Section = [name: string, icon: string, pages: Record<string, string>]

const files = import.meta.glob<Menu>('../features/*/menu.json', { eager: true, import: 'default' })
const catalog = Object.entries(files)
  .map(([path, menu]) => ({ ...menu, feature: path.split('/').at(-2)! }))
  .sort((a, b) => a.order - b.order)

export const defaultPage = 'registry'
const business = catalog.filter(({ feature }) => feature !== 'workspace')
export const landings = business.map(({ landing, pages }) => landing ?? pages[0].id)
export const menus: Section[] = business.map(({ title, icon, pages }) => [
  title,
  icon,
  Object.fromEntries(pages.map(({ id, title }) => [id, title])),
])

const routes = new Map(
  catalog.flatMap((menu) =>
    menu.pages.map(
      ({ id, title }) =>
        [id, { title, feature: menu.feature, section: business.indexOf(menu), banner: menu.banner }] as const,
    ),
  ),
)
export const titles: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(Array.from(routes, ([id, info]) => [id, info.title])),
)

// Bookmarks and inter-module links are addresses inside the one dispatch screen.
export const dispatchViews = {
  booking: '收运预约',
  forecast: '收运需求预测',
  tasks: '收运任务看板',
  routes: '收运任务工作台',
  handover: '现场计量与交接',
  weekly: '收运周计划',
  campus: '园区调度沙盘',
  driver: '司机任务反馈',
}
export const dispatchGroups = [
  { name: '调度总览', views: ['tasks'] },
  { name: '预测与计划', views: ['forecast', 'weekly'] },
  { name: '预约与派车', views: ['booking', 'routes', 'campus'] },
  { name: '执行与签收', views: ['driver', 'handover'] },
] as const satisfies readonly { name: string; views: readonly (keyof typeof dispatchViews)[] }[]

const dispatchEntries = [...Object.keys(dispatchViews), 'dispatch', 'tracking']
export function dispatchTarget(pathname: string, search: string) {
  const [entry, id] = pathname.replace(/^\//, '').split('/')
  const params = new URLSearchParams(search)
  if (entry !== 'dispatch') params.set('view', entry)
  if (id && /^[a-zA-Z0-9_-]+$/.test(id)) params.set('id', id)
  return '/cockpit/screen' + (params.size ? '?' + params.toString() : '')
}

export function identify(pathname: string, search = '') {
  const [requested, rawId] = pathname.replace(/^\//, '').split('/')
  // Preserve printed batch QR codes and bookmarks issued before the graph became the only trace view.
  const key =
    requested === 'trace' ? 'traceability' : dispatchEntries.includes(requested) ? 'dispatch' : requested
  const transitOnly = key === 'dispatch' && (rawId === 'in-transit' || (requested === 'tracking' && !rawId))
  const retiredBatch = key === 'traceability' && /^PC-/i.test(rawId || '')
  const fallback = !routes.has(key) || retiredBatch
  const page = fallback ? (requested === 'home' ? 'registry' : defaultPage) : key
  const pageId = !fallback && !transitOnly && rawId && /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : ''
  const { section, feature, banner } = routes.get(page)!
  const params = new URLSearchParams(search)
  const metric = params.get('metric') ?? ''
  const group = params.get('group') ?? ''
  // Keep the selected batch and graph filters when switching between the graph and its list.
  const traceList = page === 'traceability' && params.get('view') === 'list'
  const viewSearch = traceList && params.size === 1 ? '' : search
  const viewKey = page + '/' + (page === 'dispatch' ? String(transitOnly) : pageId) + viewSearch
  const hash = '#' + page + (transitOnly ? '/in-transit' : pageId ? '/' + pageId : '') + search
  return {
    page,
    pageId,
    section,
    feature,
    banner,
    transitOnly,
    viewKey,
    fallback,
    metric,
    group,
    hash,
    traceList,
  }
}
export type RouteInfo = ReturnType<typeof identify>
