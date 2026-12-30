import type { Dataset } from '../supervision/api/supervision.api'
import type { CSSProperties } from 'react'
import type { RouteInfo } from '../../router/navigation'
import { pages } from './menu.json'

// Each cover keeps its position in the photo sheet when the menu changes.
const covers: Record<string, [number, string, keyof Dataset, string, string]> = {
  companies: [0, '主体与资质', 'companies', '家', '查看企业信息、所属辖区与相关业务记录'],
  sites: [1, '收运站点', 'sites', '个', '查看收运站点、所属企业与当前液位'],
  vehicles: [3, '车辆与设备', 'vehicles', '辆', '查看车辆核载、运输资质与可用时段'],
  people: [4, '主体与资质', 'people', '人', '核对所属单位、岗位与资质有效期'],
  devices: [5, '车辆与设备', 'devices', '台', '查看设备读数、校准与维护记录'],
}

export function isGallery(route: RouteInfo) {
  if (route.page !== 'registry' || route.pageId || route.metric) return false
  return new URLSearchParams(route.hash.split('?')[1]).get('view') !== 'records'
}

const entries = pages.filter(({ id }) => id !== 'registry')
export const archives = entries.map(({ id, title }, index) => {
  const [tile, group, collection, unit, summary] = covers[id]
  const crop = [0.5, 50, 99.5]
  const style = { '--cover-x': crop[tile % 3] + '%', '--cover-y': crop[Math.floor(tile / 3)] + '%' }
  return {
    id, title, group, collection, unit, summary,
    href: '#' + id,
    number: String(index + 1).padStart(2, '0'),
    style: style as CSSProperties,
  }
})

export const archiveIndex = new Map(archives.map(item => [item.id, item]))
export const wrap = (index: number, count: number) => ((index % count) + count) % count
