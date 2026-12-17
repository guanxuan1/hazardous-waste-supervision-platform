import {
  esc,
  icon,
  tag,
  btn,
  fmt,
  sum,
  kv,
  kpis,
  event,
  link,
  saveBlob,
  pct,
} from '../../components/operations/ui.js'

const workflow = {
  已批准: ['book', '预约收运', '企业经办人'],
  待派车: ['assign', '派车', '调度员'],
  已派车: ['handover', '现场交接', '驾驶员'],
  在途: ['receive', '到厂签收', '处置员'],
  已签收: ['dispose', '登记处置', '处置员'],
}
const stages = [...Object.keys(workflow), '已处置']
const noteField = {
  key: 'note',
  label: '办理说明',
  type: 'textarea',
  placeholder: '可记录现场情况、计量凭据或补充说明',
  maxlength: 200,
}
const tons = (n) => (n == null ? '—' : fmt(n) + ' 吨')
const links = (...items) => `<div class="lg-acts">${items.join('')}</div>`
const jump = (text, page, id = '', style = 'ghost compact') =>
  link(text, page + (id ? '/' + encodeURIComponent(id) : ''), style)
const allowed = (step, c) => c.can(step[2]) || (step[0] === 'book' && c.can('调度员'))
const actionFor = (r, c, style = 'primary compact') => {
  const step = workflow[r.status]
  if (!step) return ''
  if (!allowed(step, c)) return `<small class="muted">${step[2]}办理</small>`
  return btn(step[1], () => openLogisticsAction(step[0], r.id, c), style)
}
const stageRows = (rows, statuses, id) =>
  rows
    .filter((r) => statuses.includes(r.status))
    .sort(
      (a, b) =>
        Number(b.id === id) - Number(a.id === id) ||
        statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
        String(b.date).localeCompare(String(a.date)),
    )
const companyColumn = ['产废单位', (r) => `${esc(r.company)}<small class="lg-sub">${esc(r.site)}</small>`]
const wasteColumn = ['废物类别', (r) => `${esc(r.waste)}<small class="lg-sub">${esc(r.code)}</small>`]
const statusColumn = ['状态', (r) => tag(r.status)]
const batchColumn = (c) => [
  '批次编号',
  (r) => `<button class="lg-id" ${event(() => c.detail(r.id))}>${esc(r.id)}</button>`,
]
const tiny = (head, copy) => `<span class="lg-caption">${esc(head)}<b>${esc(copy ?? '—')}</b></span>`
const list = (
  c,
  title,
  rows,
  columns,
  actions = '',
  filters = [
    ['status', '全部状态'],
    ['zone', '全部园区'],
  ],
) =>
  c.table({
    title,
    rows,
    actions,
    filters,
    search: '搜索编号、企业、车牌或废物',
    columns: columns.map(([label, k]) => [label, typeof k === 'string' ? (r) => esc(r[k] || '—') : k]),
  })
const info = (msg) => `<div class="lg-info">${icon('Info', 17)}<span>${esc(msg)}</span></div>`
const signature = (r) => [r.code, r.slot, r.destination].join('|')
const isRecovery = (r) => /利用|回收|再生/.test(r.method || '')

// Always derive available payload from the current manifest and uncompleted journeys.
function vehiclePlans(r, c) {
  return c.data.vehicles
    .map((v) => {
      const busy = c.data.batches.filter(
        (b) => b.plate === v.plate && ['在途', '已派车'].includes(b.status) && b.id !== r.id,
      )
      const remain = +(
        +v.capacity - busy.reduce((sum, b) => sum + Number(b.handover ?? b.amount), 0)
      ).toFixed(3)
      const problems = []
      if (v.status !== '在线') problems.push('定位离线')
      const driver = c.data.people.find((p) => p.role === '驾驶员' && p.name === v.driver)
      const travelDay = (r.slot || c.today).slice(0, 10)
      if (!v.driver) problems.push('未绑定司机')
      else if (driver?.status === '停用' || (driver?.expiry && driver.expiry < travelDay))
        problems.push('驾驶员资质失效')
      if (!v.expiry || v.expiry < travelDay || v.expiry < c.today) problems.push('资质过期')
      if (
        !String(v.codes)
          .split(/[,，、;；\s]+/)
          .includes(r.code)
      )
        problems.push('无该品类资质')
      if (busy.some((b) => b.status === '在途')) problems.push('车辆在途')
      else if (busy.some((b) => b.code !== r.code)) problems.push('品类不同，禁止混装')
      else if (busy.some((b) => signature(b) !== signature(r))) problems.push('预约时窗或去向不同')
      if (remain < +r.amount) problems.push('余量不足')
      return { v, busy, remain, problems }
    })
    .sort(
      (a, b) => a.problems.length - b.problems.length || b.busy.length - a.busy.length || a.remain - b.remain,
    )
}
function offerAssignment(r, c) {
  const options = vehiclePlans(r, c)
  const first = options.find((o) => !o.problems.length)
  const order = routePlan(r, c, first?.busy)
  const choose = (o) => {
    const trip = routePlan(r, c, o.busy)
    const adoption = o === first ? '采纳推荐' : '调整车辆'
    const action = `${adoption} · ${o.v.plate} · ${o.v.driver}${o.busy.length ? ' · 与 ' + o.busy.map((b) => b.id).join('、') + ' 拼车' : ''}`
    c.form(
      '确认派车 · ' + r.id,
      [
        {
          key: 'note',
          label: action,
          type: 'textarea',
          required: true,
          hint: `${r.slot}　装载后 ${tons(+r.amount + +o.v.capacity - o.remain)} / ${tons(o.v.capacity)}`,
          value: o === first ? '同类同向优先归并，按可用载重匹配' : '',
          placeholder: '填写调整推荐方案的原因',
          maxlength: 150,
        },
      ],
      (v) =>
        c.act('assign', 'batches', r.id, {
          plate: o.v.plate,
          driver: o.v.driver,
          note: `${action}；${trip.summary}；${v.note}`,
        }),
      '确认派车',
    )
  }
  c.modal(
    '车辆与配载 · ' + r.id,
    kv([
      ['企业', r.company],
      ['收运量', tons(r.amount) + ' · ' + r.code],
      ['预约', r.slot],
      ['终点', r.destination],
    ]) +
      info(
        first
          ? `推荐 ${first.v.plate}。${first.busy.length ? '同废物代码、时窗和去向，可合并运输。' : '满足资质及载重要求，优先匹配空余载重最少的车辆。'}${order.summary}`
          : '暂无可用运力。请查看下列冲突，调整运力后重试。',
      ) +
      `<div class="lg-fleet">${
        options
          .map(
            (o) => `<div>
      <div><b>${esc(o.v.plate)}　${esc(o.v.driver || '未分配')}</b>
      <small>可用 ${fmt(o.remain)} / ${tons(o.v.capacity)}　${esc(o.v.codes)}</small>
      ${o.problems.length ? '<small class="lg-issue">' + esc(o.problems.join(' · ')) + '</small>' : o.busy.length ? '<small>可与 ' + esc(o.busy.map((b) => b.id).join('、')) + ' 拼车</small>' : ''}</div>
      ${o.problems.length ? tag('不可派') : btn(o === first ? '选用推荐' : '选择', () => choose(o), o === first ? 'primary' : '')}</div>`,
          )
          .join('') || '暂无车辆档案'
      }</div>`,
  )
}
export function openLogisticsAction(action, id, c) {
  const r = c.data.batches.find((x) => x.id === id)
  if (!r || workflow[r.status]?.[0] !== action) return c.toast('批次状态已变更，请刷新查看')
  const [, label, role] = workflow[r.status]
  if (!allowed(workflow[r.status], c)) return c.toast('请由' + role + '办理')
  if (action === 'assign') return offerAssignment(r, c)
  const fields = []
  if (action === 'book') {
    const sites = c.data.companies.filter((x) => x.type === '处置单位').map((x) => x.name)
    if (!sites.length) return c.toast('请先维护处置单位档案')
    const day = r.date > c.today ? r.date : c.today
    fields.push(
      { key: 'day', label: '预约日期', type: 'date', min: day, value: day, required: true },
      {
        key: 'period',
        label: '到场时段',
        type: 'select',
        options: ['08:00–10:00', '10:00–12:00', '12:00–14:00', '14:00–16:00', '16:00–18:00'],
        value: '14:00–16:00',
        required: true,
      },
      {
        key: 'destination',
        label: '接收处置单位',
        type: 'select',
        options: sites,
        value: sites.includes(r.destination) ? r.destination : '',
        required: true,
        full: true,
        hint: `${r.company} · ${r.waste} · ${tons(r.amount)}`,
      },
    )
  } else if (action === 'dispose') {
    fields.push(
      {
        key: 'disposed',
        label: '本次处置净重（吨）',
        type: 'number',
        value: r.received,
        min: r.received,
        max: r.received,
        step: 'any',
        required: true,
        hint: '按本批签收净重全量处置',
      },
      {
        key: 'method',
        label: '实际处置方式',
        type: 'select',
        options: ['资源化利用', '物化处理', '焚烧处置', '安全填埋'],
        required: true,
      },
      {
        key: 'receipt',
        label: '处置回执编号',
        placeholder: '按原始凭证录入唯一编号',
        required: true,
        full: true,
        maxlength: 60,
        hint: `${r.destination} · ${r.waste} · ${r.manifest || '暂未关联联单'}`,
      },
    )
  } else {
    const handing = action === 'handover'
    const last = handing ? r.amount : r.handover
    fields.push({
      key: handing ? 'handover' : 'received',
      label: (handing ? '交接' : '入厂签收') + '净重（吨）',
      type: 'number',
      min: 0.001,
      step: 0.001,
      required: true,
      full: true,
      placeholder: '请输入实际计量值',
      hint: `${r.plate} · ${handing ? r.company : r.destination} · ${handing ? '申报' : '交接'}量 ${tons(last)}。独立记录本次读数。`,
    })
  }
  fields.push(noteField)
  c.form(
    label + ' · ' + r.id,
    fields,
    (v) => {
      if (action === 'book') {
        v.slot = v.day + ' ' + v.period
        delete v.day
        delete v.period
      }
      return c.act(action, 'batches', r.id, v)
    },
    '确认' + label,
  )
}
function transportTable(page, c) {
  const [title, states] = {
    booking: ['收运预约', ['已批准', '待派车', '已派车']],
    tasks: ['收运任务', stages.slice(1)],
    handover: ['现场计量与交接', ['已派车', '在途', '已签收', '已处置']],
  }[page]
  const { batches } = c.data
  const rows = stageRows(batches, states, c.pageId)
  const phase =
    page === 'booking' ? stages.slice(0, 4) : page === 'handover' ? stages.slice(2) : stages.slice(1, 5)
  const flow = `<div class="lg-ribbon">${phase
    .map((s, i) => {
      const matches = batches.filter((r) => r.status === s)
      const target = {
        已批准: 'booking',
        待派车: 'dispatch',
        已派车: 'handover',
        在途: 'tracking',
        已签收: 'disposal',
        已处置: 'receipts',
      }[s]
      return `<a href="#${target}"><span class="lg-phase">${icon(['CalendarDays', 'Route', 'Truck', 'Navigation', 'PackageCheck', 'BadgeCheck'][stages.indexOf(s)], 21)}</span><span>${s === '已批准' ? '待预约' : s}<b>${matches.length} <small>批</small></b></span>${icon('ArrowUpRight', 17)}</a>`
    })
    .join('')}</div>`
  const columns = [batchColumn(c), companyColumn, wasteColumn, ['申报量', (r) => tons(r.amount)]]
  if (page !== 'handover') columns.push(['预约时段', 'slot'])
  else columns.push(['交接量', (r) => tons(r.handover)], ['司机', 'driver'])
  columns.push(['车辆', 'plate'], ['接收单位', 'destination'], statusColumn, [
    '操作',
    (r) =>
      links(
        actionFor(r, c),
        btn('详情', () => c.detail(r.id), 'ghost compact'),
      ),
  ])
  return (
    flow +
    list(
      c,
      title,
      rows,
      columns,
      page === 'tasks'
        ? jump('智能派车', 'dispatch', '', 'primary')
        : page === 'booking'
          ? jump('去申报', 'approval', '', 'primary')
          : jump('在途监控', 'tracking'),
    )
  )
}

// Local demonstration network. Edges share the road intersections on streets.svg.
// Each leg stores separate distance and travel time weights for the two route modes.
const points = [
  [60, 237],
  [136, 252],
  [263, 267],
  [304, 263],
  [417, 216],
  [465, 223],
  [509, 238],
  [645, 205],
  [688, 166],
  [167, 317],
  [110, 323],
  [266, 141],
  [188, 192],
  [337, 125],
  [370, 146],
  [495, 115],
  [602, 111],
  [675, 315],
  [461, 332],
  [305, 302],
  [426, 291],
  [632, 280],
  [181, 139],
]
const roads = [
  [[0, 1, 2, 3, 4, 5, 6, 7, 8], 41],
  [[10, 9, 1, 12, 13], 25],
  [[22, 12, 11, 14, 15, 16, 7, 17], 31],
  [[19, 3, 14], 19],
  [[15, 6, 18, 17], 20],
  [[11, 2, 19, 20, 21, 7], 16],
  [[22, 11], 21],
]
const graph = points.map(() => [])
for (const [path, speed] of roads)
  path.slice(1).forEach((end, i) => {
    const start = path[i],
      u = points[start],
      v = points[end]
    const km = Math.hypot(u[0] - v[0], u[1] - v[1]) * 0.034
    const mins = (km * 60) / speed
    graph[start].push({ next: end, km, mins })
    graph[end].push({ next: start, km, mins })
  })
function shortest(start, end, metric) {
  const costs = points.map(() => Infinity),
    seen = new Set(),
    prev = []
  costs[start] = 0
  while (!seen.has(end)) {
    const here = points.reduce(
      (best, _, i) => (!seen.has(i) && (best < 0 || costs[i] < costs[best]) ? i : best),
      -1,
    )
    if (here < 0 || !isFinite(costs[here])) throw Error('路线不可达')
    seen.add(here)
    for (const edge of graph[here]) {
      const candidate = costs[here] + edge[metric]
      if (candidate < costs[edge.next]) {
        prev[edge.next] = { ...edge, from: here }
        costs[edge.next] = candidate
      }
    }
  }
  const via = [end]
  let km = 0,
    mins = 0
  while (via[0] !== start) {
    const leg = prev[via[0]]
    km += leg.km
    mins += leg.mins
    via.unshift(leg.from)
  }
  return { km, mins, via }
}
const hash = (s) => Array.from(s || '').reduce((i, l) => (i * 31 + l.codePointAt(0)) % 99991, 0)
export function sitePoint(b) {
  const pool =
    b.zone === '东部园区' ? [4, 5, 6, 20] : b.zone === '北部园区' ? [11, 14, 13, 12] : [9, 1, 22, 2]
  return pool[hash(b.company + b.site) % pool.length]
}
let mode = 'km'
const modes = { km: '里程最短', mins: '用时最短' }
export { points }
export function routePlan(r, c, partners, metric = mode) {
  const dest = c.data.companies.find((o) => o.name === r.destination)
  const final = dest?.zone === '西部园区' ? 0 : dest?.zone === '北部园区' ? 15 : 17
  const sameCar =
    partners ??
    c.data.batches.filter(
      (b) =>
        b.id !== r.id &&
        r.plate &&
        b.plate === r.plate &&
        signature(r) === signature(b) &&
        ['已派车', '在途'].includes(r.status) &&
        ['已派车', '在途'].includes(b.status),
    )
  // Plan backwards from the destination; choose the nearest unvisited stop.
  const left = [r, ...sameCar],
    nodes = [final],
    order = [r.destination],
    stops = []
  let km = 0,
    mins = 0
  while (left.length) {
    const best = left
      .map((b, i) => ({ ...shortest(sitePoint(b), nodes[0], metric), i }))
      .sort((a, b) => a[metric] - b[metric])[0]
    const [stop] = left.splice(best.i, 1)
    order.unshift(stop.company)
    stops.unshift(stop)
    nodes.unshift(...best.via.slice(0, -1))
    km += best.km
    mins += best.mins
  }
  const summary = `${modes[metric]} · ${km.toFixed(1)} 公里 · ${Math.ceil(mins)} 分钟 · ${order.join(' → ')}`
  return { km, mins: Math.ceil(mins), nodes, order, stops, summary }
}
export function tripPercent(r) {
  return r.status === '在途' ? 25 + (hash(r.id) % 50) : ['已签收', '已处置'].includes(r.status) ? 100 : 0
}
function setupMap() {
  const root = document.querySelector('.lg-map')
  if (!root) return
  const canvas = root.querySelector('.lg-canvas'),
    plane = canvas.querySelector('.lg-plane')
  const line = plane.querySelector('.lg-road'),
    truck = plane.querySelector('.lg-truck')
  const slider = root.querySelector('input[type=range]'),
    button = root.querySelector('[data-play]')
  let frame = 0,
    position = +slider.value
  const show = (n) => {
    position = Math.min(100, n)
    const p = line.getPointAtLength((line.getTotalLength() * position) / 100)
    truck.style.left = (p.x / 780) * 100 + '%'
    truck.style.top = ((p.y - 82) / 265.2) * 100 + '%'
    slider.value = position
    root.querySelector('output').textContent = Math.round(position) + '%'
  }
  const stop = () => {
    cancelAnimationFrame(frame)
    frame = 0
    button.innerHTML = icon('Play', 15) + '轨迹回放'
  }
  slider.oninput = () => {
    stop()
    show(+slider.value)
  }
  button.onclick = () => {
    if (frame) return stop()
    if (position >= 100) show(0)
    const t0 = performance.now() - position * 110
    const tick = (t) => {
      if (!root.isConnected) return
      show((t - t0) / 110)
      if (position >= 100) stop()
      else frame = requestAnimationFrame(tick)
    }
    button.innerHTML = icon('Pause', 15) + '暂停回放'
    frame = requestAnimationFrame(tick)
  }
  show(position)
  canvas.scrollLeft = truck.offsetLeft - canvas.clientWidth / 2
  let zoom = 1
  for (const control of root.querySelectorAll('[data-zoom]')) {
    control.onclick = () => {
      const factor = +control.dataset.zoom
      zoom = factor ? Math.max(1, Math.min(2.5, zoom + factor)) : 1
      plane.style.width = zoom * 100 + '%'
      plane.style.height = zoom * 100 + '%'
      canvas.scrollLeft = truck.offsetLeft - canvas.clientWidth / 2
      canvas.scrollTop = truck.offsetTop - canvas.clientHeight / 2
    }
  }
}
function mapPanel(r, trip, c) {
  queueMicrotask(setupMap)
  const way = trip.nodes.map((index) => points[index])
  const control = (ic, txt, factor) =>
    `<button type="button" data-zoom="${factor}" aria-label="${txt}" title="${txt}">${icon(ic, 17)}</button>`
  const p = tripPercent(r)
  return `<section class="panel lg-map"><div class="bar"><h2>${r.status === '在途' ? '在途轨迹' : '路线预演'}</h2>
    <div class="lg-toggle">${Object.entries(modes)
      .map(
        ([m, t]) =>
          `<button aria-pressed="${m === mode}" type="button" ${event(() => {
            mode = m
            c.refresh()
          })}>${t}</button>`,
      )
      .join('')}</div></div>
    <div class="lg-mapframe"><div class="lg-canvas"><div class="lg-plane">
      <svg viewBox="0 82 780 265.2" preserveAspectRatio="none" width="100%" height="100%">
      <polyline points="${way.join(' ')}" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/>
      <polyline class="lg-road" points="${way.join(' ')}" fill="none" stroke="#126c48" stroke-width="5.5" stroke-linejoin="round"/>
      <polyline points="${way.join(' ')}" fill="none" stroke="#c8fa78" stroke-width="2" stroke-dasharray="6 28"/>
      <circle cx="${way[0][0]}" cy="${way[0][1]}" r="8" fill="#143c29" stroke="#fff" stroke-width="2.7"/>
      <rect x="${way.at(-1)[0] - 7}" y="${way.at(-1)[1] - 7}" width="14" height="14" rx="3" fill="#d87432" stroke="#fff" stroke-width="2.4"/>
      </svg>
      ${trip.stops
        .map((stop, i) => {
          const [x, y] = points[sitePoint(stop)]
          return `<button type="button" class="lg-waypoint" style="left:${x / 7.8}%;top:${(y - 82) / 2.652}%" aria-label="站点 ${i + 1} ${esc(stop.company)}" title="${esc(stop.company)}" ${event(() => c.detail(stop.id))}>${i + 1}</button>`
        })
        .join('')}
      <div class="lg-truck" title="${esc(r.plate || '待派车')}">${icon('Truck', 21)}</div>
    </div></div><div class="lg-zoom">${control('Plus', '放大地图', 0.5)}${control('Minus', '缩小地图', -0.5)}${control('Crosshair', '复位', 0)}</div>
    <small>模拟点位与轨迹</small></div>
    <div class="lg-play"><button class="btn compact" type="button" data-play>${icon('Play', 15)}轨迹回放</button>
    <input type="range" aria-label="回放进度" min="0" max="100" step="0.1" value="${p}"><output>${p}%</output></div>
    <div class="lg-stops">${trip.order.map((s, i) => `${i ? icon('ArrowRight', 17) : ''}${trip.stops[i] ? `<button type="button" ${event(() => c.detail(trip.stops[i].id))}>${i + 1}　${esc(s)}</button>` : `<b>${esc(s)}</b>`}`).join('')}</div>
    <div class="lg-meta">${tiny('预计里程', trip.km.toFixed(1) + ' 公里')}${tiny('预计行驶时间', trip.mins + ' 分钟')}${tiny('本批收运量', tons(r.handover ?? r.amount))}${tiny('预约时段', r.slot?.slice(11))}</div>
  </section>`
}
function routeBoard(page, c) {
  const tracking = page === 'tracking'
  const rows = stageRows(
    c.data.batches,
    tracking ? ['在途', '已签收', '已处置'] : ['待派车', '已派车', '在途'],
    c.pageId,
  )
  const r = rows[0]
  if (!r) return `<div class="panel stack"><h2>暂无可预演的任务</h2>${jump('查看收运预约', 'booking')}</div>`
  const plans = r.status === '待派车' ? vehiclePlans(r, c) : []
  const available = plans.find((v) => !v.problems.length)
  const vehicle = available?.v || c.data.vehicles.find((v) => v.plate === r.plate)
  const trip = routePlan(r, c, available?.busy)
  const other = routePlan(r, c, available?.busy, mode === 'km' ? 'mins' : 'km')
  const vehicleNote = vehicle ? `${vehicle.plate}　${vehicle.driver}` : '无可用运力'
  const routeText =
    trip.nodes.join() === other.nodes.join()
      ? '两种策略的建议路线一致。'
      : `另一方案约 ${other.km.toFixed(1)} 公里，用时 ${other.mins} 分钟。`
  const next = tracking ? jump('批次详情', 'trace', r.id) : jump('任务列表', 'tasks')
  const used = vehicle
    ? c.data.batches.filter(
        (b) => b.plate === vehicle.plate && ['在途', '已派车'].includes(b.status) && b.id !== r.id,
      )
    : []
  const payload = +(r.handover ?? r.amount) + used.reduce((n, x) => n + (x.handover ?? x.amount), 0)
  const focus = `<div class="panel lg-focus">
    <div class="bar"><h2>${esc(r.id)}</h2>${tag(r.status)}</div>
    <div class="lg-vehicle">${icon('Truck', 29)}<div>${r.status === '待派车' ? '推荐车辆' : '执行车辆'}<b>${esc(vehicleNote)}</b></div></div>
    <div class="lg-fields">${tiny('废物名称', r.waste)}${tiny('废物代码', r.code)}${tiny('所属园区', r.zone)}${tiny('预约日期', r.slot?.slice(0, 10))}</div>
    ${vehicle && !['已签收', '已处置'].includes(r.status) ? `<div><div class="bar"><span>${r.status === '待派车' ? '预计配载' : '车辆配载'}</span><b>${fmt(payload)} / ${tons(vehicle.capacity)}</b></div><div class="lg-meter"><i style="width:${Math.min(100, (payload / (vehicle.capacity || 1)) * 100)}%"></i></div></div>` : ''}
    ${info(
      page === 'routes'
        ? routeText + '按园区示意路网计分，不含现场装卸时间。'
        : tracking
          ? '拖动时间轴可预演行程。现场位置及围栏判断需接入定位设备。'
          : available?.busy.length
            ? `与 ${available.busy.map((x) => x.id).join('、')} 同去向、同品类、同时段，建议拼车。`
            : plans.length
              ? `${plans.filter((v) => !v.problems.length).length} 辆符合条件。派车前可核对载重、品类、时窗及冲突。`
              : '可查看批次进度和派车记录。',
    )}
    <div class="bar">${next}${actionFor(r, c, 'primary')}</div>
  </div>`
  const columns = [
    batchColumn(c),
    companyColumn,
    ['车辆', 'plate'],
    ['预约时段', 'slot'],
    ['接收单位', 'destination'],
    statusColumn,
    [
      '操作',
      (row) =>
        links(
          row.id === r.id ? tag('地图已选') : jump(tracking ? '回放' : '预演', page, row.id),
          actionFor(row, c),
        ),
    ],
  ]
  return (
    `<div class="lg-split">${mapPanel(r, trip, c)}${focus}</div>` +
    list(
      c,
      tracking ? '在途与历史车次' : '收运任务',
      rows,
      columns,
      jump(
        tracking ? '末端接收' : page === 'routes' ? '智能派车' : '路径优化',
        tracking ? 'receive' : page === 'routes' ? 'dispatch' : 'routes',
        r.id,
      ),
    )
  )
}

function demandForecast(c) {
  const { batches, sites, vehicles } = c.data
  const eligible = batches.filter(
    (b) => b.received > 0 && b.date <= c.today && Date.parse(c.today) - Date.parse(b.date) < 28 * 864e5,
  )
  const current = batches.filter((b) => ['已批准', '待派车'].includes(b.status))
  const rows = sites
    .map((s) => {
      const here = (b) => b.company === s.company && b.site === s.name && b.code === s.code
      const own = eligible.filter(here)
      const peerSites = sites
        .filter((t) => t.code === s.code && t !== s)
        .map((t) => ({
          t,
          rows: eligible.filter((b) => b.company === t.company && b.site === t.name && b.code === s.code),
          gap: Math.abs(+s.capacity - t.capacity),
        }))
        .filter((p) => p.rows.length >= 2)
        .sort((a, b) => a.gap - b.gap || b.rows.length - a.rows.length)
      const peer = own.length < 2 ? peerSites[0] : null
      const history = peer?.rows || own
      const pending = current.filter(here)
      const week = history.length >= 2 ? sum(history, 'received') / 4 : null
      const capacity = Math.max(
        0,
        ...vehicles
          .filter(
            (v) =>
              v.status === '在线' && v.expiry >= c.today && v.codes?.split(/[,，、;；\s]+/).includes(s.code),
          )
          .map((v) => v.capacity),
      )
      const demand = Math.max(week || 0, sum(pending, 'amount'))
      return {
        company: s.company,
        site: s.name,
        code: s.code,
        zone: s.zone,
        qty: sum(pending, 'amount'),
        history,
        peer,
        week,
        pending,
        basis: week == null ? '样本不足' : peer ? '相似点位' : '本站历史',
        frequency: capacity && demand ? Math.ceil(demand / capacity) : null,
      }
    })
    .sort((a, b) => b.qty - a.qty || (b.week || 0) - (a.week || 0))
  const columns = [
    companyColumn,
    ['废物代码', 'code'],
    ['待安排', (r) => tons(r.qty)],
    ['下周预测', (r) => tons(r.week)],
    ['建议频次', (r) => (r.frequency ? r.frequency + ' 车次 / 周' : '待核对')],
    ['计算依据', (r) => tag(r.basis)],
    [
      '操作',
      (r) =>
        links(
          btn(
            '测算明细',
            () =>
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
                  ['建议频次', r.frequency ? r.frequency + ' 车次 / 周' : '待核对'],
                ]) +
                  info(
                    '按最近 28 天内申报且已签收的批次净重合计除以 4，得到周均需求。样本少于 2 批时优先参考同废物代码、暂存容量接近的点位。按周均量与待安排量较大值除以可用车型最大载重，向上取整。',
                  ) +
                  `<div class="lg-samples">${r.history.map((b) => `<div class="bar">${jump(esc(b.id), 'trace', b.id)}${esc(b.date)}<b>${tons(b.received)}</b></div>`).join('')}</div>`,
              ),
            'ghost compact',
          ),
          r.pending.length
            ? jump('去安排', r.pending[0].status === '已批准' ? 'booking' : 'dispatch', r.pending[0].id)
            : '',
        ),
    ],
  ]
  return (
    kpis([
      ['产废点', rows.length, '个', 'MapPin'],
      ['待安排量', fmt(sum(rows, 'qty')), '吨', 'Package'],
      ['下周预测合计', fmt(sum(rows, 'week')), '吨', 'ChartSpline'],
      ['待补充样本', rows.filter((s) => s.week == null).length, '个', 'ClipboardList'],
    ]) +
    info('基于近 28 天签收量估算下周需求。样本不足的点位不计入预测合计。生成收运任务前，企业仍需确认预约。') +
    list(c, '分点位需求预测', rows, columns, jump('收运预约', 'booking'), [
      ['zone', '全部园区'],
      ['basis', '全部依据'],
    ])
  )
}
function receipt(r, c) {
  const t = r.events?.findLast((e) => /处置/.test(e.action))
  const items = [
    ['产废企业', r.company],
    ['产废点', r.site],
    ['批次编号', r.id],
    ['联单编号', r.manifest || '暂未关联'],
    ['车辆', r.plate],
    ['接收处置单位', r.destination],
    ['签收净重', tons(r.received)],
    ['处置净重', tons(r.disposed)],
    ['处置方式', r.method],
    ['处置时间', t?.time],
  ]
  const printout = [
    '危废监管平台　处置回执登记摘要',
    '回执编号　' + r.receipt,
    ...items.map((pair) => pair.join('　')),
    '演示数据，仅供核对，原始凭证须向签发方核验。',
  ].join('\r\n')
  c.modal(
    '处置凭证登记',
    `<div class="lg-ticket">${icon('FileCheck2', 32)}<div>回执编号<b>${esc(r.receipt)}</b></div></div>` +
      kv(items) +
      info('此页为回执登记摘要，原始凭证须向签发方核验。') +
      `<div class="bar">${jump('反查源头', 'trace', r.id)}${btn('原始凭证（' + (r.files?.length || 0) + '）', () => c.detail(r.id), 'ghost compact')}${btn(icon('Download', 16) + '下载摘要', () => saveBlob('处置登记-' + r.id + '.txt', '\ufeff' + printout), 'primary')}</div>`,
  )
}
function treatment(page, c) {
  const all = c.data.batches
  const seen = stageRows(all, ['已签收', '已处置'], c.pageId)
  const done = seen.filter((b) => b.status === '已处置')
  const stock = seen.filter((b) => b.status === '已签收')
  const reuse = done.filter(isRecovery)
  const arrived = stageRows(all, ['在途', '已签收', '已处置'], c.pageId)
  const receipts = done.filter((b) => b.receipt)
  const inventory = (r) => Math.max(0, r.received - (r.disposed || 0))
  const delta = (r) =>
    r.received == null
      ? '待签收'
      : r.handover == null
        ? '待补证'
        : r.received === r.handover
          ? tag('一致')
          : tag('偏差 ' + pct(r))
  const defaultStats = [
    ['在途待接收', arrived.length - seen.length, '批', 'Truck'],
    ['累计签收量', fmt(sum(seen, 'received')), '吨', 'PackageCheck'],
    ['在库净重', fmt(sum(stock, 'received')), '吨', 'Warehouse'],
    ['累计处置量', fmt(sum(done, 'disposed')), '吨', 'Recycle'],
  ]
  const stats =
    page === 'reuse'
      ? [
          ['资源化利用批次', reuse.length, '批', 'Layers'],
          ['利用量', fmt(sum(reuse, 'disposed')), '吨', 'Recycle'],
          [
            '占累计处置量',
            sum(done, 'disposed') ? ((sum(reuse, 'disposed') * 100) / sum(done, 'disposed')).toFixed(1) : '—',
            '%',
            'ChartPie',
          ],
          ['利用单位', new Set(reuse.map((r) => r.destination)).size, '家', 'Building2'],
        ]
      : defaultStats
  const dest = ['接收单位', 'destination'],
    manifest = ['联单编号', 'manifest'],
    received = ['签收量', (r) => tons(r.received)]
  const disposed = ['处置量', (r) => tons(r.disposed)],
    method = ['处置方式', 'method'],
    proof = ['回执编号', 'receipt']
  const common = [batchColumn(c), companyColumn]
  const views = {
    receive: [
      '签收登记',
      arrived,
      [
        ...common,
        ['车牌', 'plate'],
        dest,
        ['交接量', (r) => tons(r.handover)],
        received,
        ['量差核对', delta],
        statusColumn,
      ],
      'stock',
      '查看库存',
    ],
    stock: [
      '批次出入库台账',
      seen,
      [
        ...common,
        wasteColumn,
        dest,
        ['入库量', (r) => tons(r.received)],
        ['出库量', (r) => tons(r.disposed)],
        ['结存量', (r) => tons(inventory(r))],
        ['库存状态', (r) => tag(inventory(r) > 0 ? '在库' : '已出库')],
      ],
      'disposal',
      '处置记录',
    ],
    disposal: [
      '处置与待处理批次',
      seen,
      [...common, dest, received, disposed, method, proof, statusColumn],
      'receipts',
      '查看回执',
    ],
    reuse: [
      '资源化利用台账',
      reuse,
      [...common, wasteColumn, received, disposed, ['利用单位', 'destination'], proof],
      'disposal',
      '登记处置',
    ],
    receipts: [
      '已登记处置凭证',
      receipts,
      [proof, manifest, ...common, dest, method, disposed],
      'destinations',
      '查询去向',
    ],
    destinations: [
      '批次去向明细',
      arrived,
      [...common, manifest, dest, received, method, proof, statusColumn],
      'receipts',
      '查看回执',
    ],
  }
  const [title, rows, cols, target, button] = views[page]
  cols.push([
    '操作',
    (r) =>
      links(
        r.receipt ? btn('查看凭证', () => receipt(r, c), 'ghost compact') : actionFor(r, c),
        jump('溯源', 'trace', r.id),
      ),
  ])
  let header = kpis(stats)
  if (['stock', 'destinations', 'reuse'].includes(page)) {
    const group = Object.values(
      rows.reduce((map, r) => {
        const k = r.destination
        if (!map[k]) map[k] = { name: k, total: 0, batches: [] }
        map[k].total += page === 'stock' ? inventory(r) : page === 'reuse' ? r.disposed : r.received || 0
        map[k].batches.push(r)
        return map
      }, Object.create(null)),
    ).sort((a, b) => b.total - a.total)
    const name = page === 'stock' ? '在库' : page === 'reuse' ? '利用' : '已签收'
    if (group.length)
      header += `<div class="lg-facilities">${group
        .map(
          (g) => `<button type="button" ${event(() =>
            c.modal(
              g.name,
              info(`${name} ${tons(g.total)}。点击批次编号查看来源及经办记录。`) +
                `<div class="lg-samples">${g.batches.map((r) => `<div class="bar">${jump(esc(r.id), 'trace', r.id)}${tag(r.status)}<b>${tons(page === 'stock' ? inventory(r) : r.received)}</b></div>`).join('')}</div>`,
            ),
          )}>
      <span class="bar"><b>${esc(g.name)}</b>${icon('ArrowUpRight', 18)}</span>
      <span class="lg-meter"><i style="width:${(g.total / (sum(group, 'total') || 1)) * 100}%"></i></span>
      <span>${name} ${tons(g.total)}　占比 ${sum(group, 'total') ? ((g.total / sum(group, 'total')) * 100).toFixed(1) + '%' : '—'}</span></button>`,
        )
        .join('')}</div>`
  }
  if (page === 'receive')
    header += info('签收后按本批次实收净重入库。签收与现场交接分别留存，存在计量差异时请核对原始记录。')
  if (page === 'disposal')
    header += info('登记处置会按当前签收量全量出库，同时关联回执。监管工单由复核员另行核验。')
  return (
    header +
    list(c, title, rows, cols, jump(button, target), [
      ['destination', '全部接收单位'],
      ['code', '全部废物代码'],
      ...(page === 'receipts' || page === 'reuse' ? [] : [['status', '全部状态']]),
    ])
  )
}
export function renderLogistics(page, c) {
  let html
  if (page === 'forecast') html = demandForecast(c)
  else if (['booking', 'tasks', 'handover'].includes(page)) html = transportTable(page, c)
  else if (['dispatch', 'tracking', 'routes'].includes(page)) html = routeBoard(page, c)
  else html = treatment(page, c)
  return `<div class="stack lg-work">${html}</div>`
}
