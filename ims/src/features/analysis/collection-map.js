import { esc, icon, ib, link, modal, event } from '../../components/operations/ui.js'
import { points, routePlan, sitePoint, tripPercent } from '../logistics/logistics.js'

export function mapPanel(c, scope) {
  const match = (r) => !scope.zone || scope.zone === r.zone
  const data = c.data
  const active = data.batches.filter((b) => match(b) && b.status === '在途' && b.date <= scope.date)
  const trips = active.filter((b, i) => active.findIndex((a) => a.plate === b.plate) === i)
  const place = ([x, y]) => `left:${x / 7.8}%;top:${(y - 82) / 2.652}%`
  function paint() {
    const plotted = new Map()
    const pin = (point, r) => {
      if (!plotted.has(point)) plotted.set(point, [])
      plotted.get(point).push(r)
    }
    data.sites
      .filter((s) => match(s) && s.status === '正常')
      .forEach((s) => pin(sitePoint({ ...s, site: s.name }), s))
    data.companies
      .filter(
        (d) =>
          d.type === '处置单位' &&
          d.status === '正常' &&
          (match(d) || active.some((b) => b.destination === d.name)),
      )
      .forEach((d) => pin(d.zone === '西部园区' ? 0 : d.zone === '北部园区' ? 15 : 17, d))
    const locations = Array.from(
      plotted,
      ([p, arr]) =>
        `<button title="${esc(arr.map((r) => r.name).join('、'))}" aria-label="${esc(arr[0].name)}" class="pin ${arr[0].type ? 'dest' : ''}" style="${place(points[p])}" ${event(() => modal('点位档案', arr.map((r) => link(esc(r.name) + '　' + esc(r.company || r.zone) + icon('ArrowUpRight', 16), 'traceability/' + r.id, 'hit')).join('')))}></button>`,
    ).join('')
    const routes = trips.map((r) => routePlan(r, c).nodes.map((i) => points[i]))
    const tracks = routes
      .map(
        (path, i) =>
          `<polyline points="${path.join(' ')}" stroke="var(--at-bg)" stroke-width="8"/><polyline points="${path.join(' ')}" stroke="${i ? 'var(--at-violet)' : 'var(--at-accent)'}" stroke-width="4"/><polyline class="march" points="${path.join(' ')}" stroke="#103446" stroke-width="2" stroke-dasharray="4 36"/>`,
      )
      .join('')
    const cars = trips
      .map((b, i) => {
        const route = routes[i]
        const lengths = route.slice(1).map(([x, y], j) => Math.hypot(x - route[j][0], y - route[j][1]))
        let remaining = (lengths.reduce((a, b) => a + b, 0) * tripPercent(b)) / 100
        let at = 0
        while (at < lengths.length - 1 && remaining > lengths[at]) remaining -= lengths[at++]
        const [x, y] = route[at].map((v, d) => v + ((route[at + 1][d] - v) * remaining) / (lengths[at] || 1))
        return `<a class="pin truckPin" style="${place([x, y])}" href="#dispatch/${esc(b.id)}" title="查看 ${esc(b.plate)} 轨迹">${icon('Truck', 19)}<b>${esc(b.plate)}</b></a>`
      })
      .join('')
    return `<div class="geo"><img alt="园区路网" src="/assets/streets.svg"><svg class="fleetMap" viewBox="0 82 780 265.2" preserveAspectRatio="none" fill="none" stroke-linejoin="round">${tracks}</svg>${locations}${cars}<small>模拟轨迹　${trips.length} 辆在途</small></div>`
  }
  const expand = () =>
    modal('辖区收运示意图', paint() + link('查看在途任务', 'dispatch/in-transit', 'primary'))
  return `<section class="panel boardMap"><div class="bar"><h2>收运监管地图</h2><div class="legend flex"><span><i></i>产废企业</span><span><i></i>处置单位</span><span>${icon('Truck', 16)}收运车辆</span>${link('在途监控' + icon('ArrowUpRight', 14), 'dispatch/in-transit')}</div></div>
 ${paint()}${ib('Maximize', '查看大图', expand)}</section>`
}
