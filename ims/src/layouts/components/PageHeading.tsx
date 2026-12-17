import { Icon } from '../../components/icons/Icon'
import { useWorkspace } from '../../features/supervision/stores/workspace'
import type { Operations } from '../../features/supervision/operations'
import { menus, titles } from '../../router/navigation'
import { Refresh, ScopeControls } from './ScopeControls'

export function PageHeading({ context }: { context: Operations }) {
  const { page, section, feature } = context
  const updated = useWorkspace((s) => s.updated)
  return (
    <div className="heroBar">
      <div>
        <h1>{titles[page]}</h1>
        <div className="caption">
          {page === 'home' ? (
            <>
              <i />
              演示数据　{updated} 更新
            </>
          ) : (
            <>
              <a href="#home">工作台</a>
              <Icon name="ChevronRight" size={13} />
              {menus[section]?.[0] || '平台消息'}
              <Icon name="ChevronRight" size={13} />
              {titles[page]}
            </>
          )}
        </div>
      </div>
      {page === 'home' || feature === 'analysis' ? <ScopeControls context={context} /> : <Refresh />}
    </div>
  )
}
