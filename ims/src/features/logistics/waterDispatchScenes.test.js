import { describe, expect, it } from 'vitest'
import { defaultView, dispatchSpaces, dispatchStages, mapLayers } from './waterDispatchScenes'
import { modes } from '../analysis/screen/screenData'

describe('收运大屏的工作区和地图专题', () => {
  const names = actor => dispatchSpaces(actor).map(([, name]) => name)
  it('产业中心四个场景，环境局只看调度、任务和监管', () => {
    const center = { type: 'platform', role: '调度员', company: '园区监管中心' }
    expect(names(center)).toEqual(['调度驾驶舱', '收运任务中心', '智能调度中心', '收运监管中心'])
    for (const role of ['审批员', '核查员', '复核员']) {
      expect(names(role)).toEqual(['调度驾驶舱', '收运任务中心', '收运监管中心'])
    }
    for (const role of ['企业经办人', '处置员', '调度员', '驾驶员', '网格员']) expect(names(role)).toEqual([])
  })

  it('六个专题只切换地图图层，保留业务场景、筛选和面板选择', () => {
    const state = { ...defaultView('planning'), query: 'YW-1', stage: '已编排', hidden: true }
    expect(state.mode).toBe('dispatch')
    expect(modes.map(([key]) => key)).toEqual(['overview', 'dispatch', 'risk', 'forecast', 'water', 'device'])
    for (const [mode] of modes) {
      expect(Object.keys(mapLayers(mode))).toEqual(['water', 'risk'])
    }
    expect(defaultView('monitor')).toMatchObject({ mode: 'risk', layers: { risk: true, water: false } })
  })

  it('按原单筛选待调度、待下发、取消申请、同车待收齐和待接收', () => {
    const rows = [
      { id: 'A', status: '待调度', routePlan: { plate: '1' } },
      { id: 'B', status: '待转移', cancelReasons: [{}] },
      { id: 'C', status: '转移中', tripReady: false },
      { id: 'D', status: '转移中', meteringVersion: 1 },
      { id: 'E', status: '转移中', meteringVersion: 1, factoryAt: '10:00' },
      { id: 'F', status: '已接收', collected: 2, received: 1.8 },
    ]
    const ids = (space, stage) => rows.filter(
      dispatchStages(space, rows, new Set(['D'])).find(([label]) => label === stage)[1],
    ).map(r => r.id)
    expect(ids('planning', '已编排')).toEqual(['A'])
    expect(ids('tasks', '待核实取消')).toEqual(['B'])
    expect(ids('tasks', '待收齐')).toEqual(['C'])
    expect(ids('monitor', '关联预警')).toEqual(['D'])
    expect(ids('dashboard', '待接收')).toEqual(['E'])
    expect(ids('tasks', '已接收')).toEqual(['F'])
  })
})
