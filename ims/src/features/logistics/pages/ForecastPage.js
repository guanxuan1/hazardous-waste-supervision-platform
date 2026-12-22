import { btn, esc, fmt, kpis, kv, sum, tag } from '../../../components/operations/ui.js'
import { forecastBySite } from '../domain/forecast.js'
import { companyColumn, list } from '../components/BatchTable.js'
import { demandChart } from '../components/DemandChart.js'
import { info, jump, links, tons, workArea } from '../components/shared.js'
import '../styles/demand.css'

const frequency = (r) =>
  r.frequency ? r.recommendation : r.recommendation === '待核对' ? '待核对' : r.recommendation + '（档案）'

export function showForecast(r, c) {
  c.modal(
    '测算明细 · ' + r.site,
    kv([
      ['产废企业', r.company],
      ['测算依据', r.reference],
      ['相似点位与相似度', r.peers.map((p) => p.name + ' · ' + fmt(p.score * 100) + '%').join('、') || '—'],
      ['本站签收天数', r.days + ' 天'],
      ['液位', r.level + '%' + (r.urgent ? ' · 已达预警线' : '')],
      ['签收样本', r.history.length + ' 批'],
      ['本站近 28 天签收量', tons(sum(r.own, 'received'))],
      ['历史周均基线', tons(r.baseline)],
      ['下周预测', tons(r.week)],
      ['单次参考量', tons(r.typicalT)],
      ['可用最大核载', r.capacityT ? tons(r.capacityT) : '未匹配'],
      ['待安排收运量', tons(r.qty)],
      ['建议频次', frequency(r)],
    ]) +
      info(
        '近 28 天至少有 3 个签收日且近 14 天有签收时，按收运间隔估算产废速度，近期样本权重更高。否则参考最多 3 个同代码点位，综合容量、实验类型和园区。取预测量与待安排量的较大值，按参考单次量与可用核载的较小值估算车次。',
      ) +
      `<div class="lg-samples">${r.history.map((b) => `<div class="bar">${c.inline ? btn(esc(b.id), () => c.detail(b.id)) : jump(esc(b.id), 'trace', b.id)}${esc(b.date)}<b>${tons(b.received)}</b></div>`).join('')}</div>`,
  )
}

export default function ForecastPage(context) {
  const rows = forecastBySite(context)
  const test = context.forecast.backtest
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
    ['建议频次', (r) => esc(frequency(r))],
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
    info(
      '签收量用于估计产废需求，样本不足的点位不计入合计。' +
        (test.count
          ? '上周回测覆盖 ' +
            test.count +
            ' 个点位，平均绝对误差 ' +
            tons(test.maeT) +
            '，周均基线误差 ' +
            tons(test.baselineMaeT) +
            '。'
          : '暂无可回测点位。'),
    ),
    list(
      context,
      '分点位需求预测',
      rows,
      columns,
      jump('收运周计划', 'weekly') + jump('收运预约', 'booking') + jump('待派试算', 'dispatch', 'optimize'),
      [
        ['zone', '全部园区'],
        ['basis', '全部依据'],
      ],
      visual,
    ),
  )
}
