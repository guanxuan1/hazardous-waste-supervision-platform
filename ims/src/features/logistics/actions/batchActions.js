import { previewWeight } from '../components/WeightComparison.js'
import { previewPeriods } from '../components/PeriodPicker.js'
import { disposalFields } from '../../disposal/actions/disposalFields.js'
import { tons } from '../components/shared.js'
import { canBook, canProcess, workflow } from '../domain/stages.js'
import { offerAssignment } from './assignment.js'

const noteField = {
  key: 'note',
  label: '办理说明',
  type: 'textarea',
  placeholder: '可记录现场情况、计量凭据或补充说明',
  maxlength: 200,
}

function bookingFields(r, c) {
  const sites = c.data.companies.filter((x) => x.type === '处置单位' && x.status === '正常').map((x) => x.name)
  if (!sites.length) return null
  const day = r.date > c.today ? r.date : c.today
  const booked = r.slot?.slice(0, 10)
  const periods = ['08:00–10:00', '10:00–12:00', '12:00–14:00', '14:00–16:00', '16:00–18:00']
  const current = r.slot?.slice(11).replace(/\s*[-–—~至]\s*/, '–')
  if (current && /^([01]\d|2[0-3]):[0-5]\d–([01]\d|2[0-3]):[0-5]\d$/.test(current)
      && current.slice(0, 5) < current.slice(6) && !periods.includes(current)) periods.push(current)
  return [
    { key: 'packages', label: '包装件数', type: 'number', min: 1, step: 1, max: 1000000, value: r.packages ?? '' },
    {
      key: 'volume',
      value: r.volume ?? '',
      label: '预计体积（m³）',
      type: 'number',
      min: 0.001,
      step: 0.001,
      hint: c.can('调度员') && !c.data.vehicles.some((v) => Number(v.volume) > 0)
        ? '当前车辆均未登记容积。填写体积后，请先在车辆档案中补齐容积再派车。'
        : '填写体积后，车辆和同车各批次均须登记容积或体积。',
    },
    { key: 'day', label: '预约日期', type: 'date', min: day, value: booked >= day ? booked : day, required: true },
    {
      key: 'period',
      label: '到场时段',
      type: 'select',
      options: periods,
      value: periods.includes(current) ? current : '14:00–16:00',
      required: true,
    },
    {
      key: 'destination',
      label: '接收处置单位',
      type: 'select',
      options: sites,
      value: sites.includes(r.destination) ? r.destination : '',
      required: true,
      full: true,
      hint: `${r.company} · ${r.waste} · ${tons(r.amount)}`,
    },
  ]
}

function measurementFields(action, r) {
  const handing = action === 'handover'
  const last = handing ? r.amount : r.handover
  return [
    {
      key: 'weightSource',
      label: '计量来源',
      type: 'select',
      required: true,
      options: ['过磅单', '联单'],
      full: true,
    },
    {
      key: handing ? 'handover' : 'received',
      label: (handing ? '交接' : '入厂签收') + '净重（吨）',
      type: 'number',
      min: 0.001,
      step: 0.001,
      required: true,
      full: true,
      placeholder: '请输入实际计量值',
      hint: `${r.plate} · ${handing ? r.company : r.destination} · ${handing ? '申报' : '交接'}量 ${tons(last)}。独立记录本次读数。`,
    },
  ]
}

function bookingPayload({ day, period, ...values }) {
  return { ...values, slot: day + ' ' + period }
}

export function openLogisticsAction(action, id, c) {
  const batch = c.data.batches.find((row) => row.id === id)
  const rebook = action === 'rebook' && batch?.status === '待派车'
  const step = rebook ? ['rebook', '调整预约', '企业经办人或调度员'] : batch && workflow[batch.status]
  if (!step || step[0] !== action) return c.toast('批次状态已变更，请刷新查看')
  const [, label, role] = step
  if (rebook ? !canBook(c) : !canProcess(step, c, batch)) return c.toast(batch.tripWait || '请由' + role + '按顺序办理')
  if (action === 'assign') return offerAssignment(batch, c)

  const booking = action === 'book' || rebook
  const fields = {
    book: () => bookingFields(batch, c),
    rebook: () => bookingFields(batch, c),
    dispose: () => disposalFields(batch),
    handover: () => measurementFields('handover', batch),
    receive: () => measurementFields('receive', batch),
  }[action]()
  if (!fields) return c.toast('请先维护处置单位档案')

  const form = c.form(
    label + ' · ' + id,
    [...fields, rebook ? { ...noteField, label: '改约原因', required: true, placeholder: '说明本次预约调整原因' } : noteField],
    (values) => c.act(action, 'batches', id, booking ? bookingPayload(values) : values),
    '确认' + label,
  )
  if (c.feature !== 'logistics' || !form) return
  if (action === 'handover') previewWeight(form, batch)
  if (booking) previewPeriods(form, c.data.batches.filter((b) => b.id !== id))
}
