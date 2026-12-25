// The login selector and independent windows share one order. Only a successful login grants access.
export const workspaces = [
  { id: 'demo01', name: '产废企业端', work: '企业报备、收运申请与确认对账', icon: 'factory' },
  { id: 'demo05', name: '处置企业端', work: '业务受理、收运调度与处置回执', icon: 'recovery' },
  { id: 'demo02', name: '环境分局端', work: '属地审批、资质核验与异常复核', icon: 'shield' },
  { id: 'demo08', name: '产业中心端', work: '联单跟踪、监管预警与运营分析', icon: 'center' },
] as const

export function workspaceNumber(host = location.hostname) {
  return Number(/^desk([1-4])\.localhost$/.exec(host)?.[1] ?? 0)
}

export function supportsWorkspaces() {
  return location.hostname === '127.0.0.1' || location.hostname === 'localhost' || workspaceNumber() !== 0
}

export function workspaceUrl(number: number) {
  const url = new URL('/#login', location.origin)
  url.hostname = 'desk' + number + '.localhost'
  return url.href
}
