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

export const defaultPage = 'workbench'
const business = catalog.filter(({ feature }) => feature !== 'workspace')
export const landings = business.map(({ landing, pages }) => landing ?? pages[0].id)
export const menus: Section[] = business.map(({ title, icon, pages }) => [
  title,
  icon,
  Object.fromEntries(pages.map(({ id, title }) => [id, title])),
])

export const pageOrder = [defaultPage, ...business.flatMap(({ pages }) => pages.map(({ id }) => id)), 'notices']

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

export function identify(pathname: string, search = '') {
  const [requested, rawId] = pathname.replace(/^\//, '').split('/')
  // Keep bookmarks issued before route planning and tracking shared a workbench.
  const key = ['routes', 'tracking'].includes(requested) ? 'dispatch' : requested
  const transitOnly = key === 'dispatch' && (rawId === 'in-transit' || (requested === 'tracking' && !rawId))
  const fallback = !routes.has(key)
  const page = fallback ? (requested === 'home' ? 'registry' : defaultPage) : key
  const pageId = !fallback && !transitOnly && rawId && /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : ''
  const { section, feature, banner } = routes.get(page)!
  // A focused task only changes the map. Keep the list and its filters mounted.
  const params = new URLSearchParams(search)
  const metric = params.get('metric') ?? ''
  const group = params.get('group') ?? ''
  const viewKey = page + '/' + (page === 'dispatch' ? String(transitOnly) : pageId) + search
  const hash = '#' + page + (transitOnly ? '/in-transit' : pageId ? '/' + pageId : '') + search
  return { page, pageId, section, feature, banner, transitOnly, viewKey, fallback, metric, group, hash }
}
export type RouteInfo = ReturnType<typeof identify>
