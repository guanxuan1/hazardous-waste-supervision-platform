// Each pickup contributes one station. A whole-truck receipt is never a station measurement.
export function stationRows(dossiers) {
  return dossiers.filter(r => r.kind === 'pickup' && (r.collected != null || r.verifiedAmount != null)).map(r => {
    const actual = r.collected ?? r.verifiedAmount
    const difference = r.amount == null ? null : (Math.round(actual * 1000) - Math.round(r.amount * 1000)) / 1000
    const handover = r.handoverDecision || (r.tripNo ? '待企业核量' : '未登记')
    return {
      id: r.id, company: r.company, zone: r.zone, tripNo: r.tripNo, plate: r.plate, waterType: r.waterType,
      amount: r.amount, actual, difference, reason: r.differenceReason, handover,
      assessment: difference == null ? '缺少申请量' : difference === 0 ? '无偏差' : difference > 0 ? '高于申请量' : '低于申请量',
      source: r.verifiedSource || r.collectSource, image: r.evidence?.photo ? '已上传' : '未上传',
      day: r.verifiedDay || r.collectDay, status: r.status,
    }
  })
}
