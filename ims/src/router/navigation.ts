type Menu = {
  order: number
  title: string
  icon: string
  banner: string
  pages: { id: string; title: string }[]
}
type Section = [name: string, icon: string, pages: Record<string, string>]

const files = import.meta.glob<Menu>('../features/*/menu.json', { eager: true, import: 'default' })
const catalog = Object.entries(files)
  .map(([path, menu]) => ({ ...menu, feature: path.split('/').at(-2)! }))
  .sort((a, b) => a.order - b.order)
const sidebar = catalog.filter(({ feature }) => feature !== 'workspace')

export const menus: Section[] = sidebar.map(({ title, icon, pages }) => [
  title,
  icon,
  Object.fromEntries(pages.map((p) => [p.id, p.title])),
])

const routes = new Map(
  catalog.flatMap((menu) =>
    menu.pages.map(
      ({ id, title }) =>
        [id, { title, feature: menu.feature, section: sidebar.indexOf(menu), banner: menu.banner }] as const,
    ),
  ),
)
export const titles: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(Array.from(routes, ([id, info]) => [id, info.title])),
)

export function identify(pathname: string) {
  const [requested, rawId] = pathname.replace(/^\//, '').split('/')
  // Keep bookmarks issued before route planning and tracking shared a workbench.
  const key = ['routes', 'tracking'].includes(requested) ? 'dispatch' : requested
  const transitOnly = key === 'dispatch' && (rawId === 'in-transit' || (requested === 'tracking' && !rawId))
  const page = routes.has(key) ? key : 'home'
  const pageId = !transitOnly && rawId && /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : ''
  const { section, feature, banner } = routes.get(page)!
  // A focused task only changes the map. Keep the list and its filters mounted.
  const viewKey = page + '/' + (page === 'dispatch' ? String(transitOnly) : pageId)
  return { page, pageId, section, feature, banner, transitOnly, viewKey }
}
export type RouteInfo = ReturnType<typeof identify>
