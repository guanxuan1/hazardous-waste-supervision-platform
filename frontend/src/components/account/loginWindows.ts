// Independent, same-port origins keep each role's session separate.
export const workspaces = [
  { host: 'desk1.localhost', id: 'demo01', name: '产废企业端', work: '年度计划、收运预约、联单对账', icon: 'factory' },
  { host: 'desk2.localhost', id: 'demo05', name: '处置企业端', work: '业务受理、整车接收、处理回执', icon: 'recovery' },
  { host: 'desk3.localhost', id: 'demo02', name: '环境局端', work: '准入审核、计划审批、收运核查、网格巡查', icon: 'shield' },
  { host: 'desk4.localhost', id: 'demo08', name: '产业中心端', work: '车次编排、派车、运营分析', icon: 'center' },
  { host: 'driver.localhost', id: 'driver', name: '司机移动端', work: '接单、现场核量、交接', icon: 'mobile' },
] as const

export const driverWindow = workspaces.findIndex(item => item.id === 'driver') + 1

export function workspaceNumber(host = location.hostname) {
  return workspaces.findIndex(item => item.host === host) + 1
}

export function supportsWorkspaces(host = location.hostname) {
  return host === '127.0.0.1' || host === 'localhost' || workspaceNumber(host) !== 0
}

export function workspaceUrl(number: number, quick: boolean) {
  const { host, id } = workspaces[number - 1]
  const target = id === 'driver' ? '/driver/' : '/#login'
  const url = new URL(quick ? '/#join' : target, location.origin)
  url.hostname = host
  return url.href
}
