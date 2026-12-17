import menu from '../menu.json'
import type { Operations } from '../../supervision/operations'

type Section = { short: string; words: [string, string]; action: string }
const sections: Record<string, Section> = {
  booking: { short: '收运预约', words: ['PICKUP', 'BOOKING'], action: '查看预约清单' },
  forecast: { short: '需求预测', words: ['DEMAND', 'FORECAST'], action: '查看需求预测' },
  tasks: { short: '收运任务', words: ['TASK', 'MANAGEMENT'], action: '查看任务列表' },
  dispatch: { short: '智能派车', words: ['FLEET', 'DISPATCH'], action: '进入派车地图' },
  routes: { short: '路径优化', words: ['ROUTE', 'PLANNING'], action: '进入路线预演' },
  tracking: { short: '在途监控', words: ['VEHICLE', 'TRACKING'], action: '查看在途车辆' },
  handover: { short: '现场交接', words: ['FIELD', 'HANDOVER'], action: '查看交接清单' },
}
export const chapters = menu.pages.map((item) => ({
  ...item,
  ...(sections[item.id] ?? { short: item.title, words: ['FLEET', 'OPERATIONS'], action: '进入业务区' }),
}))
export type Chapter = (typeof chapters)[number]

export function summary({ data, page, fmt }: Operations) {
  const matching = (status: string) => data.batches.filter((row) => row.status === status)
  const pending = matching('待派车')
  const moving = matching('在途')
  const assigned = matching('已派车')
  switch (page) {
    case 'booking':
      return ['待预约 ' + matching('已批准').length + ' 批', '待派车 ' + pending.length + ' 批']
    case 'forecast':
      return ['纳入预测 ' + data.sites.length + ' 个产废点', '统计周期为近 28 天']
    case 'tasks':
      return [
        '待派车 ' + pending.length + ' 批',
        '已派车 ' + assigned.length + ' 批，在途 ' + moving.length + ' 批',
      ]
    case 'dispatch':
      return [
        '待派车 ' + pending.length + ' 批',
        '申报量合计 ' + fmt(pending.reduce((s, r) => s + r.amount, 0)) + ' 吨',
      ]
    case 'routes':
      return ['可预演 ' + (pending.length + assigned.length + moving.length) + ' 批', '按里程或时间规划路线']
    case 'tracking':
      return [
        '在途 ' + moving.length + ' 批',
        '已交接 ' + fmt(moving.reduce((s, r) => s + (r.handover ?? 0), 0)) + ' 吨',
      ]
    case 'handover':
      return [
        '待交接 ' + assigned.length + ' 批',
        '申报量合计 ' + fmt(assigned.reduce((s, r) => s + r.amount, 0)) + ' 吨',
      ]
    default:
      return ['收运调度', '']
  }
}
