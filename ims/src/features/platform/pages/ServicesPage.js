import { btn, esc, icon, kpis, link, table } from '../../../components/operations/ui.js'
import { workArea, info } from '../../logistics/components/shared.js'
import { deck } from '../../shared/record-cards.js'
import { applications } from '../../workspace/water-tasks'
import { openWaterHub } from '../../shared/water/hub'
import '../../shared/extensions.css'

export default function ServicesPage(c) {
  const d = applications(c.data.dossiers)
  const assigned = (r,role)=>r.taskRole===role && (c.role==='演示管理员' || r.mine)
  const routes = [
    [
      '企业端',
      'Building2',
      '企业经办人',
      '企业报备、合同、年度计划与月报',
      ['water/filing', 'water/change', 'water/agreement', 'water/annual', 'water/monthly', 'water/pickup', 'water/manifest', 'outfall/quality'],
      ['草稿', '退回修改'],
    ],
    [
      '处理中心',
      'Recycle',
      '处置员',
      '受理收水、确认签收并登记排放',
      ['water/agreement', 'outfall/pickup', 'outfall/outlet', 'outfall/quality'],
      ['处理中心确认', '注销待确认', '转移中'],
    ],
    [
      '属地分局',
      'ShieldCheck',
      '审批员',
      '审核企业报备、年度转移计划',
      ['water/filing', 'water/change', 'water/annual','water/pickup','outfall/quality', 'signals', 'review'],
      ['审核中'],
    ],
    [
      '市级统计',
      'ChartSpline',
      '全岗位只读分析',
      '跨辖区查询、核对差额及统计导出',
      ['balance', 'analysis', 'summary', 'logs'],
      [],
    ],
    ['收运司机', 'Truck', '驾驶员', '接单、节点反馈、废水收运确认', ['driver', 'outfall/pickup'], ['待转移']],
    ['调度中心', 'Route', '调度员', '建议采纳、路线预演和派车', ['weekly', 'campus', 'dispatch'], []],
  ]
  const names = {
    filing: '企业报备',
    change: '信息变更',
    manifest: '联单查询',
    agreement: '废水合同',
    annual: '年度计划',
    monthly: '储水能耗',
    pickup: '收水联单',
    outlet: '处理排放',
    quality: '污染物检测',
  }
  const rows = routes.map(([name, glyph, role, summary, paths, states]) => ({
    name,
    glyph,
    role,
    summary,
    paths,
    states,
    count: states.length ? d.filter((r) => assigned(r,role)).length : null,
  }))
  const actions = (r) =>
    r.paths
      .map((path) => {
        const [page, kind] = path.split('/')
        if (page === 'water' || page === 'outfall') {
          return btn(esc(names[kind] || c.titles[page]), () => openWaterHub(kind || 'inbox'), 'compact')
        }
        return link(
          esc(
            names[path.split('/')[1]] ||
              { driver: '司机任务反馈', weekly: '收运周计划', campus: '园区调度沙盘' }[path] ||
              c.titles[path],
          ),
          path,
          'compact',
        )
      })
      .join('')
  const items = [
    ['企业待提交', rows[0].count, '单', 'Building2'],
    ['中心待办', rows[1].count, '单', 'Recycle'],
    ['待审核', rows[2].count, '单', 'ShieldCheck'],
    ['待转移', rows[4].count, '单', 'Truck'],
  ]
  const head = kpis(
    items,
    items.map(() => ({})),
  )
  const selected = [0, 1, 2, 4][items.findIndex(([label]) => c.metric === label)]
  if (selected !== undefined) {
    const role = rows[selected]
    const tasks = d.filter((r) => assigned(r,role.role))
    const open = (r) => btn('查看单据', () => openWaterHub(r.kind, r.id), 'primary compact')
    return workArea(
      head,
      table({
        title: role.name + ' · ' + role.role,
        rows: tasks,
        search: '搜索单据编号或企业',
        actions: link('全部事项', 'services'),
        filters: [['status', '全部状态']],
        columns: [
          ['编号', 'id'],
          ['事项', 'name'],
          ['企业', 'company'],
          ['状态', 'status'],
          ['操作', open],
        ],
        visual: deck(
          c,
          '待办卡',
          role.glyph,
          (r) => `<article class="batch-card">
        <div class="service-title">${icon(role.glyph)}${esc(r.name)}</div>
        <div class="batch-sub">${esc(r.company)} · ${esc(r.id)}</div>
        <div class="batch-foot">${esc(r.status)}${open(r)}</div></article>`,
        ),
      }),
    )
  }
  return workArea(
    head,
    info('待办按当前账号可查看的废水单据统计，办理权限取决于所属单位和岗位。外部报送尚未接入。'),
    table({
      title: '按角色办理',
      rows,
      search: '搜索角色或事项',
      actions: link('账号与权限', 'users'),
      visual: deck(
        c,
        '办事卡',
        'Layers',
        (
          r,
        ) => `<article class="batch-card"><div class="service-title">${icon(r.glyph)}${r.name}</div><div class="batch-sub">${r.summary}</div>
 <div class="record-feature"><div><span>${r.role}</span><strong>${r.count == null ? r.paths.length + ' 个入口' : r.count + ' 单待办'}</strong></div></div><div class="flex">${actions(r)}</div></article>`,
      ),
      columns: [
        ['端口', 'name'],
        ['演示岗位', 'role'],
        ['事项', 'summary'],
        ['废水待办', 'count'],
        ['操作', actions],
      ],
    }),
  )
}
