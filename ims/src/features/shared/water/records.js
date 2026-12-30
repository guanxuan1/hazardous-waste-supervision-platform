export const procedures = [
  '有环评批复与明确转移水量的',
  '有环评批复无明确转移水量的',
  '有排污报告的',
  '属豁免项目的',
  '属污染防治措施项目的',
  '临时转运企业',
]

export const isProfile = (kind) => kind === 'filing' || kind === 'change'
export const editable = (r) => ['草稿', '退回修改'].includes(r.status)
// A manifest is the transport view of its original pickup request.
export const isManifest = (r) =>
  r.kind === 'pickup' && (!!r.manifestNo || ['待调度', '待转移', '转移中', '已接收'].includes(r.status))

// Quantities are stored in tonnes. Calculate in whole kilograms so that small decimal loads add up.
export function planBalance(rows, parent, line, excludeId) {
  let trips = 0, sent = 0, pending = 0
  const kg = tonnes => Math.round(1000 * (tonnes ?? 0))
  for (const r of rows) {
    if (r.kind !== 'pickup' || r.parent !== parent || r.waterType !== line.waterType || r.id === excludeId) continue
    if (r.collected != null) { trips++; sent += kg(r.collected) }
    else if (['处理中心确认','待确认时段','待调度','待转移'].includes(r.status) ||
      (r.status === '待定性暂存/核查' && r.resumeStatus === '处理中心确认')) pending += kg(r.amount)
  }
  return { trips, sent, pending, left: line.amount == null ? null : kg(line.amount) - sent - pending }
}

export function approvedProfiles(rows) {
  const result = new Map()
  for (const r of rows) {
    if (!isProfile(r.kind) || r.status !== '通过审核' || r.effective === false) continue
    const existing = result.get(r.company)
    if (!existing || (r.profileVersion || 0) > (existing.profileVersion || 0)) result.set(r.company, r)
  }
  return result
}

export function availableParents(c, kind) {
  const rows = c.data.dossiers
  if (kind === 'change' || kind === 'agreement') return [...approvedProfiles(rows).values()]
  const agreements = rows.filter((r) => r.kind === 'agreement' && r.status === '合同有效' && r.expiry >= c.today)
  if (kind === 'annual') return agreements
  if (kind !== 'pickup') return []
  return rows.filter(
    (r) => r.kind === 'annual' && r.status === '通过审核' &&
      agreements.some((a) => a.id === r.parent && a.company === r.company),
  )
}

export const waterTypes = (r) => r?.waterTypes?.length
  ? r.waterTypes
  : r?.waterType ? [{ waterType: r.waterType, limit: r.limit }] : []

export function overLimit(items, profile) {
  return items.filter((item) => {
    const limit = waterTypes(profile).find((line) => line.waterType === item.waterType)?.limit
    return limit != null && limit !== '' && Number(item.contractAmount) > Number(limit)
  }).map((item) => item.waterType)
}

export function requiredFiles(r, profile) {
  const selected = (i) => r.procedures?.includes(procedures[i])
  if (isProfile(r.kind)) {
    const files = ['营业执照']
    if (selected(0) || selected(1)) files.push('环评批复')
    if (selected(2)) files.push('排污报告')
    if (selected(3) || selected(5)) files.push('排污登记情况文件', '排污证文件')
    if (selected(4)) files.push('登记表备案情况文件')
    return files
  }
  if (r.kind === 'agreement') {
    const excess = overLimit(r.items || [], profile).length > 0
    return excess ? ['转移合同', '超量证明'] : ['转移合同']
  }
  if (r.kind === 'annual' && r.historical) return ['已审核申报表']
  return []
}

export const missingFiles = (r, profile) =>
  requiredFiles(r, profile).filter((name) => !r.files?.some((f) => f.purpose === name))

// An in-progress trip may have begun under the previous scale workflow.
export function stationStep(r, today = '') {
  if (r.pumpingAt) return { action:'verifyPickup', label:'登记实测量' }
  const invalid = r.preWeighError || (r.preWeigh?.calibration && r.preWeigh.calibration < today)
  if (!r.siteCheckedAt || r.siteMismatch || invalid || r.taskLabel === '核验站点与类别')
    return { action:'checkSite', label:'核验站点与类别' }
  return { action:'startPumping', label:'开始接水' }
}

export function nextStep(r) {
  if (r.mine && r.taskLabel && r.legacyPickup) return '待我' + r.taskLabel
  if (r.handoverReview === '待中心办结' && r.receipt) return '交接异议待产业中心办结'
  if (r.kind === 'pickup' && r.taskRole === '审批员' && r.taskLabel) return '监管员' + r.taskLabel
  if (r.meteringVersion && r.status === '待转移' && r.pickupStage === '已到达' &&
      !r.waitingForStop && !r.routeNotice && (!r.taskRole || r.taskRole === '驾驶员'))
    return (r.mine ? '待我' : '驾驶员') + stationStep(r).label
  if (r.kind === 'pickup' && r.meteringVersion && r.taskLabel && !r.receipt)
    return (r.mine ? '待我' : r.taskRole || '') + r.taskLabel
  if (r.status === '退回修改') return '企业核对退回意见，修改后按原编号重提'
  if (r.status === '待定性暂存/核查') return '监管员核查监管对象属性'
  if (r.kind === 'pickup' && r.status === '草稿') {
    if (!r.evidence?.determined) return '企业发起核查，暂未发送给处理中心'
    if (!r.evidence.permitted) return '监管员核验接收资质'
    return '企业正式提交至处置企业'
  }
  if (r.status === '草稿') return '企业补全资料和附件后提交'
  if (r.status === '审核中') return '属地监管员核对材料'
  if (r.status === '处理中心确认') {
    if (r.kind === 'agreement') return '处理中心核对并确认合同'
    return '处置企业受理、协商时段或拒收'
  }
  if (r.status === '待确认时段') return '企业确认时段或继续协商'
  if (r.status === '待调度') return '产业中心确认派车'
  if (r.status === '待转移') {
    if (r.waitingForStop) return '等待前一站完成'
    if (r.pickupStage === '已核验' && r.tripNo && !r.handoverAt) return '等待企业核量意见'
    if (r.pickupStage === '待接单') return '等待驾驶员接单'
    if (r.pickupStage === '已接单') return '驾驶员已接单，待确认到达'
    if (r.pickupFlowVersion >= 2 && r.pickupStage === '已到达') return '驾驶员核验类别与水量'
    if (r.pickupStage === '已核验' && r.evidence?.photo) return '驾驶员按现场核验记录确认收水'
    return r.evidence?.photo ? '驾驶员核对废水类别和实收量' : '驾驶员上传现场影像'
  }
  if (r.status === '已接收') {
    if (!r.receipt && r.stopIndex > 1) return '等待同车回执'
    if (!r.receipt) return r.disposed == null ? '处置企业登记处理结果' : '处置企业回传处置凭证'
    if (r.billing === '对账待核实') return '处置企业核实对账异议'
    if (!r.evidence?.proofAt) return '处理中心上传处置凭证'
    if (!r.evidence?.closed) return '核对证据及关联工单'
    if (r.billing === '已确认') return '双方已确认对账'
    return r.billing === '待企业确认' ? '企业确认对账' : '处理中心发起对账'
  }
  if (r.status === '通过审核') {
    if (r.kind === 'annual') return '可在计划年度和合同有效期内申请收运'
    return r.effective === false ? '已保留为历史版本' : '可签订转移合同'
  }
  return ({
    转移中: r.tripReady === false ? '等待同车其他站点完成交接' : '处置企业核对整车实收量',
    合同有效: '可填报年度转移计划',
    注销待确认: '处理中心确认注销或保留合同',
    已备案: '可查看年度备案回执',
  })[r.status] || r.taskLabel || '可查看办理记录'
}
