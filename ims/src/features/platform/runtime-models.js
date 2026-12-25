import { anomalyThreshold, anomalyVersion, nearestSamples } from '../supervision/nearest-samples.js'

// Only use authorized observations and algorithm results. Registration does not drive execution.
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
  const observations = batches.flatMap((b) => b.observations ?? [])
  const reagents = observations.filter((o) => o.kind === 'reagent')
  const ledgers = observations.filter((o) => o.kind === 'ledger')
  const scored = batches.map((b) => nearestSamples(b, batches).score).filter(Number.isFinite)
  return [
    {
      name: '收运需求周预测',
      version: forecast?.model,
      type: '统计预测',
      purpose: '安排未来七天的收运车辆和预约时段',
      input: '近 28 天签收净重、签收间隔、同代码点位及库存和液位证据',
      output: '未来七日收运量、建议车次、库存倒算产废量和液位达线日期',
      trainingData: '按历史样本实时估算，无离线训练集。签收量仅反映收运需求。',
      validationData: '滚动回看四周有签收记录的点位周，无签收周不补零。',
      performance: tests?.count && Number.isFinite(tests.maeT)
        ? '平均绝对误差 ' + tests.maeT + ' 吨，样本 ' + tests.count + ' 个点位周'
        : '平均绝对误差暂无可比样本',
      boundary: '可见点位的短期排班。产废量还需库存台账支持。',
      prohibited: '不得由签收量推定实际产废量或直接生成派车指令。',
      monitoring: '可预测点位占比、回测样本数和平均绝对误差',
      exitCriteria: '缺少有效台账时暂停库存倒算，缺少跨日液位时暂停趋势推算。',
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
      type: '物料衡算',
      purpose: '按企业估算废水产生量及转移需求',
      input: '企业已结束月份的储水月报、实收联单及未来七日预约',
      output: '未来七日产水、收水参考量及已预约吨数',
      trainingData: '无需训练。按企业使用最近连续对平的完整月份。',
      validationData: '以同月储水记录和实际收运联单交叉核对，外部验证集待接入。',
      performance: '七日收运量预测误差待后续实绩验证。',
      boundary: '仅适用于有可比月报的零散废水企业。',
      prohibited: '不得混入危废样本、重复叠加预约量或用于结算。',
      monitoring: '可测算企业占比、单月参考企业数',
      exitCriteria: '库存不衔接或联单不齐时停止向前取样，无可用月报时暂停测算。',
      monitor: water.length ? [
        available(water, 'pickupWeekT') + ' / ' + water.length + ' 家企业可测算',
        water.filter((r) => r.support === '单月参考').length + ' 家仅有单月参考',
      ] : [],
    },
    {
      name: '五源交叉校验',
      version: versions.join('、'),
      type: '统计校验',
      purpose: '识别交接计量冲突，提示复核需要补齐的证据',
      input: '称重、流量、液位、运输定位和作业时长',
      output: '有效来源数、计量冲突与缺失证据清单',
      trainingData: '基于计量规则计算，无训练集。',
      validationData: '核对批次原始读数、设备状态与标定依据。真实校准样本待接入。',
      performance: '误报率与漏报率待标注样本验证。冲突数量仅为监测值。',
      boundary: '仅在有效窗口内比较独立重量来源，定位和时长辅助核实作业。',
      prohibited: '禁止自动认定违规、移送或结算。',
      monitoring: '证据齐备比例、计量冲突批次及待补项目',
      exitCriteria: '未取得三类独立有效计量或标定依据时，暂停合成不确定度判断。',
      monitor: evidence.length ? [
        evidence.filter((e) => e.validSources === 5).length + ' / ' + evidence.length + ' 批五源齐备',
        evidence.filter((e) => e.conflict === true).length + ' 批计量冲突',
      ] : [],
    },
    {
      name: '配载与路线优化',
      version: dispatchModel,
      type: '运筹优化',
      purpose: '向调度员提供可行方案和约束依据',
      input: '批次、车辆资质与容量、司机工时、预约时段及路网',
      output: '里程、时间、综合三类方案及约束校验结果',
      trainingData: '无离线训练。按同类完成任务的到达、交接和离开时间估算作业时长。',
      validationData: '沿用授权快照复算载重、资质、时间窗及工时，实际路网待接入。',
      performance: '总里程和预计用时按方案计算，真实到达时间误差待验证。',
      boundary: '模拟路网与工时，仅供调度员确认。',
      prohibited: '不得绕过约束校验自动派车。手工调整需说明理由。',
      monitoring: '可追溯派车批次、人工调整批次',
      exitCriteria: '快照失效须重新计算，硬约束未通过时不得确认方案。',
      monitor: decisions.length ? [
        '当前版本有 ' + decisions.length + ' 批可查派车决定',
        decisions.filter((r) => r.manual === true).length + ' 批最近一次经过人工调整',
      ] : [],
    },
    {
      name: '产废强度区间核算',
      version: versions.join('、'),
      type: '参数表校验',
      purpose: '按试剂消耗和生效系数核对批次申报量',
      input: '行业、工艺或实验类型、试剂品类、分摊量及系数上下限',
      output: '理论产废区间（吨）、申报量与区间的位置关系',
      trainingData: '无需训练。系数样本来源和置信水平见各版参数表。',
      validationData: '逐项核对分摊台账与对应规则版本，真实行业样本待验证。',
      performance: '区间覆盖率待确认实际产废量后评估。',
      boundary: '仅适用于匹配行业、工艺、试剂且单位基准一致的有效系数。',
      prohibited: '禁止用未评审的经验系数出具正式结论。',
      monitoring: '试剂分摊记录数及具备完整区间的记录数',
      exitCriteria: '未分摊试剂或部分记录无生效系数时暂停整批区间判定。',
      monitor: reagents.length ? [
        reagents.filter((o) => o.check?.lowerT != null && o.check?.upperT != null).length +
          ' / ' + reagents.length + ' 条试剂分摊有系数区间',
      ] : [],
    },
    {
      name: '账实偏离分级',
      version: versions.join('、'),
      type: '库存衡算与分级',
      purpose: '按同一批次业务日的库存和转移记录提示核查优先级',
      input: '期初、产生、转出、处理、实盘库存及偏差不确定度、风险与历史趋势',
      output: '账面期末库存、与实盘差额、偏离率及建议核查等级',
      trainingData: '无需训练。动态规则参考同企业、同点位、同代码的历史批次。',
      validationData: '按台账原始单据和复核记录回查。试运行阈值待实测标定。',
      performance: '分级命中率待人工核查结果积累后验证。',
      boundary: '偏离率以账面期末库存为基准，阈值以批次留存的规则版本为准。',
      prohibited: '禁止以交接签收偏差替代库存偏离，禁止自动移送。',
      monitoring: '可计算偏离率的库存台账数、待核查数量',
      exitCriteria: '计量基准非正时暂停百分比分级，保留吨差供核对。',
      monitor: ledgers.length ? [
        ledgers.filter((o) => o.check?.ratePct != null).length + ' / ' + ledgers.length + ' 条台账可计算偏离率',
        ledgers.filter((o) => o.check?.conflict).length + ' 条记录触发核查',
      ] : [],
    },
    {
      name: '申报量近邻检测',
      version: anomalyVersion,
      type: '近邻统计',
      purpose: '辅助核查员筛选与同类历史批次差异较大的申报',
      input: '本批申报量及此前同代码已签收批次的申报量',
      output: '第 3 近邻相对距离，超过 ' + (anomalyThreshold * 100) + '% 时提示线索',
      trainingData: '使用授权范围内的历史批次作为参照，无离线训练集。',
      validationData: '按同代码、较早日期及签收状态核验样本。外部验证集待接入。',
      performance: '查准率与召回率待人工标注样本验证。',
      boundary: '按申报量绝对差选取三个近邻，分母为本次申报量。',
      prohibited: '不得将距离作为违规概率或处罚依据。',
      monitoring: '可比批次、距离超限批次',
      exitCriteria: '有效历史样本少于三批或本批申报量非正时暂停判定。',
      monitor: batches.length ? [
        scored.length + ' / ' + batches.length + ' 批可计算近邻距离',
        scored.filter((v) => v > anomalyThreshold).length + ' 批距离超过试行阈值',
      ] : [],
    },
  ]
}
