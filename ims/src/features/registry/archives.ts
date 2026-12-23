import type { Dataset } from '../supervision/api/supervision.api'
import type { CSSProperties } from 'react'
import type { RouteInfo } from '../../router/navigation'
import { pages } from './menu.json'

// Each cover keeps its position in the photo sheet when the menu changes.
const covers: Record<string, [number, string, keyof Dataset, string, string]> = {
  companies: [0, '主体与资质', 'companies', '家', '查看企业类型、所属园区与联系方式'],
  sites: [1, '产废与暂存', 'sites', '个', '查看产废点位置、废物代码与当前液位'],
  storage: [2, '产废与暂存', 'sites', '个产废点', '核对暂存容量、剩余容积与液位'],
  vehicles: [3, '装备与改造', 'vehicles', '辆', '查看车辆核载、运输资质与可用时段'],
  people: [4, '主体与资质', 'people', '人', '核对所属单位、岗位与资质有效期'],
  devices: [5, '装备与改造', 'devices', '台', '查看设备读数、校准与维护记录'],
  wastes: [6, '产废与暂存', 'wastes', '项', '查询废水类别、代码与包装方式'],
  contracts: [7, '主体与资质', 'contracts', '份', '核对产废企业、处置单位与合同有效期'],
  labs: [8, '装备与改造', 'sites', '个产废点', '查看实验室改造版本、投运状态与收运计划'],
  registry: [-1, '主体与资质', 'companies', '家', '按企业查阅产废点、人员、设备和批次'],
}

export function isGallery(route: RouteInfo) {
  if (route.page !== 'registry' || route.pageId || route.metric) return false
  return new URLSearchParams(route.hash.split('?')[1]).get('view') !== 'records'
}

const entries = [...pages.filter(({ id }) => id !== 'registry'), { id: 'registry', title: '一企一档' }]
export const archives = entries.map(({ id, title }, index) => {
  const [tile, group, collection, unit, summary] = covers[id]
  const crop = [0.5, 50, 99.5]
  const style = tile < 0
    ? { '--archive-photo': 'url(/assets/plant.png) center / cover' }
    : { '--cover-x': crop[tile % 3] + '%', '--cover-y': crop[Math.floor(tile / 3)] + '%' }
  return {
    id, title, group, collection, unit, summary,
    href: id === 'registry' ? '#registry?view=records' : '#' + id,
    number: String(index + 1).padStart(2, '0'),
    style: style as CSSProperties,
  }
})

export const archiveIndex = new Map(archives.map(item => [item.id, item]))
export const wrap = (index: number, count: number) => ((index % count) + count) % count
