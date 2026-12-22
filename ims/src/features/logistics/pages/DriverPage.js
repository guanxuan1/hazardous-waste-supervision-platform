import { btn, esc, link, tag, table, kpis } from '../../../components/operations/ui.js'
import { card, deck, facts, feature } from '../../shared/record-cards.js'
import { workArea, info, tons } from '../components/shared.js'
import { stageRows } from '../domain/stages.js'
import { actionFor } from '../components/BatchTable.js'
import '../../registry/record-views.css'
import '../../shared/extensions.css'

export function driverNext(r) {
  if (r.status === '在途') return r.driverNode === '离开' ? '待签收' : '离开'
  return !r.driverNode ? '接单' : r.driverNode === '接单' ? '到达' : '现场交接'
}
export function driverRecord(c, r, node) {
  c.form(
    '司机' + node + ' · ' + r.id,
    [
      {
        key: 'note',
        label: node === '异常' ? '异常地点与原因' : '现场备注',
        type: 'textarea',
        required: node === '异常',
        hint: r.plate + ' · ' + r.site + ' → ' + r.destination,
      },
    ],
    (v) => c.act('driverNode', 'batches', r.id, { node, ...v }),
    node === '异常' ? '上报并生成预警' : '确认' + node,
  )
}
export default function DriverPage(c) {
  const rows = stageRows(c.data.batches, ['已派车', '在途'], c.pageId).map((r) => ({
    ...r,
    next: driverNext(r),
  }))
  function actions(r) {
    const detail = btn('记录', () => c.detail(r.id), 'compact')
    if (!c.can('驾驶员')) return detail + link('调度详情', 'dispatch/' + r.id, 'compact')
    const submit =
      r.next === '待签收'
        ? ''
        : r.next === '现场交接'
          ? actionFor(r, c)
          : btn(r.next, () => driverRecord(c, r, r.next), 'primary compact')
    return detail + btn('报异常', () => driverRecord(c, r, '异常'), 'compact') + submit
  }
  const count = (s) => rows.filter((r) => r.next === s).length
  return workArea(
    kpis(
      [
        ['待接单', count('接单'), '批', 'ClipboardList'],
        ['待到达', count('到达'), '批', 'MapPin'],
        ['待交接', count('现场交接'), '批', 'Scale'],
        ['在途', rows.filter((r) => r.status === '在途').length, '批', 'Truck'],
      ],
      [
        { filter: { next: '接单' } },
        { filter: { next: '到达' } },
        { filter: { next: '现场交接' } },
        { match: (r) => r.status === '在途' },
      ],
    ),
    info(
      '驾驶员按接单、到达、现场交接、离开反馈。异常上报保留当前批次阶段，另生成待核查工单。演示岗位可查看全部车辆，未接入个人派单。',
    ),
    table({
      title: '执行任务',
      rows,
      search: '搜索车牌、司机或批次',
      actions: link('废水联单', 'outfall/pickup'),
      filters: [
        ['driver', '全部司机'],
        ['next', '下一步'],
      ],
      visual: deck(c, '司机卡', 'Truck', (r) =>
        card(c, r, {
          title: r.company,
          sub: r.site + ' · ' + r.slot,
          tone: r.status === '在途' ? 'teal' : 'blue',
          body:
            feature(
              'Truck',
              r.plate + ' · ' + r.driver,
              r.next === '待签收' ? r.next : '下一步 · ' + r.next,
              r.destination,
            ) +
            facts([
              ['申报量', tons(r.amount)],
              ['交接量', tons(r.handover)],
            ]),
          foot: esc(r.driverNode || '暂无节点'),
          actions: actions(r),
        }),
      ),
      columns: [
        ['批次', 'id'],
        ['企业', 'company'],
        ['上门时间', 'slot'],
        ['车牌', 'plate'],
        ['驾驶员', 'driver'],
        ['状态', (r) => tag(r.status)],
        ['节点', 'driverNode'],
        ['下一步', 'next'],
        ['操作', actions],
      ],
    }),
  )
}
