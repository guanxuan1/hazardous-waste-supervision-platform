// Both entry points use the authenticated identity. Account type alone does not determine a business role.
export type Identity = string | { role: string; type?: string; company?: string; companyId?: string }
export type BusinessEnd = '产废企业端' | '处置企业端' | '环境分局端' | '产业中心端' | '访客' | '未授权'

export function businessEnd(actor: Identity): BusinessEnd {
  const role = typeof actor === 'string' ? actor : actor.role
  switch (role) {
    case '企业经办人':
      return '产废企业端'
    case '调度员':
      if (typeof actor !== 'string' && actor.type === 'platform' &&
          actor.company === '园区监管中心' && !actor.companyId) return '产业中心端'
      return '处置企业端'
    case '驾驶员':
      return '产业中心端'
    case '处置员':
      return '处置企业端'
    case '网格员':
    case '核查员':
    case '复核员':
    case '审批员':
      return '环境分局端'
    case '运维员':
    case '演示管理员':
      return '产业中心端'
    case '访客':
      return '访客'
    default:
      return '未授权'
  }
}

const home: Record<BusinessEnd, string> = {
  产废企业端: 'workbench',
  处置企业端: 'workbench',
  环境分局端: 'supervision',
  产业中心端: 'analysis',
  访客: '',
  未授权: 'workbench',
}

export function landingFor(actor: Identity) {
  if ((typeof actor === 'string' ? actor : actor.role) === '驾驶员') return 'workbench'
  if ((typeof actor === 'string' ? actor : actor.role) === '网格员') return 'grid'
  return home[businessEnd(actor)]
}
