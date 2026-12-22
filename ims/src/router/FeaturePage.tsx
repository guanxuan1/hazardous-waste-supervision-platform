import { Component, type ComponentType, type ReactNode } from 'react'
import { OperationPage, type Renderer } from '../components/operations/OperationPage'
import type { Operations } from '../features/supervision/operations'
import { defaultPage, identify, titles } from './navigation'

type Props = { context: Operations }
const components = import.meta.glob<{ default: ComponentType<Props> }>('../features/*/pages/*Page.tsx', {
  eager: true,
})
const controllers = import.meta.glob<{ default: Renderer }>('../features/*/pages/*Page.js', { eager: true })

// Only pre-registered menus can select a module. Never import a path from a URL.
function resolvePage(page: string): ComponentType<Props> {
  const { feature } = identify(page)
  const path = `../features/${feature}/pages/${page[0].toUpperCase()}${page.slice(1)}Page`
  const component = components[path + '.tsx']
  if (component) return component.default
  const render = controllers[path + '.js']?.default
  return function Operation({ context }) {
    return <OperationPage context={context} render={render} />
  }
}
const pages = Object.fromEntries(Object.keys(titles).map((page) => [page, resolvePage(page)]))

export class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="panel stack" role="alert">
        页面加载失败，请刷新重试。
        <a className="btn ghost" href={'#' + defaultPage}>
          返回监管工作台
        </a>
        <button className="btn" onClick={() => location.reload()}>
          刷新页面
        </button>
      </div>
    )
  }
}
export function FeaturePage({ context }: Props) {
  const Page = pages[context.page]
  return (
    <PageBoundary key={context.viewKey}>
      <Page context={context} />
    </PageBoundary>
  )
}
