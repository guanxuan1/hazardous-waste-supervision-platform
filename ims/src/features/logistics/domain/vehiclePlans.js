import { minutes } from './period.js'
export const signature = (r) => [r.code, r.slot?.replace(/(\d\d:\d\d)\s*[-–—~至]\s*/, '$1–'), r.destination].join('|')

// A shared time window and destination alone do not imply that a vehicle can take both jobs.
export function canCombine(row, other, options) {
  if (row.id === other.id || signature(row) !== signature(other)) return false
  const mass = Math.round(row.amount * 1000) + Math.round(other.amount * 1000)
  return options.some(({ v, problems, busy, remain, freeLitres }) => {
    if (problems.length || Math.round(remain * 1000) < mass) return false
    const group = [row, other, ...busy]
    if (!group.some((b) => b.volume)) return true
    return (
      !!v.volume &&
      group.every((b) => b.volume) &&
      Math.round(row.volume * 1000) + Math.round(other.volume * 1000) <= freeLitres
    )
  })
}

export function activeLoads(batches, plate, currentId) {
  return batches.filter(
    (b) => b.plate === plate && ['在途', '已派车'].includes(b.status) && b.id !== currentId,
  )
}

// Always derive available payload from the current manifest and uncompleted journeys.
export function vehiclePlans(r, c, verified) {
  return c.data.vehicles
    .filter(v => !r.canDispatch || c.dispatchPlates?.includes(v.plate))
    .map((v) => {
      const busy = activeLoads(c.data.batches, v.plate, r.id)
      const remain = +(
        +v.capacity - busy.reduce((sum, b) => sum + Number(b.handover ?? b.amount), 0)
      ).toFixed(3)
      const problems = []
      const freeLitres =
        Math.round(Number(v.volume || 0) * 1000) -
        busy.reduce((n, b) => n + Math.round((b.volume || 0) * 1000), 0)
      if (verified) {
        const trip = verified.choices[v.plate]
        if (!trip) problems.push(verified.excluded[v.plate] || '不符合当前车次约束')
        return { v, busy, remain, problems, freeLitres, trip, recommended: verified.recommended === v.plate }
      }
      const slot = minutes(r.slot)
      if (!slot || slot[1] - slot[0] < 10 || r.slot.slice(0, 10) < c.today) problems.push('预约时段不可用')
      if (busy.some((b) => b.driverNode === '到达')) problems.push('司机已到达')
      if (busy.some((b) => !!b.volume !== !!r.volume)) problems.push('缺少配套容积数据')
      if (r.volume && !v.volume) problems.push('未登记容积')
      else if (Math.round((r.volume || 0) * 1000) > freeLitres) problems.push('容积不足')
      if (v.availableFrom) {
        const window = minutes(v.availableFrom + '-' + v.availableTo)
        const booked = minutes(r.slot)
        if (!window || !booked || booked[0] < window[0] || booked[1] > window[1])
          problems.push('不在车辆可用时段')
      }
      if (v.status !== '在线') problems.push('定位离线')
      const driver = c.data.people.find((p) => p.role === '驾驶员' && p.name === v.driver)
      const travelDay = (r.slot || c.today).slice(0, 10)
      if (!v.driver) problems.push('未绑定司机')
      else if (!driver || driver.status !== '正常' || !driver.expiry || driver.expiry < travelDay)
        problems.push('驾驶员资质失效')
      if (!v.expiry || v.expiry < travelDay || v.expiry < c.today) problems.push('资质过期')
      if (
        !String(v.codes)
          .split(/[,，、;；\s]+/)
          .includes(r.code)
      )
        problems.push('无该品类资质')
      if (busy.some((b) => b.status === '在途')) problems.push('车辆在途')
      else if (busy.some((b) => b.code !== r.code)) problems.push('品类不同，禁止混装')
      else if (busy.some((b) => signature(b) !== signature(r))) problems.push('预约时窗或去向不同')
      if (remain < +r.amount) problems.push('余量不足')
      return { v, busy, remain, problems, freeLitres }
    })
    .sort(
      (a, b) => a.problems.length - b.problems.length || Number(!!b.recommended) - Number(!!a.recommended)
        || b.busy.length - a.busy.length || a.remain - b.remain,
    )
}
