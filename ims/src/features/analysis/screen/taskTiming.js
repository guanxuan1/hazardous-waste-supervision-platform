import { minutes } from '../../logistics/domain/period.js'

// Legacy in-transit batches may predate driver feedback. They already have a handover.
export const isAwaitingReceipt = (row) =>
  row.status === '在途' && (!row.driverNode || row.driverNode === '离开')
export const isAwaitingHandover = (row) => row.status === '已派车'

// The sample business date can differ from the wall clock date. Use local time of day
// and compare the end of the booked window, without changing the planned or actual times.
export function taskDeadline(row, today, now = new Date()) {
  if (row.status === '已签收' || row.status === '已处置') return { label: '已完成', minutes: null, rank: 2 }
  const window = minutes(row.slot)
  const days = (Date.parse(row.slot?.slice(0, 10)) - Date.parse(today)) / 86400000
  if (!window || !Number.isFinite(days)) return { label: '未预约', minutes: null, rank: 2 }
  const left = days * 1440 + window[1] - now.getHours() * 60 - now.getMinutes()
  const rank = left < 0 ? 0 : left <= 30 ? 1 : 2
  return { label: ['已超时', '临近超时', '正常'][rank], minutes: left, rank }
}
