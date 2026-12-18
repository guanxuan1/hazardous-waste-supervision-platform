import { esc, fmt, icon, link, sum, table } from '../../../components/operations/ui.js'
import { workArea } from '../../logistics/components/shared.js'
import { deck, ribbon, facts } from '../../shared/record-cards.js'
import { disposalLedger } from '../domain/ledger.js'

function facilities(c, arrived) {
  const names = new Set(c.data.companies.filter((r) => r.type === '处置单位').map((r) => r.name))
  for (const batch of arrived) if (batch.destination) names.add(batch.destination)
  return Array.from(names, (name) => {
    const company = c.data.companies.find((r) => r.name === name && r.type === '处置单位')
    const list = arrived.filter((b) => b.destination === name)
    const pending = list.filter((b) => b.status === '在途').length
    const seen = list.filter((b) => b.status !== '在途')
    const received = sum(seen, 'received')
    const disposed = sum(
      seen.filter((r) => r.status === '已处置'),
      'disposed',
    )
    const stock = sum(
      seen.filter((r) => r.status === '已签收'),
      'received',
    )
    const rate = received ? (100 * disposed) / received : null
    return {
      name,
      id: company?.id,
      zone: company?.zone || list[0]?.zone,
      received,
      disposed,
      pending,
      stock,
      rate,
      batches: list.length,
      status: stock > 0 ? '有库存' : pending ? '待接收' : received ? '已出库' : '暂无批次',
    }
  })
}

export default function DisposalOverviewPage(c) {
  const { arrived, seen, stock, done } = disposalLedger(c)
  const head = ribbon([
    ['receive/incoming', 'Truck', '在途待接收', arrived.length - seen.length, '批'],
    ['stock/available', 'Warehouse', '在库净重', fmt(sum(stock, 'received')), '吨'],
    ['disposal/processed', 'Recycle', '累计处置', fmt(sum(done, 'disposed')), '吨'],
    ['receipts', 'FileCheck2', '已登记凭证', done.filter((b) => b.receipt).length, '份'],
  ])
  const percent = (r) => (r.rate == null ? '—' : r.rate.toFixed(1) + '%')
  const actions = (r) => {
    const suffix = r.id ? '/' + r.id : ''
    return (
      link('入库明细', 'stock' + suffix, 'compact') +
      link('查看去向', 'destinations' + suffix, 'primary compact')
    )
  }
  function render(r) {
    const tone = r.stock ? 'violet' : r.pending ? 'blue' : 'teal'
    return `<article class="batch-card record-card" data-tone="${tone}">
      <div class="batch-top"><span class="batch-destination">${icon('MapPin', 15)}${esc(r.zone)}</span><span class="tag">${esc(r.status)}</span></div>
      <h3>${esc(r.name)}</h3>
      <div class="record-feature plant-balance"><div>
        <span>${icon('Warehouse', 16)} 在库净重</span>
        <strong>${fmt(r.stock)} 吨</strong><small>待接收 ${r.pending} 批</small>
      </div>
      <div class="plant-ring"><svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" stroke-opacity=".13" stroke-width="7"/>
        <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" stroke-width="7" pathLength="100" stroke-dasharray="${Math.min(100, r.rate ?? 0)} 100" transform="rotate(-90 50 50)" />
      </svg><b>${percent(r)}</b><small>处置率</small></div></div>
      ${facts([
        ['累计签收', fmt(r.received) + ' 吨'],
        ['累计处置', fmt(r.disposed) + ' 吨'],
      ])}
      <footer class="batch-foot"><span>${icon('Package', 15)} 共 ${r.batches} 批</span><div>${actions(r)}</div></footer>
    </article>`
  }
  return workArea(
    head,
    table({
      title: '处置单位',
      rows: facilities(c, arrived),
      search: '搜索单位、园区或编号',
      filters: [
        ['status', '全部状态'],
        ['zone', '全部园区'],
      ],
      actions:
        link('收水排放', 'outfall') + link('末端接收' + icon('ArrowUpRight', 15), 'receive', 'primary'),
      visual: deck(c, '库存卡', 'Warehouse', render),
      columns: [
        ['处置单位', 'name'],
        ['园区', 'zone'],
        ['待接收 (批)', 'pending'],
        ['累计签收 (吨)', (r) => fmt(r.received)],
        ['在库净重 (吨)', (r) => fmt(r.stock)],
        ['累计处置 (吨)', (r) => fmt(r.disposed)],
        ['处置率', percent],
        ['操作', actions],
      ],
    }),
  )
}
