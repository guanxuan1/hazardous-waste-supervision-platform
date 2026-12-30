import { Component, type ComponentType, type ReactNode } from 'react'
import { OperationPage, type Renderer } from '../components/operations/OperationPage'
import type { Operations } from '../features/supervision/operations'
import { components, controllers } from './pageEntries'
import { defaultPage, titles } from './navigation'

type Props = { context: Operations }

function resolvePage(page: string): ComponentType<Props> {
  const component: ComponentType<Props> | undefined = components[page]
  if (component) return component
  const render: Renderer = controllers[page]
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
          返回基础档案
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
