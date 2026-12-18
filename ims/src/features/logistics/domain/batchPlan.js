import { signature, vehiclePlans } from './vehiclePlans.js'
import { routePlan } from './routePlan.js'

// Compare integer kilograms so that exact fits remain possible at 0.001 t precision.
const kg = (n) => Math.round(Number(n) * 1000)

function prepare(c, rows) {
  const jobs = [],
    blocked = []
  const pending = new Map()
  for (const row of rows) {
    const weight = kg(row.amount)
    if (row.status !== '待派车' || !row.slot || !row.destination || !row.code || !(weight > 0)) {
      blocked.push({
        row,
        reason: row.status !== '待派车' ? '状态已变化，请重新选择' : '请核对预约信息、废物代码和重量',
      })
      continue
    }
    const plans = vehiclePlans(row, c)
    const options = plans.filter(({ problems, remain }) => !problems.length && kg(remain) >= weight)
    if (!options.length) {
      const reasons = new Set(plans.flatMap((o) => o.problems))
      blocked.push({
        row,
        reason: plans.length ? [...reasons].join('、') || '载重信息不完整' : '缺少车辆档案',
      })
      continue
    }
    const key = signature(row)
    jobs.push({ row, key, weight, options })
    pending.set(key, (pending.get(key) ?? 0) + weight)
  }
  // Reserve scarce qualifications first. Prefer room for the whole compatible set.
  jobs.sort((a, b) => a.options.length - b.options.length || b.weight - a.weight)
  for (const job of jobs) {
    job.demand = pending.get(job.key)
    pending.set(job.key, job.demand - job.weight)
  }
  return { jobs, blocked }
}

function choices(job, fleet) {
  const matches = []
  for (const option of job.options) {
    const group = fleet.get(option.v.plate)
    if (group && group.key !== job.key) continue
    const space = group?.space ?? kg(option.remain)
    const litres = group?.litres ?? option.freeLitres
    if (space < job.weight || litres < Math.round((job.row.volume || 0) * 1000)) continue
    matches.push({
      option,
      space,
      litres,
      priority: (space < job.demand ? 4 : 0) + (group ? 0 : option.busy.length ? 1 : 2),
    })
  }
  return matches.sort((a, b) => a.priority - b.priority || a.space - b.space)
}

function load(fleet, job, { option, space, litres }) {
  const plate = option.v.plate
  const previous = fleet.get(plate)
  fleet.set(plate, {
    key: job.key,
    space: space - job.weight,
    litres: litres - Math.round((job.row.volume || 0) * 1000),
    vehicle: option.v,
    busy: option.busy,
    rows: [...(previous?.rows ?? []), job.row],
  })
}

function allocate(jobs, blocked) {
  const fleet = new Map(),
    conflicts = []
  for (const job of jobs) {
    const chosen = choices(job, fleet)[0]
    if (chosen) load(fleet, job, chosen)
    else
      conflicts.push({
        row: job.row,
        reason: '本方案余量不足或车辆已分给其他时段、品类或去向。请调整勾选后重算',
      })
  }
  if (!conflicts.length) return fleet

  // A locally attractive fit can strand another batch. Retry alternative placements
  // within a bounded search; an incomplete preview is never eligible for dispatch.
  let attempts = 4000
  function retry(index, candidate) {
    if (index === jobs.length) return candidate
    const job = jobs[index]
    for (const choice of choices(job, candidate)) {
      if (--attempts < 0) break
      const next = new Map(candidate)
      load(next, job, choice)
      const result = retry(index + 1, next)
      if (result) return result
    }
  }
  const replacement = retry(0, new Map())
  if (replacement) return replacement
  blocked.push(...conflicts)
  return fleet
}

export function batchPlan(c, rows) {
  const { jobs, blocked } = prepare(c, rows)
  const fleet = allocate(jobs, blocked)
  // The same vehicles and stops underpin both estimates. Existing assignments
  // are included in the journey but never in the list of new writes.
  const plans = ['km', 'mins'].map((metric) => {
    const groups = Array.from(fleet.values(), ({ rows, vehicle, busy }) => ({
      rows,
      vehicle,
      metric,
      trip: routePlan(rows[0], c, [...rows.slice(1), ...busy], metric),
    }))
    return {
      metric,
      groups,
      km: groups.reduce((n, g) => n + g.trip.km, 0),
      mins: groups.reduce((n, g) => n + g.trip.mins, 0),
    }
  })
  return { plans, blocked }
}
