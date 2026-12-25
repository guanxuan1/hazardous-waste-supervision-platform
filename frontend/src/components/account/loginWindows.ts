// A window identifies a browser cookie scope, never a permission or an account.
export const workspaces = [
  { name: '产废企业', work: '入驻、报备、申请拉水及确认对账', icon: 'factory',
    example: '东部演示可从下方注册东部园区企业，审核通过后用信用代码和注册密码登录。' },
  { name: '环境分局', work: '审核入驻与计划，核查类别和资质', icon: 'shield',
    example: '东部园区可选择“环境分局端”审批。其他辖区请使用对应分局的审批账号。' },
  { name: '中心调度', work: '回复作业时间，安排车辆与驾驶员', icon: 'center',
    example: '请输入处理中心分配的调度员账号。首次演示可先在窗口 5 由企业主添加员工。' },
  { name: '司机收水', work: '接单、到达、上传影像及现场计量', icon: 'truck',
    example: '东部司机王磊使用 demo04 和本机管理员分发的口令，仅能办理本人订单。' },
  { name: '处置接收', work: '确认合同、接收、回执及对账', icon: 'recovery',
    example: '东部演示请输入“东莞东部处理中心（模拟）”，首次使用企业认证电话登录。上方处置企业端为西部中心。' },
  { name: '产业中心', work: '跟踪联单、监管预警与统计分析', icon: 'chart',
    example: '选择“产业中心端”查看联单和统计。受理、派车与接收由签约处理中心办理。' },
] as const

export function workspaceNumber(host = location.hostname) {
  return Number(/^desk([1-6])\.localhost$/.exec(host)?.[1] ?? 0)
}

export function supportsWorkspaces() {
  return location.hostname === '127.0.0.1' || location.hostname === 'localhost' || workspaceNumber() !== 0
}

export function workspaceUrl(number: number) {
  const url = new URL('/#login', location.origin)
  url.hostname = 'desk' + number + '.localhost'
  return url.href
}
