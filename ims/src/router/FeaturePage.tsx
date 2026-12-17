import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { OperationPage, type Renderer } from '../components/operations/OperationPage'
import type { Operations } from '../features/supervision/operations'
import { identify, titles } from './navigation'

type Props = { context: Operations }
const components = import.meta.glob<{ default: ComponentType<Props> }>('../features/*/pages/*Page.tsx')
const controllers = import.meta.glob<{ default: Renderer }>('../features/*/pages/*Page.js')

// Only pre-registered menus can select a module. Never import a path from a URL.
function loadPage(page: string) {
  const { feature } = identify(page)
  const path = `../features/${feature}/pages/${page[0].toUpperCase()}${page.slice(1)}Page`
  const component = components[path + '.tsx']
  if (component) return lazy(component)
  return lazy(async () => {
    const { default: render } = await controllers[path + '.js']()
    return {
      default: ({ context }: Props) => <OperationPage context={context} render={render} />,
    }
  })
}
const pages = Object.fromEntries(Object.keys(titles).map((page) => [page, loadPage(page)]))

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
        <a className="btn ghost" href="#home">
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
    <PageBoundary key={context.page + '/' + context.pageId}>
      <Suspense
        fallback={
          <div className="panel muted" role="status" data-page-loading>
            正在读取页面…
          </div>
        }
      >
        <Page context={context} />
      </Suspense>
    </PageBoundary>
  )
}
