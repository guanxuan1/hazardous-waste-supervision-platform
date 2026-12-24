// Read the authorized snapshot only. The editable registration table is intentionally never consulted.
export function runtimeModels({ forecast, waterOutlook, dispatchModel, data }) {
  const batches = data?.batches ?? []
  const sites = forecast?.rows ?? []
  const tests = forecast?.backtest?.rolling
  const water = waterOutlook?.rows ?? []
  const evidence = batches.map((b) => b.evidence).filter(Boolean)
  const versions = [...new Set(evidence.map((s) => s.model).filter(Boolean))].sort()
  const decisions = dispatchModel
    ? batches.map((b) => b.dispatchDecision?.review).filter((r) => r?.model === dispatchModel)
    : []
  const available = (rows, key) => rows.filter((r) => Number.isFinite(r[key])).length
  return [
    {
      name: '收运需求周预测',
      version: forecast?.model,
      input: '近 28 天签收净重、签收间隔、同代码点位及库存和液位证据',
      output: '未来七日收运量、建议车次、库存倒算产废量和液位达线日期',
      limit: '签收仅反映收运需求。无有效台账或跨日液位时，暂停相应推算。',
      monitor: sites.length ? [
        available(sites, 'week') + ' / ' + sites.length + ' 个点位可预测',
        tests?.count && Number.isFinite(tests.maeT)
          ? '四周回测 ' + tests.count + ' 个点位周，平均绝对误差 ' + tests.maeT + ' 吨'
          : '暂无可比回测样本',
      ] : [],
    },
    {
      name: '零散废水月度衡算',
      version: waterOutlook?.model,
      input: '企业已结束月份的储水月报、实收联单及未来七日预约',
      output: '未来七日产水、收水参考量及已预约吨数',
      limit: '独立于危废样本。库存不衔接或联单不齐时，停止向更早月份取样。',
      monitor: water.length ? [
        available(water, 'pickupWeekT') + ' / ' + water.length + ' 家企业可测算',
        water.filter((r) => r.support === '单月参考').length + ' 家仅有单月参考',
      ] : [],
    },
    {
      name: '五源交叉校验',
      version: versions.join('、'),
      input: '称重、流量、液位、运输定位和作业时长',
      output: '有效来源数、计量冲突与缺失证据清单',
      limit: '定位和时长用于核实作业。冲突须人工复核，不能据此自动认定违规。',
      monitor: evidence.length ? [
        evidence.filter((e) => e.validSources === 5).length + ' / ' + evidence.length + ' 批五源齐备',
        evidence.filter((e) => e.conflict === true).length + ' 批计量冲突',
      ] : [],
    },
    {
      name: '配载与路线优化',
      version: dispatchModel,
      input: '批次、车辆资质与容量、司机工时、预约时段及路网',
      output: '里程、时间、综合三类方案及约束校验结果',
      limit: '模拟路网与工时，仅供调度员确认。手工调整需说明理由。',
      monitor: decisions.length ? [
        '当前版本有 ' + decisions.length + ' 批可查派车决定',
        decisions.filter((r) => r.manual === true).length + ' 批最近一次经过人工调整',
      ] : [],
    },
  ]
}
