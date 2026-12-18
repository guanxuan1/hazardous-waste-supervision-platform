import { btn, esc, fmt, kpis, kv, sum, tag } from '../../../components/operations/ui.js'
import { forecastBySite } from '../domain/forecast.js'
import { companyColumn, list } from '../components/BatchTable.js'
import { demandChart } from '../components/DemandChart.js'
import { info, jump, links, tons, workArea } from '../components/shared.js'
import '../styles/demand.css'

const frequency = (r) => (r.frequency ? r.frequency + ' 车次 / 周' : '待核对')

function showForecast(r, c) {
  c.modal(
    '测算明细 · ' + r.site,
    kv([
      ['产废企业', r.company],
      ['参考企业', r.peer?.t.company || r.company],
      ['参照点位', r.peer?.t.name || r.site],
      ['签收样本', r.history.length + ' 批'],
      ['近 28 天签收量', tons(sum(r.history, 'received'))],
      ['周均量', tons(r.week)],
      ['待安排收运量', tons(r.qty)],
      ['建议频次', frequency(r)],
    ]) +
      info(
        '按最近 28 天内申报且已签收的批次净重合计除以 4，得到周均需求。样本少于 2 批时在同废物代码点位中优先参考实验类型相同、暂存容量接近的点位。按周均量与待安排量较大值除以可用车型最大载重，向上取整。',
      ) +
      `<div class="lg-samples">${r.history.map((b) => `<div class="bar">${jump(esc(b.id), 'trace', b.id)}${esc(b.date)}<b>${tons(b.received)}</b></div>`).join('')}</div>`,
  )
}

export default function ForecastPage(context) {
  const rows = forecastBySite(context.data, context.today)
  function actions(r, chart = false) {
    const next = r.pending[0]
    return links(
      btn('测算明细', () => showForecast(r, context), chart && !next ? 'primary' : 'ghost compact'),
      next
        ? jump(
            '去安排',
            next.status === '已批准' ? 'booking' : 'dispatch',
            next.id,
            chart ? 'primary' : 'ghost compact',
          )
        : '',
    )
  }
  const columns = [
    companyColumn,
    ['废物代码', 'code'],
    ['待安排', (r) => tons(r.qty)],
    ['下周预测', (r) => tons(r.week)],
    ['建议频次', frequency],
    ['计算依据', (r) => tag(r.basis)],
    ['操作', (r) => actions(r)],
  ]
  const visual = {
    label: '对比图',
    icon: 'ChartNoAxesCombined',
    size: 8,
    render: (part, filtered) => demandChart(part, filtered, frequency, (r) => actions(r, true)),
  }
  return workArea(
    kpis(
      [
        ['产废点', rows.length, '个', 'MapPin'],
        ['待安排量', fmt(sum(rows, 'qty')), '吨', 'Package'],
        ['下周预测合计', fmt(sum(rows, 'week')), '吨', 'ChartSpline'],
        ['待补充样本', rows.filter((s) => s.week == null).length, '个', 'ClipboardList'],
      ],
      [
        'sites',
        { match: (r) => r.qty > 0 },
        { match: (r) => r.week != null },
        { filter: { basis: '样本不足' } },
      ],
    ),
    info('基于近 28 天签收量估算下周需求。样本不足的点位不计入预测合计。生成收运任务前，企业仍需确认预约。'),
    list(
      context,
      '分点位需求预测',
      rows,
      columns,
      jump('收运周计划', 'weekly') + jump('收运预约', 'booking'),
      [
        ['zone', '全部园区'],
        ['basis', '全部依据'],
      ],
      visual,
    ),
  )
}
