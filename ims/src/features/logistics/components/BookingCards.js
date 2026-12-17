import { minutes } from '../domain/period.js'
import { esc, icon } from '../../../components/operations/ui.js'
import { deck, loadLabel } from './BatchCard.js'

function windowBar(slot) {
  const times = minutes(slot?.slice(11))
  if (!times) return ''
  const [start, end] = times
  const min = Math.min(480, start),
    max = Math.max(1080, end)
  const left = ((start - min) * 100) / (max - min)
  const width = ((end - start) * 100) / (max - min)
  return `<div class="booking-scale" aria-hidden="true">
    <div><i style="left:${left}%;width:${width}%"></i></div>
    <span>${min === 480 ? '08:00' : esc(slot.slice(11, 16))}</span><span>${max === 1080 ? '18:00' : esc(slot.slice(-5))}</span>
 </div>`
}

function appointment(row) {
  const date = esc(row.slot?.slice(0, 10))
  return `<div class="batch-inset booking-period">
   <div>${icon('CalendarDays', 18)}${date || '尚未预约'}${loadLabel(row)}</div>
   <strong>${esc(row.slot?.slice(11) || '待选择时段')}</strong>
   ${windowBar(row.slot) || '<small>预约后显示预计到场时间</small>'}
 </div>`
}

export const appointments = (c) => ({
  label: '时段卡',
  icon: 'CalendarDays',
  size: 6,
  render: (rows) => deck(rows, c, appointment),
})
