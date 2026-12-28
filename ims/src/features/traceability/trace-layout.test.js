import { describe, it, expect } from 'vitest'
import { arrange, magnify, origin, relations } from './trace-layout'

const rows = Array.from({ length: 86 }, (_, i) => ({
  order: { id: String(i), waste: ['实验室废液', '废有机溶剂', '废润滑油', '废包装物'][i % 4], amount: 2 },
}))
describe('连续溯源图谱', () => {
  it('筛选和布局变化后废有机溶剂的批次及图例仍为白色', () => {
    const solvent = rows.filter((b) => b.order.waste === '废有机溶剂')
    for (const data of [rows, solvent]) {
      const { groups, stars } = arrange(data, data === solvent)
      const group = groups.find((g) => g.name === '废有机溶剂')
      expect(group.color).toBe('#ffffff')
      expect(stars.filter((s) => s.group === group)).toHaveLength(solvent.length)
    }
  })
  it('同一画布覆盖全部订单，横竖屏均不丢失编号', () => {
    for (const portrait of [true, false]) {
      const { stars, groups, w, h } = arrange(rows, portrait)
      expect(stars).toHaveLength(86)
      expect(groups.map((g) => g.count)).toEqual([22, 22, 21, 21])
      expect(stars.every((s) => s.x > 0 && s.x < w && s.y > 0 && s.y < h)).toBe(true)
      expect(new Set(stars.map((s) => s.branch.order.id)).size).toBe(86)
    }
  })
  it('鼠标指向的世界坐标不随缩放改变，缩放有限位', () => {
    const from = { k: 1.7, x: 196, y: -100 }
    const point = { x: -250, y: 131 }
    for (const factor of [1.2, 5, 0.9]) {
      const next = magnify(from, factor, point)
      expect((point.x - from.x) / from.k).toBeCloseTo((point.x - next.x) / next.k)
      expect((point.y - from.y) / from.k).toBeCloseTo((point.y - next.y) / next.k)
      expect(next.k).toBeLessThanOrEqual(8)
    }
    expect(magnify(from, 0.1, point)).toEqual(origin)
  })
  it('同企业或同接收单位连线，空值不连线，无重复边', () => {
    const orders = [{ company: '甲', destination: '乙' }, { company: '甲' }, { destination: '乙' }, {}]
    const { stars } = arrange(
      orders.map((order) => ({ order })),
      false,
    )
    expect(relations(stars).map((edge) => edge.source)).toEqual([true, false])
  })
})
