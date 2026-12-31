import { describe, expect, it } from 'vitest'
import { activeModule, businessEnd, canVisit, landingFor, modulesFor, utilityGroups, activeItem } from './audience'

describe('按登录身份生成业务导航', () => {
  it.each([
    ['企业经办人','产废企业端','workbench','工作台 企业档案 计划与收运 联单追溯 台账与对账'],
    ['处置员','处置企业端','workbench','工作台 业务受理 整车接收 处置管理 联单追溯 运营分析'],
    ['审批员','环境分局端','supervision','监管总览 辖区档案 业务审批 联单追溯 收运监管 智能监管 统计分析'],
    ['运维员','产业中心端','analysis','运营总览 基础档案 收运调度 联单追溯 风险校验 平台管理'],
    ['驾驶员','产业中心端','workbench','任务 作业 联单 通知'],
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
  it('工具入口保留授权，审批与协查只在各自入口出现', () => {
    for (const role of ['企业经办人', '处置员', '审批员', '运维员', '驾驶员', '网格员']) {
      const { notices, account } = utilityGroups(role)
      const modules = modulesFor(role)
      const paths = modules.flatMap(group => group.items.map(item => item.path))
      expect(new Set(paths).size).toBe(paths.length)
      for (const link of [...notices, ...account]) expect(canVisit(role, link.path)).toBe(true)
      expect(paths.includes(landingFor(role))).toBe(true)
    }
    expect(utilityGroups('处置员').account.map(item => item.path)).toEqual(['companies'])
    expect(utilityGroups('运维员').account.map(item => item.path)).toEqual(['workbench'])
    expect(utilityGroups('企业经办人').notices.map(item => item.path)).toEqual(['messages','alerts'])
    expect(utilityGroups('网格员')).toEqual({notices: [], account: []})
    expect(modulesFor('网格员').flatMap(m => m.items.map(i => i.path))).toEqual(['grid'])
    expect(canVisit('网格员', '#workbench')).toBe(false)
    expect(activeItem(modulesFor('审批员'), 'water/closure').path).toBe('workbench')
    expect(activeItem(modulesFor('企业经办人'), 'water/closure').path).toBe('water/filing')
    expect(activeItem(modulesFor('处置员'), 'governance/adjust').path).toBe('governance/bills')
    expect(activeItem(modulesFor('审批员'), 'cockpit/screen').title).toBe('调度监控')
  })
  it('环境局端联单追溯只保留溯源球入口', () => {
    const tracing = modulesFor('审批员').find(group => group.name === '联单追溯')
    expect(tracing?.items).toEqual([{ path: 'traceability', title: '溯源球' }])
    expect(canVisit('审批员', '#water/manifest')).toBe(false)
    expect(canVisit('审批员', '#outfall/outlet')).toBe(false)
  })
  it('旧链接按当前账号定位模块，隐藏无权访问的管理菜单', () => {
    expect(activeModule(modulesFor('企业经办人'), '#outfall/pickup').name).toBe('计划与收运')
    expect(activeModule(modulesFor('处置员'), '#water/pickup').name).toBe('业务受理')
    expect(canVisit('企业经办人', '#users')).toBe(false)
    expect(canVisit('处置员', '#review')).toBe(false)
    expect(canVisit('核查员', '#governance/matrix')).toBe(false)
    expect(canVisit('驾驶员', '#cockpit/screen?view=campus')).toBe(false)
    expect(canVisit('驾驶员', '#governance/bills')).toBe(false)
    expect(canVisit('驾驶员', '#governance/YW-2612-005')).toBe(true)
    expect(canVisit('未知岗位', '#platform')).toBe(false)
    expect(modulesFor('未知岗位')).toEqual([])
  })
  it.each(['审批员', '核查员', '复核员'])('%s 负责辖区核查，规则与模型统一在产业中心维护', role => {
    for (const path of ['#rules', '#models']) {
      expect(canVisit(role, path)).toBe(false)
      expect(activeModule(modulesFor('运维员'), path).name).toBe('平台管理')
    }
    expect(canVisit(role, '#variance')).toBe(true)
    expect(canVisit(role, '#governance/matrix')).toBe(false)
  })
  it.each(['演示管理员','驾驶员','处置员','核查员','企业经办人'])('%s 不可经书签打开已下线的演练、实验室及危废流程', role => {
    for (const path of ['#labs', '#reagents', '#approval', '#batches', '#stock', '#reuse', '#trace/PC-2612-020',
      '#cockpit/screen?view=driver', '#governance/PC-2612-001', '#analysis/trial', '#services']) {
      expect(canVisit(role, path)).toBe(false)
    }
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
    ['处置员','调度员'], ['审批员','核查员'], ['审批员','复核员'], ['运维员','演示管理员'],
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
    expect(canVisit('调度员', 'cockpit/screen')).toBe(false)
    expect(canVisit(actor, 'cockpit/screen')).toBe(true)
  })
})
