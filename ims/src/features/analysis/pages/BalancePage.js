import { btn, esc, fmt, kpis, link, table, tag } from '../../../components/operations/ui.js'
import { deck, card, facts, feature } from '../../shared/record-cards.js'
import { workArea, info } from '../../logistics/components/shared.js'
import '../../shared/extensions.css'
import { waterOutlook } from '../water-outlook.js'

const kg = (n) => Math.round(n * 1000)
const tons = (n) => (n == null ? '—' : fmt(n / 1000) + ' 吨')
const sum = (rows, k) => rows.reduce((t, r) => t + kg(r[k]), 0)
function balances(c, month) {
  const sheets = c.data.dossiers
  const tickets = sheets.filter((r) => r.kind === 'pickup')
  return c.data.companies
    .filter((u) => ['产废企业', '处置单位'].includes(u.type))
    .map((unit) => {
      const center = unit.type === '处置单位'
      const source = sheets.find(
        (r) => r.kind === (center ? 'outlet' : 'monthly') && r.company === unit.name && r.period === month,
      )
      const trips = tickets.filter((t) =>
        center
          ? t.destination === unit.name && t.receiveDay?.startsWith(month)
          : t.company === unit.name && t.collectDay?.startsWith(month),
      )
      const amount = sum(trips, center ? 'received' : 'collected')
      const inflow = center ? amount : source ? kg(source.generated) : null
      const outflow = center ? (source ? kg(source.treated) : null) : amount
      const gap = source ? kg(source.opening) + inflow - outflow - kg(source.closing) : null
      const residual =
        source && center ? outflow - kg(source.reuse) - kg(source.discharged) - kg(source.loss) : null
      return {
        ...unit,
        center,
        source,
        trips,
        amount,
        inflow,
        outflow,
        gap,
        residual,
        status: !source ? '待填报' : gap || residual ? '待核对' : '账面平衡',
      }
    })
    .sort(
      (a, b) =>
        Number(b.status === '待核对') - Number(a.status === '待核对') ||
        Number(!!b.source) - Number(!!a.source),
    )
}

export default function BalancePage(c) {
  const month =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(c.pageId) && c.pageId <= c.today.slice(0, 7)
      ? c.pageId
      : c.today.slice(0, 7)
  const rows = balances(c, month)
  const choices = `<div class="bar ext-tip"><div class="flex"><label>核算月份 <input id="balance-month" type="month" max="${c.today.slice(0, 7)}" required value="${month}"></label>${btn(
    '查询',
    (e) => {
      const field = e.target.closest('.ext-tip').querySelector('input[type="month"]')
      if (field.reportValidity()) c.go('balance/' + field.value)
    },
    'primary',
  )}</div>
 <div class="flex">${link('企业月报', 'water/monthly') + link('处理排放', 'outfall/outlet') + link('收水联单', 'water/pickup')}</div></div>`
  const head = kpis(
    [
      ['已报月报', rows.filter((r) => r.source).length, '家', 'ClipboardCheck'],
      [
        '实际收运',
        fmt(rows.filter((r) => !r.center).reduce((n, r) => n + r.amount, 0) / 1000),
        '吨',
        'Truck',
      ],
      [
        '中心接收',
        fmt(rows.filter((r) => r.center).reduce((n, r) => n + r.amount, 0) / 1000),
        '吨',
        'PackageCheck',
      ],
      ['库存或去向待核对', rows.filter((r) => r.status === '待核对').length, '家', 'Scale'],
    ],
    [
      { match: (r) => Boolean(r.source) },
      { match: (r) => !r.center && r.trips.length > 0 },
      { match: (r) => r.center && r.trips.length > 0 },
      { filter: { status: '待核对' } },
    ],
  )
  // Compare the two readings on each receipt, never the totals of two different date cohorts.
  const tickets = c.data.dossiers.filter((r) => r.kind === 'pickup')
  const pending = tickets.filter((t) => t.collectDay?.startsWith(month) && t.received == null)
  const mismatch = tickets.filter(
    (t) =>
      t.receiveDay?.startsWith(month) &&
      t.collected != null &&
      t.received != null &&
      kg(t.collected) !== kg(t.received),
  )
  function inspect(list, label) {
    c.modal(
      month + ' · ' + label,
      list
        .map((t) => {
          const alert = c.data.alerts.find((a) => a.source === t.id && a.type === '收水联单量差')
          return `<div class="stack"><div class="bar">${link(esc(t.id), 'water/' + t.id)}${alert ? btn('查看工单', () => c.alert(alert)) : tag(t.status)}</div>
      <b>${esc(t.company)} → ${esc(t.destination)}</b>
      <span>收运 ${fmt(t.collected)} 吨 · ${esc(t.collectDay)}　接收 ${t.received == null ? '待确认' : fmt(t.received) + ' 吨 · ' + esc(t.receiveDay)}</span>
      ${t.received == null ? '' : '<strong>收运减接收　' + tons(kg(t.collected) - kg(t.received)) + '</strong>'}</div>`
        })
        .join(''),
    )
  }
  const transferCheck =
    pending.length || mismatch.length
      ? `<div class="bar ext-tip">
    <strong>收水联单核对</strong><div class="flex">
    ${pending.length ? btn('本月收运待接收 ' + pending.length + ' 单', () => inspect(pending, '待接收')) : ''}
    ${mismatch.length ? btn('本月接收有量差 ' + mismatch.length + ' 单', () => inspect(mismatch, '收运接收量差'), 'primary') : ''}
    </div></div>`
      : ''
  function actions(r) {
    const tripList = () =>
      c.modal(
        r.name + ' · ' + month,
        r.trips
          .map(
            (t) =>
              `<div class="bar">${link(esc(t.id), 'water/' + t.id)}${esc(t.status)}
              <span>${r.center?'接收':'收运'} · ${esc(r.center?t.receiveDay:t.collectDay)}</span>
              <b>${(r.center ? t.received : t.collected).toFixed(3)} 吨</b>
              ${link('凭证与回执','governance/'+t.id)}</div>`,
          )
          .join('') || info('本期没有对应的实际收运或接收记录。'),
      )
    return (
      btn('联单 ' + r.trips.length, tripList, 'compact') +
      link(
        r.source ? '查看月报' : '去填报',
        (r.center ? 'outfall/' : 'water/') + (r.source?.id || (r.center ? 'outlet' : 'monthly')),
        'primary compact',
      )
    )
  }
  return workArea(
    choices,
    head,
    transferCheck,
    month === c.today.slice(0, 7) ? waterOutlook(c) : '',
    info(
      '企业按期初 + 产生 − 收运 − 期末核对，中心按期初 + 接收 − 处理 − 期末核对，另核对处理 − 排放 − 回用 − 其他及损耗。收运和接收按各自实际日期入账。水表读数不折算为吨，缺少月报时不计算差额。',
    ),
    table({
      title: month + ' 水量核对',
      rows,
      filters: [
        ['type', '单位类型'],
        ['status', '核对结果'],
        ['zone', '全部辖区'],
      ],
      visual: deck(c, '平衡卡', 'Scale', (r) =>
        card(c, r, {
          title: r.name,
          sub: r.type + ' · ' + r.zone,
          tone: r.status === '待填报' ? 'slate' : r.gap || r.residual ? 'amber' : 'teal',
          body:
            feature(
              'Scale',
              '库存差额',
              tons(r.gap),
              r.center
                ? '处理去向差额 ' + tons(r.residual)
                : r.source
                  ? '本期用水 ' + fmt(r.source.water) + ' m³ · 用电 ' + fmt(r.source.power) + ' kWh'
                  : '缺少储水与能耗月报',
            ) +
            facts([
              ['期初', r.source ? fmt(r.source.opening) + ' 吨' : '—'],
              ['期末', r.source ? fmt(r.source.closing) + ' 吨' : '—'],
              [r.center ? '接收' : '产生', tons(r.inflow)],
              [r.center ? '处理' : '收运', tons(r.outflow)],
            ]),
          actions: actions(r),
        }),
      ),
      columns: [
        ['月份', () => month],
        ['单位', 'name'],
        ['类型', 'type'],
        ['期初 (吨)', (r) => fmt(r.source?.opening)],
        ['产生或接收', (r) => tons(r.inflow)],
        ['收运或处理', (r) => tons(r.outflow)],
        ['期末 (吨)', (r) => fmt(r.source?.closing)],
        ['库存差额', (r) => tons(r.gap)],
        ['去向差额', (r) => tons(r.residual)],
        ['状态', (r) => tag(r.status)],
        ['操作', actions],
      ],
    }),
  )
}
