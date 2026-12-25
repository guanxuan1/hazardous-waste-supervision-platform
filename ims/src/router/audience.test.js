import { describe, expect, it } from 'vitest'
import { activeModule, businessEnd, canVisit, landingFor, modulesFor } from './audience'

describe('按登录身份生成业务导航', () => {
  it.each([
    ['企业经办人','产废企业端','workbench','企业档案 产废申报 收运预约 联单追溯 台账报表 消息中心'],
    ['处置员','处置企业端','cockpit/screen','基础档案 业务受理 收运调度 处置管理 运营分析 消息中心'],
    ['审批员','环境分局端','supervision','辖区档案 业务审批 源头溯源 收运监管 智能校验与监管 统计分析'],
    ['运维员','产业中心端','analysis','基础档案 源头溯源 收运调度 智能校验与监管 运营分析 平台管理'],
    ['驾驶员','处置企业端','cockpit/screen','基础档案 业务受理 收运调度 处置管理 运营分析 消息中心'],
  ])('%s 的首页和模块可以直接进入', (role, end, home, names) => {
    expect(businessEnd(role)).toBe(end)
    expect(landingFor(role)).toBe(home)
    expect(canVisit(role, home)).toBe(true)
    const modules = modulesFor(role)
    expect(modules.map(group => group.name)).toEqual(names.split(' '))
    for (const mod of modules) {
      expect(activeModule(modules, mod.items[0].path)).toBe(mod)
      for (const item of mod.items) {
        expect(item.title).toBeTruthy()
        expect(canVisit(role, item.path)).toBe(true)
      }
    }
  })
  it('旧链接按当前账号定位模块，隐藏无权访问的管理菜单', () => {
    expect(activeModule(modulesFor('企业经办人'), '#outfall/pickup').name).toBe('收运预约')
    expect(activeModule(modulesFor('处置员'), '#water/pickup').name).toBe('业务受理')
    expect(canVisit('企业经办人', '#users')).toBe(false)
    expect(canVisit('处置员', '#review')).toBe(false)
    expect(canVisit('核查员', '#governance/matrix')).toBe(false)
    expect(canVisit('驾驶员', '#cockpit/screen?view=campus')).toBe(true)
    expect(canVisit('驾驶员', '#governance/bills')).toBe(true)
    expect(canVisit('驾驶员', '#governance/YW-2612-005')).toBe(true)
    expect(canVisit('未知岗位', '#platform')).toBe(false)
    expect(modulesFor('未知岗位')).toEqual([])
  })
  it.each(['审批员', '核查员', '复核员'])('%s 能进入分局的校验规则与模型页面，分类矩阵仍限中心端', (role) => {
    const modules = modulesFor(role)
    for (const path of ['#rules', '#models']) {
      expect(canVisit(role, path)).toBe(true)
      expect(activeModule(modules, path).name).toBe('智能校验与监管')
      expect(canVisit('企业经办人', path)).toBe(false)
      expect(canVisit('处置员', path)).toBe(false)
    }
    expect(canVisit(role, '#governance/matrix')).toBe(false)
  })
  it.each(['访客', '未知岗位'])('%s 无工作台模块或可访问的业务链接', (role) => {
    expect(modulesFor(role)).toEqual([])
    for (const path of ['workbench', 'registry', 'notices', 'trace/PC-2612-086', 'cockpit/screen', 'water/pickup', 'supervision', 'analysis']) {
      expect(canVisit(role, path)).toBe(false)
    }
  })
  it.each(['演示管理员', '运维员'])('%s 的收水联单只有一个入口，新旧拉水链接都归入调度', (role) => {
    const modules = modulesFor(role)
    const links = modules.flatMap(group => group.items)
    expect(links.filter(item => item.title === '收水联单').map(item => item.path)).toEqual(['water/manifest'])
    for (const path of ['#water/pickup', '#outfall/pickup']) {
      expect(activeModule(modules, path).name).toBe('收运调度')
    }
  })
  it.each([
    ['处置员','驾驶员'], ['处置员','调度员'], ['审批员','核查员'], ['审批员','复核员'], ['运维员','演示管理员'],
    ['企业经办人', { type: 'employee', role: '企业经办人', companyId: 'QY-1' }],
    ['运维员', { type: 'platform', role: '调度员', company: '园区监管中心' }],
  ])('%s 与同端账号 %j 的首页、各级菜单、标题和顺序一致', (primary, peer) => {
    expect(landingFor(peer)).toBe(landingFor(primary))
    expect(modulesFor(peer)).toEqual(modulesFor(primary))
    for (const group of modulesFor(primary)) {
      for (const link of group.items) expect(canVisit(peer, link.path)).toBe(true)
    }
  })
  it('平台调度与处置企业调度从已认证机构区分', () => {
    const actor = { type: 'platform', role: '调度员', company: '园区监管中心', companyId: '' }
    expect(businessEnd(actor)).toBe('产业中心端')
    expect(businessEnd({ ...actor, type: 'employee', companyId: 'QY-1' })).toBe('处置企业端')
    expect(modulesFor(actor)).toEqual(modulesFor('运维员'))
    expect(modulesFor('调度员')).toEqual(modulesFor('处置员'))
    expect(canVisit('调度员', 'cockpit/screen?view=routes')).toBe(true)
  })
})
