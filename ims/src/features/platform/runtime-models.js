export function runtimeModels({ data }) {
  const materials = data.dossiers.filter(r => r.kind === 'quarterMaterial')
  const jobs = data.dossiers.filter(r => r.kind === 'pickup' && r.dispatchId)
  return [
    {
      name: '季度物料核算', version: 'D-1 · 台账系数法', type: '区间估算',
      purpose: '按企业、季度和废水类别辅助监管研判',
      input: '台账明细编号、消耗量（千克）、工艺、物料、系数范围及依据、适用日期',
      output: '估算下限、上限（吨）及待补资料清单',
      trainingData: '按有效系数计算，无需训练。',
      validationData: '核对业务日期、系数范围、企业及明细编号。',
      performance: '按有效明细逐条汇总，保留重算历史。',
      boundary: '仅纳入有效期覆盖消耗日期且给出来源的系数。',
      prohibited: '不得代替现场实测、对账或作为自动处罚依据。',
      monitoring: '可核算明细和待补明细数',
      exitCriteria: '缺少有效系数或耗量时不出具估值。',
      monitor: materials.length ? ['已核算 '+materials.filter(r=>r.status==='已核算').length+' / '+materials.length+' 条'] : [],
    },
    {
      name: '调度路线比选', version: 'D-1 · 本机模拟', type: '候选站序评分',
      purpose: '在满足业务条件的车次中比选站序',
      input: '车型、核载、车次、作业时间、站点、已登记罐容和预计体积',
      output: '候选路线、预计里程和用时、装载率、风险站点及参考评分',
      trainingData: '按已登记参数比选，无需训练。',
      validationData: '服务端在派车时复查车辆、驾驶员、状态与容量。',
      performance: '模拟用时按每小时 40 公里、每站 10 分钟估算。',
      boundary: '缺失坐标或实时路况时，调度员应另行核实。',
      prohibited: '不得代替实时导航及现场核验。',
      monitoring: '已下达调度指令的站点数',
      exitCriteria: '不满足派车约束时重新编排。',
      monitor: jobs.length ? ['已调度 '+jobs.length+' 站'] : [],
    },
  ]
}
