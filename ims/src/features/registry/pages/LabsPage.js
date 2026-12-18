import {
  btn,
  form,
  fmt,
  kv,
  kpis,
  link,
  metricURL,
  sum,
  table,
  tag,
} from '../../../components/operations/ui.js'
import { card, deck, facts, feature, priority } from '../../shared/record-cards.js'
import { workArea, info } from '../../logistics/components/shared.js'
import { forecastBySite, nextPeriod, weeklyRecords } from '../../logistics/domain/forecast.js'

function edit(c, r) {
  const prev = r.project ?? {}
  const field = (key, label, options) => ({
    key,
    label,
    type: options ? 'select' : 'text',
    options,
    required: true,
    value: prev[key] ?? '',
  })
  const choices = (key, label, options) => ({
    ...field(key, label, options),
    allowOther: true,
  })
  form(
    '改造档案 · ' + r.site,
    [
      field('experiment', '实验类型', ['配方研发', '理化检验', '微生物', '稳定性试验', '中试', '其他']),
      field('commissioned', '投用情况', ['未投用', '试运行', '已投用', '停用']),
      choices('pipeline', '收集管路', ['专用管路', '分区管路', '无固定管路']),
      choices(
        'packaging',
        '包装方式',
        c.data.wastes.map((item) => item.package),
      ),
      field('rhythm', '初始收集节奏', ['每周', '每两周', '按暂存阈值']),
      choices('manager', '项目负责人（演示）', [
        ...c.data.people.filter((p) => p.status === '正常' && p.company === r.company).map((p) => p.name),
        ...c.data.users.filter((u) => u.status === '启用' && u.company === r.company).map((u) => u.name),
      ]),
      { key: 'note', label: '改造内容与变更依据', type: 'textarea', required: true },
    ],
    (values) => c.act('save', 'dossiers', '', { kind: 'project', source: r.id, ...values }),
    '保存新版本',
  )
}
export default function LabsPage(c) {
  const all = forecastBySite(c.data, c.today)
  const rows = priority(
    all.map((r) => {
      const versions = c.data.dossiers
        .filter((p) => p.kind === 'project' && p.source === r.id)
        .sort((a, b) => b.revision - a.revision)
      return {
        ...r,
        versions,
        status: r.project?.commissioned || '待建档',
        version: r.project?.revision || 0,
        quantity: sum(r.own, 'received'),
      }
    }),
    c.pageId,
  )
  const period = nextPeriod(c.today)
  const planned = rows.filter((r) => weeklyRecords(c.data.dossiers, r.id, period)[0]?.status === '已排计划')
  const head = kpis(
    [
      ['产废点', rows.length, '个', 'MapPin'],
      ['已建档', rows.filter((r) => r.project).length, '个', 'Layers'],
      ['相似参考', rows.filter((r) => r.peer).length, '个', 'ChartSpline'],
      ['已排计划', planned.length, '个点位', 'CalendarDays'],
    ],
    [
      'sites',
      { match: (r) => Boolean(r.project) },
      { match: (r) => Boolean(r.peer) },
      metricURL('weekly', '已排计划'),
    ],
  )
  function versions(r) {
    c.modal(
      '改造版本 · ' + r.site,
      r.versions
        .map((p) =>
          kv([
            ['版本', 'V' + p.revision + ' · ' + p.id],
            ['时间', p.recorded],
            ['项目负责人', p.manager],
            ['实验类型', p.experiment],
            ['投用情况', p.commissioned],
            ['暂存设施', p.storage],
            ['登记容积', p.capacity + ' m³'],
            ['废物代码', p.code],
            ['收集管路', p.pipeline],
            ['包装方式', p.packaging],
            ['节奏', p.rhythm],
            ['变更依据', p.note],
          ]),
        )
        .join(''),
    )
  }
  const actions = (r) =>
    (r.version ? btn('历史版本', () => versions(r), 'compact') : '') +
    link('周计划', 'weekly/' + r.id, 'compact') +
    (c.can('企业经办人') ? btn(r.version ? '更新档案' : '建档', () => edit(c, r), 'primary compact') : '')
  return workArea(
    head,
    info('企业经办人可按产废点登记或更新改造档案。每次保存形成独立版本，近 28 天签收量只计本站。'),
    table({
      title: '点位改造',
      rows,
      filters: [
        ['status', '投用情况'],
        ['zone', '全部辖区'],
      ],
      visual: deck(c, '改造卡', 'Layers', (r) =>
        card(c, r, {
          title: r.site,
          sub: r.company,
          tone: r.project ? 'teal' : 'slate',
          body:
            feature(
              'Layers',
              r.version ? 'V' + r.version + ' · ' + r.project.experiment : '暂无改造版本',
              r.code,
              r.project?.pipeline || '请核实收集管路与包装方式',
            ) +
            facts([
              ['本站签收', fmt(r.quantity) + ' 吨'],
              ['收集节奏', r.project?.rhythm || '待确认'],
              ...(r.peer ? [['相似参考', r.peer.t.company + ' · ' + r.peer.t.name]] : []),
            ]),
          actions: actions(r),
        }),
      ),
      columns: [
        ['企业', 'company'],
        ['点位', 'site'],
        ['废物代码', 'code'],
        ['版本', 'version'],
        ['本站签收 (吨)', (r) => fmt(r.quantity)],
        ['状态', (r) => tag(r.status)],
        ['操作', actions],
      ],
    }),
  )
}
