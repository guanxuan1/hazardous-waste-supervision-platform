import type { Row } from '../supervision/api/supervision.api'

export const applicationTypes:Record<string,string> = {
  filing:'入驻与报备', change:'信息变更', closure:'企业注销', agreement:'转移合同', annual:'年度转移计划', pickup:'收运申请',
}

export interface WaterEvent {
  action:string
  time:string
  role:string
  organization?:string
  note?:string
}
export interface Application extends Row {
  kind:string
  company:string
  destination?:string
  taskLabel?:string
  taskRole?:string
  recipient?:string
  legacyPickup?:boolean
  canManageTransport?:boolean
  handoverReview?:string
  handoverAlert?:string
  repliedAt?:string
  withdrawnAt?:string
  submission?:number
  mine?:boolean
  dueDay?:string
  transferDueDay?:string
  overdue?:boolean
  transferOverdue?:boolean
  billing?:string
  events?:WaterEvent[]
  reference?:string
  workDay?:string
  manifestNo?:string
  receipt?:string
  tripNo?:string
  plate?:string
  station?:string
  filingReceipt?:string
  evidence?:{ photo?:boolean; closed?:boolean }
}

export function applications(rows: Row[]) {
  return rows.filter((r): r is Application =>
    'kind' in r && typeof r.kind === 'string' && Object.hasOwn(applicationTypes, r.kind))
}

export const overdue = (r:Application)=>Boolean(r.overdue || r.transferOverdue)
export const latest = (r:Application)=>r.events?.at(-1)
export const pendingTask = (r:Application)=>Boolean(r.taskLabel && r.taskRole)
export function deadline(r:Application) {
  const dates = []
  if (r.dueDay && (r.status==='审核中'||r.status==='处理中心确认'&&!r.repliedAt)) dates.push((r.kind==='pickup'?'回复 ':'反馈 ')+r.dueDay)
  if (r.transferDueDay && ['处理中心确认','待确认时段','待调度','待转移','转移中'].includes(r.status)) dates.push('转运 '+r.transferDueDay)
  return dates.join(' · ')
}
export function original(r:Application,role:string) {
  const center = role==='处置员'||role==='驾驶员'||(role==='调度员'&&r.mine)
  const path= r.kind==='quality'||(r.kind==='pickup'&&center)?'outfall/':'water/'
  return path+encodeURIComponent(r.id)
}
export function actionPath(r:Application,role:string) {
  // The original pickup keeps the next driver action available after each refresh.
  if(r.kind==='pickup' && r.status==='已接收' && (role==='处置员' || role==='企业经办人' && r.billing==='待企业确认'))
    return 'governance/'+encodeURIComponent(r.id)
  return original(r,role)
}
