import { businessEnd, canVisit } from '../../router/audience'

const spaces = [
  ['dashboard', '调度驾驶舱', 'overview'],
  ['tasks', '收运任务中心', 'water'],
  ['planning', '智能调度中心', 'dispatch'],
  ['monitor', '收运监管中心', 'risk'],
]

export function dispatchSpaces(current) {
  if (!canVisit(current, 'cockpit/screen')) return []
  const center = businessEnd(current) === '产业中心端'
  return spaces.filter(([key]) => key !== 'planning' || center)
}

export function mapLayers(mode) {
  return {
    water: ['water', 'overview', 'dispatch'].includes(mode),
    risk: ['overview', 'risk'].includes(mode),
  }
}

export function defaultView(space) {
  const mode = spaces.find(([key]) => key === space)[2]
  return {
    mode, zone: '', query: '', company: '', stage: '', hidden: false, loadTab: '液位',
    layers: { sites: true, centers: true, labels: false, ...mapLayers(mode) },
  }
}

const active = ['作业中', r => ['待调度', '待转移', '转移中'].includes(r.status)]
const ready = ['待调度', r => r.status === '待调度']
const assigned = ['已派车', r => r.status === '待转移']
const transit = ['转移中', r => r.status === '转移中']
const arriving = ['待接收', r => r.status === '转移中' && r.tripReady !== false && (!r.meteringVersion || r.factoryAt)]
const received = ['已接收', r => r.status === '已接收']
const pending = ['待核实取消', r => r.cancelReasons?.length]
const planned = ['已编排', r => r.status === '待调度' && r.routePlan]
const movement = [
  ['待离站', r => r.departurePending],
  ['待到厂', r => r.toFactoryAt && !r.factoryAt],
  ['待收齐', r => r.status === '转移中' && r.tripReady === false && !r.departurePending],
]

// Every scene is a view of the same authorized pickup records. Its stage filters
// do not grant actions or infer an incident from a difference in water quantities.
export function dispatchStages(space, tickets, alerts) {
  const available = options => options.filter(([, match]) => tickets.some(match))
  if (space === 'planning') return [ready, planned, assigned, ...available([pending])]
  if (space === 'tasks') return [
    ['全部任务', r => active[1](r) || received[1](r)],
    ready, assigned, transit, arriving, received, ...available([...movement, pending]),
  ]
  if (space === 'monitor') {
    const flagged = r => alerts.has(r.id) || r.handoverReview === '待中心办结'
    return [
      ['监管联单', r => active[1](r) || flagged(r) || pending[1](r)],
      ['关联预警', flagged], ...available([pending]), transit, arriving, received,
    ]
  }
  return [active, ready, assigned, arriving, received, ...available([...movement, pending, planned])]
}
