import { http } from '../../../api/http/client'

const metrics = ['km', 'mins', 'balanced'] as const
const constraints = ['qualification', 'capacity', 'category', 'window', 'hours', 'route'] as const

interface ServiceEstimate {
  id: string
  minutes: number
  samples: number
  source: 'history' | 'demo'
  scene: string
  basis: string
}

interface Group {
  plate: string
  added: string[]
  order: string[]
  nodes: number[]
  eta: string[]
  km: number
  mins: number
  finish: string
  driverMinutes: number
  loadT: number
  capacityT: number
  service: number
  drivingMinutes: number
  serviceBreakdown: ServiceEstimate[]
}

interface Plan {
  metric: (typeof metrics)[number]
  feasible: boolean
  limited: boolean
  km: number
  mins: number
  service: number
  drivingMinutes: number
  finish: string
  utilizationPct: number
  score: number | null
  scores: number[]
  reasons: string[]
  checks: {
    key: (typeof constraints)[number]
    label: string
    hard: boolean
    status: '通过' | '待复核' | '不通过'
    detail: string
  }[]
  groups: Group[]
}

export interface Output {
  version: number
  model: string
  plans: Plan[]
  candidates: { id: string; plates: string[]; serviceEstimate?: ServiceEstimate }[]
  excluded: Record<string, Record<string, string>>
  vehicles: { plate: string; remainingT: number; driverMinutes: number; busy: boolean }[]
}

const strings = (items: unknown): items is string[] =>
  Array.isArray(items) && items.every((item) => typeof item === 'string')

function validEstimate(value: ServiceEstimate, id: string) {
  return (
    value?.id === id &&
    Number.isInteger(value.minutes) &&
    value.minutes >= 10 &&
    Number.isInteger(value.samples) &&
    value.samples >= 0 &&
    (value.source === 'history'
      ? value.samples >= 3
      : value.source === 'demo' && value.samples < 3 && value.minutes === 10) &&
    typeof value.scene === 'string' &&
    typeof value.basis === 'string'
  )
}

function validDurations(result: Group | Plan) {
  return (
    Number.isInteger(result.drivingMinutes) &&
    result.drivingMinutes >= 0 &&
    Number.isInteger(result.service) &&
    result.service >= 0 &&
    result.mins === result.drivingMinutes + result.service
  )
}

function validGroup(group: Group) {
  return (
    typeof group?.plate === 'string' &&
    strings(group.added) &&
    group.added.length > 0 &&
    strings(group.order) &&
    group.added.every((id) => group.order.includes(id)) &&
    strings(group.eta) &&
    group.eta.length === group.order.length &&
    validDurations(group) &&
    Array.isArray(group.serviceBreakdown) &&
    group.serviceBreakdown.length === group.order.length &&
    group.serviceBreakdown.every((s, i) => validEstimate(s, group.order[i])) &&
    group.serviceBreakdown.reduce((sum, s) => sum + s.minutes, 0) === group.service &&
    Array.isArray(group.nodes) &&
    group.nodes.length > 0 &&
    group.nodes.every((n) => Number.isSafeInteger(n) && n >= 0) &&
    [group.km, group.mins, group.capacityT, group.loadT, group.driverMinutes].every(Number.isFinite) &&
    typeof group.finish === 'string'
  )
}

function validPlan(plan: Plan, index: number) {
  return (
    plan?.metric === metrics[index] &&
    typeof plan.feasible === 'boolean' &&
    [plan.km, plan.mins, plan.utilizationPct].every(Number.isFinite) &&
    typeof plan.finish === 'string' &&
    (Number.isFinite(plan.score) || (!plan.feasible && plan.score === null)) &&
    Array.isArray(plan.scores) &&
    plan.scores.every(Number.isFinite) &&
    (!plan.feasible || plan.scores.length === 5) &&
    strings(plan.reasons) &&
    Array.isArray(plan.groups) &&
    plan.groups.every(validGroup) &&
    validDurations(plan) &&
    plan.groups.reduce((sum, g) => sum + g.service, 0) === plan.service &&
    plan.groups.reduce((sum, g) => sum + g.mins, 0) === plan.mins &&
    (!plan.feasible || plan.groups.length > 0) &&
    Array.isArray(plan.checks) &&
    plan.checks.length === constraints.length &&
    constraints.every((key) =>
      plan.checks.some(
        (check) =>
          check?.key === key &&
          check.hard === (key !== 'route') &&
          typeof check.label === 'string' &&
          typeof check.detail === 'string' &&
          ['通过', '待复核', '不通过'].includes(check.status) &&
          (!plan.feasible || !check.hard || check.status === '通过'),
      ),
    )
  )
}

export function valid(value: unknown): value is Output {
  const data = value as Output
  return (
    Number.isSafeInteger(data?.version) &&
    typeof data.model === 'string' &&
    Array.isArray(data.plans) &&
    data.plans.length === metrics.length &&
    data.plans.every(validPlan) &&
    Array.isArray(data.vehicles) &&
    data.vehicles.every(
      (v) =>
        typeof v?.plate === 'string' &&
        typeof v.busy === 'boolean' &&
        Number.isFinite(v.remainingT) &&
        Number.isFinite(v.driverMinutes),
    ) &&
    Array.isArray(data.candidates) &&
    !!data.excluded &&
    typeof data.excluded === 'object' &&
    !Array.isArray(data.excluded) &&
    data.candidates.every(
      (c) =>
        typeof c?.id === 'string' &&
        strings(c.plates) &&
        (c.serviceEstimate ? validEstimate(c.serviceEstimate, c.id) : c.plates.length === 0) &&
        !!data.excluded[c.id] &&
        strings(Object.values(data.excluded[c.id])),
    )
  )
}

export interface PlanOptions {
  plate?: string
  ordered?: boolean
  weights?: string
}

export function requestPlan(ids: string, signal: AbortSignal, options: PlanOptions = {}) {
  return http.get('/models/dispatch', valid, { signal, params: { ...options, ids } })
}

type Choice = Pick<Group, 'order' | 'eta' | 'km' | 'mins' | 'nodes' | 'service'> & { metric: 'km' | 'mins' }
interface VehicleOptions {
  id: string
  version: number
  model: string
  recommended: string
  choices: Record<string, Choice>
  excluded: Record<string, string>
}

export async function requestVehicles(id: string, version: number, signal?: AbortSignal) {
  const validate = (value: unknown): value is VehicleOptions => {
    const v = value as VehicleOptions
    return v?.id === id && Number.isSafeInteger(v.version) && typeof v.model === 'string'
      && typeof v.recommended === 'string' && !!v.excluded && strings(Object.values(v.excluded))
      && !!v.choices && Object.values(v.choices).every((t) =>
        strings(t?.order) && t.order.includes(id) && strings(t.eta) && t.eta.length === t.order.length
        && Array.isArray(t.nodes) && t.nodes.every(Number.isInteger) && Number.isFinite(t.km)
        && Number.isInteger(t.mins) && Number.isInteger(t.service) && ['km', 'mins'].includes(t.metric),
      )
  }
  const result = await http.get('/models/dispatch', validate, { signal, params: { ids: id, manual: true } })
  if (result.version !== version) throw Error('快照版本已变化，请刷新后再选车')
  return result
}
