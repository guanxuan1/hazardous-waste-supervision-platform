import * as ui from '../../components/operations/ui.js'
import { batchDetail, alertDetail } from './business.js'
import { openLogisticsAction } from '../logistics/logistics.js'
import { titles, type RouteInfo } from '../../router/navigation'
import { businessEnd, workbenchTitle } from '../../router/audience'
import type { Account, Alert, Collection, Snapshot } from './api/supervision.api'
import { useWorkspace } from './stores/workspace'

/** One command context per loaded revision. Stale dialogs cannot adopt a newer version. */
export function operations(state: Snapshot, actor: Account, route: RouteInfo, refresh: () => void) {
  const { role } = actor
  const context = {
    ...ui,
    ...state,
    ...route,
    role,
    actorName: actor.name,
    actorCompany: actor.company,
    actorScope: state.demoJurisdiction && businessEnd(actor) === '环境分局端'
      ? state.demoJurisdiction
      : state.demoJurisdiction && businessEnd(actor) === '产业中心端' && actor.company === '园区监管中心'
        ? state.demoJurisdiction + '产业中心' : actor.company || state.demoJurisdiction || actor.zone,
    titles: { ...titles, workbench: workbenchTitle(actor) } as typeof titles,
    refresh,
    can: (...roles: string[]) => role === '演示管理员' || roles.includes(role),
    act: async (action: string, key: Collection, id: string, fields: Record<string, unknown> = {}) => {
      const saved = await useWorkspace.getState().submit({ action, key, id, fields }, state.version)
      context.toast('已保存，相关记录已同步')
      return saved
    },
    alert: (row: Alert): void => alertDetail(row, context),
    detail: (id: string): void => batchDetail(id, context),
    next: (action: string, id: string): void => openLogisticsAction(action, id, context),
    go: (hash: string) => {
      location.hash = hash
    },
    reload: useWorkspace.getState().load,
  }
  return context
}
export type Operations = ReturnType<typeof operations>

export type View = { context: Operations }
