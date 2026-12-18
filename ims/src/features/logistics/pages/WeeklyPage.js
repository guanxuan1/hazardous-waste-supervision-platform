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
import { card, deck, feature, facts, priority } from '../../shared/record-cards.js'
import { workArea, info, tons } from '../components/shared.js'
import { forecastBySite, nextPeriod, weeklyRecords } from '../domain/forecast.js'
import '../../registry/record-views.css'
import '../../shared/extensions.css'

function decide(c, r) {
  const editor = form(
    '周计划 · ' + r.site,
    [
      {
        key: 'decision',
        label: '处理决定',
        type: 'select',
        options: ['采纳', '调整', '不采纳'],
        value: r.suggestion === '待核对' ? '调整' : '采纳',
        required: true,
        hint: '建议 · ' + r.suggestion,
      },
      {
        key: 'rhythm',
        label: '调整后频次',
        type: 'select',
        allowOther: true,
        options: ['每两周 1 车次', ...Array.from({ length: 7 }, (_, i) => '每周 ' + (i + 1) + ' 车次')],
      },
      { key: 'note', label: '处理理由（调整或不采纳必填）', type: 'textarea', hint: r.reference },
    ],
    (values) =>
      c.act('save', 'dossiers', '', {
        ...values,
        kind: 'weekly',
        source: r.id,
        week: r.week,
        pending: r.qty,
        recommendation: r.suggestion,
        basis: r.reference,
        sampleIds: r.history.map((b) => b.id + ' ' + b.received + '吨').join('、') || '无签收样本',
      }),
    '记录决定',
  )
  const sync = () => {
    const field = editor.elements.rhythm
    field.required = editor.elements.decision.value === '调整'
    field.disabled = !field.required
    if (field.disabled) field.value = ''
    field.dispatchEvent(new Event('change'))
  }
  editor.elements.decision.onchange = sync
  sync()
}
export default function WeeklyPage(c) {
  const next = nextPeriod(c.today)
  const rows = priority(
    forecastBySite(c.data, c.today).map((r) => {
      const records = weeklyRecords(c.data.dossiers, r.id, next)
      const latest = records[0]
      const suggestion = r.frequency ? r.frequency + ' 车次 / 周' : r.project?.rhythm || '待核对'
      const basis = r.peer
        ? '相似点位 · ' +
          r.peer.t.company +
          ' / ' +
          r.peer.t.name +
          (r.peer.matching ? ' · 同实验类型' : ' · 同代码、相近容量')
        : r.basis
      return {
        ...r,
        records,
        latest,
        suggestion,
        reference: basis + ' · 样本 ' + r.history.length + ' 批',
        status: latest?.status || '待决定',
      }
    }),
    c.pageId,
  )
  const head = kpis(
    [
      ['预测合计', fmt(sum(rows, 'week')), '吨', 'ChartSpline'],
      ['样本不足', rows.filter((r) => r.week == null).length, '个', 'Layers'],
      ['待安排', fmt(sum(rows, 'qty')), '吨', 'Truck'],
      ['已排计划', rows.filter((r) => r.status === '已排计划').length, '个', 'MapPin'],
    ],
    [
      metricURL('forecast', '下周预测合计'),
      metricURL('forecast', '待补充样本'),
      metricURL('forecast', '待安排量'),
      { filter: { status: '已排计划' } },
    ],
  )
  function history(r) {
    c.modal(
      '决定记录 · ' + r.site,
      r.records
        .map((p) =>
          kv([
            ['记录', p.id],
            ['决定', p.decision],
            ['时间', p.recorded],
            ['经办账号', p.operator],
            ['改造版号', p.project],
            ['代码', p.code],
            ['测算依据', p.basis],
            ['样本明细', p.sampleIds],
            ['周预测', tons(p.week)],
            ['待安排', tons(p.pending)],
            ['建议', p.recommendation],
            ['确认节奏', p.rhythm || '未采纳'],
            ['理由', p.note],
          ]),
        )
        .join(''),
    )
  }
  const actions = (r) =>
    (r.records.length ? btn('决定记录', () => history(r), 'compact') : '') +
    link('改造档案', 'labs/' + r.id, 'compact') +
    (c.can('调度员') ? btn(r.latest ? '重新决定' : '处理建议', () => decide(c, r), 'primary compact') : '')
  return workArea(
    head,
    info(
      next +
        ' 起的 7 日计划。按近 28 天签收量估算周均需求。本站少于两批时优先参考同代码、同实验类型且容量相近的点位。按最新决定统计，排入计划后仍需办理预约和派车。',
    ),
    table({
      title: '点位计划',
      rows,
      actions: link('需求预测', 'forecast'),
      filters: [
        ['status', '决定状态'],
        ['zone', '全部辖区'],
      ],
      visual: deck(c, '周计划', 'CalendarDays', (r) =>
        card(c, r, {
          title: r.site,
          sub: r.company + ' · ' + r.code,
          tone: r.latest ? 'teal' : 'blue',
          body:
            feature(
              'CalendarDays',
              '建议 · ' + r.suggestion,
              r.week == null ? '样本不足' : tons(r.week),
              r.reference,
            ) +
            facts([
              ['本站近 28 天签收', r.own.length + ' 批 · ' + tons(sum(r.own, 'received'))],
              ['确定节奏', r.latest?.rhythm || '—'],
            ]),
          actions: actions(r),
        }),
      ),
      columns: [
        ['企业', 'company'],
        ['点位', 'site'],
        ['废物代码', 'code'],
        ['预测量', (r) => tons(r.week)],
        ['依据', 'reference'],
        ['建议频次', 'suggestion'],
        ['确定节奏', (r) => c.esc(r.latest?.rhythm || '—')],
        ['状态', (r) => tag(r.status)],
        ['操作', actions],
      ],
    }),
  )
}
