import { form, toast } from '../../../components/operations/ui.js'
import { driverNames, reviewer } from '../record-controls.js'

const text = (key, label, value = '', extra = {}) => ({ key, label, value, required: true, ...extra })
const choose = (key, label, options, value) => text(key, label, value, { type: 'select', options })
const number = (key, label, min = 0) => text(key, label, '', { type: 'number', min, step: 0.001 })
const tonnes = (key, label) => number(key, label + '（吨）')
const note = (required = false) =>
  text('note', required ? '办理原因' : '补充说明', '', { type: 'textarea', required })
const types = ['有机废水', '酸碱废水', '重金属类废水', '含油废水', '其他']
const period = (c) =>
  text('period', '统计月份', c.today.slice(0, 7), { type: 'month', max: c.today.slice(0, 7) })
const date = (key, label, c) => text(key, label, c.today, { type: 'date' })
export const categories = {
  filing: ['企业报备', 'Building2', '登记企业工艺、所属镇街与批复水量，提交审批员核实。'],
  agreement: ['转移合同', 'Link', '企业与处理中心确认后生效，提前终止也需双方确认。'],
  annual: ['年度计划', 'CalendarDays', '选择有效废水合同，登记计划转移量及主要污染物，提交审批员审核。'],
  monthly: ['储水能耗', 'Gauge', '每家企业按月填报一次。用水与用电单独记录，均为手填数据。'],
  pickup: ['收水联单', 'Truck', '选择已审核的年度计划。处理中心确认后由司机登记收水，再由中心确认接收。'],
  outlet: ['处理排放', 'Recycle', '按处理中心逐月登记处理去向。请使用实际记录，未计量项不可按零代填。'],
  quality: [
    '污染物检测',
    'ScanLine',
    '按报告逐项登记检测结果，支持上传虚构报告。对照值由填报人提供，仅供核对。',
  ],
}

function details(c, kind, targets) {
  // Allow a new registration even when the historical list is empty.
  const previous = (key, label, common = [], value = '') => {
    const choices = [...common, ...c.data.dossiers.filter((p) => p.kind === kind).map((p) => p[key])].filter(
      Boolean,
    )
    return choices.length
      ? { ...choose(key, label, choices, value), allowOther: true }
      : text(key, label, value)
  }
  const water = choose('waterType', '废水类别', types)
  const limit = number('limit', '批复年水量（吨）', 0.001)
  switch (kind) {
    case 'filing':
      return [
        previous('street', '所属镇街'),
        previous('industry', '行业', ['电子制造', '金属加工', '印刷', '食品加工', '化工', '检测服务']),
        water,
        previous('process', '产水工艺', ['设备清洗', '表面处理', '生产线清洗', '实验检测']),
        text('permit', '批复文号'),
        limit,
      ]
    case 'agreement':
      return [
        choose('destination', '处理中心', targets),
        text('reference', '合同编号'),
        water,
        text('expiry', '合同有效期', '', { type: 'date', min: c.today }),
      ]
    case 'annual':
      return [
        {
          ...previous(
            'year',
            '计划年度',
            Array.from({ length: 5 }, (_, i) => String(Number(c.today.slice(0, 4)) + i)),
            c.today.slice(0, 4),
          ),
          pattern: '[1-9][0-9]{3}',
        },
        previous('pollutants', '主要污染物', ['化学需氧量', '氨氮', '总磷', '悬浮物', '石油类', '重金属']),
        limit,
        number('amount', '计划转移量（吨）', 0.001),
      ]
    case 'monthly':
      return [
        period(c),
        tonnes('opening', '期初储量'),
        tonnes('generated', '本期产生'),
        tonnes('closing', '期末储量'),
        number('water', '用水量（m³）'),
        number('power', '用电量（kWh）'),
      ]
    case 'pickup':
      return [
        date('day', '预约日期', c),
        choose('slot', '上门时段', ['上午', '下午', '全天']),
        number('amount', '预约水量（吨）', 0.001),
        text('precautions', '特性与注意事项'),
      ]
    case 'outlet':
      return [
        period(c),
        previous('method', '处理方式', ['物化处理', '生化处理', '物化与生化组合处理', '膜处理']),
        previous('outfall', '排口及去向'),
        tonnes('opening', '期初库存'),
        tonnes('closing', '期末库存'),
        tonnes('treated', '处理量'),
        tonnes('discharged', '排放量'),
        tonnes('reuse', '回用量'),
        tonnes('loss', '其他去向及损耗'),
      ]
    case 'quality':
      return [
        text('reference', '报告编号'),
        date('day', '检测日期', c),
        previous(
          'lab',
          '检测单位',
          c.data.companies.filter((u) => u.status === '正常' && /检测|检验/.test(u.name)).map((u) => u.name),
        ),
        previous('indicator', '污染物指标', ['化学需氧量', '氨氮', '总磷', '总氮', '悬浮物', '石油类']),
        number('reading', '检测值'),
        number('limit', '对照值'),
        previous('unit', '计量单位', ['mg/L', 'μg/L', 'g/L']),
      ]
  }
}

export const immediate = (kind) => ['monthly', 'outlet', 'quality'].includes(kind)
export function editSheet(c, kind, row = {}) {
  const units = (type) =>
    c.data.companies.filter((o) => o.status === '正常' && o.type === type).map((o) => o.name)
  const targets = units('处置单位')
  const parents = c.data.dossiers.filter((p) =>
    kind === 'annual'
      ? p.kind === 'agreement' && p.status === '合同有效' && p.expiry >= c.today
      : kind === 'pickup' &&
        p.kind === 'annual' &&
        p.status === '通过审核' &&
        c.data.dossiers.some((a) => a.id === p.parent && a.status === '合同有效' && a.expiry >= c.today),
  )
  const linked = ['annual', 'pickup'].includes(kind)
  const choices = parents
    .filter((p) => !row.company || p.company === row.company)
    .map((p) => ({
      value: p.id,
      label: [p.id, p.company, p.destination, p.year || p.expiry, p.waterType].join(' · '),
    }))
  if (linked && !choices.length)
    return toast(kind === 'annual' ? '请先确认有效的废水转移合同' : '请先提交并审核年度转移计划')
  const org = linked
    ? choose('parent', kind === 'annual' ? '关联合同' : '关联年度计划', choices)
    : choose(
        'company',
        kind === 'outlet' ? '处理中心' : '产废企业',
        row.company ? [row.company] : kind === 'outlet' ? targets : units('产废企业'),
      )
  const fields = [{ ...org, full: true }, ...details(c, kind, targets), note()]
  form(
    (row.id ? '修改' : '新增') + categories[kind][0],
    fields.map((f) => ({ ...f, value: row[f.key] ?? f.value })),
    (values) => {
      const company = linked ? parents.find((p) => p.id === values.parent).company : values.company
      return c.act('save', 'dossiers', row.id || '', { ...values, kind, company })
    },
    immediate(kind) ? '确认登记' : '保存草稿',
  )
}

export function processSheet(c, r, action, title) {
  let fields = []
  const assignment = action === 'approve' && r.kind === 'pickup'
  const vehicles = c.data.vehicles.filter((v) => v.status === '在线')
  if (assignment) {
    const carriers = c.data.dossiers.map((p) => p.carrier).filter(Boolean)
    fields = [
      carriers.length
        ? { ...choose('carrier', '承运单位', carriers), allowOther: true }
        : text('carrier', '承运单位'),
      {
        ...choose(
          'plate',
          '车牌',
          vehicles.map((v) => v.plate),
        ),
        allowOther: true,
      },
      { ...choose('driver', '驾驶员', driverNames(c.data)), allowOther: true },
      text('licence', '道路运输证号'),
    ]
  }
  if (['collect', 'receive'].includes(action))
    fields = [
      date('actualDay', '实际日期', c),
      number('actual', action === 'collect' ? '实际收运量（吨）' : '实际接收量（吨）', 0.001),
      text('sourceLabel', '计量依据及凭证号'),
    ]
  if (['approve', 'reject', 'retain', 'closeContract'].includes(action)) fields.unshift(reviewer(c))
  const editor = form(
    title + ' · ' + r.id,
    [...fields, note(['reject', 'cancel'].includes(action))],
    (v) => c.act(action, 'dossiers', r.id, v),
    title,
  )
  if (assignment) {
    const { plate, driver, licence } = editor.elements
    plate.addEventListener('change', () => {
      const vehicle = vehicles.find((v) => v.plate === plate.value)
      driver.value = vehicle?.driver || ''
      driver.dispatchEvent(new Event('change'))
      licence.value = vehicle?.licence || ''
    })
  }
}
