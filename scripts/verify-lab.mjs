// Run after building the backend. Start a private server and exercise only a new temporary database.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { once } from 'node:events'

const city = process.argv.includes('--dongguan')
const dir = await mkdtemp(join(tmpdir(), 'waste-lab-'))
const server = spawn(
  'java',
  [
    '-jar',
    'backend/waste-bootstrap/target/waste-bootstrap.jar',
    '--server.port=0',
    '--waste.initial-dir=' + dir,
    '--waste.db=' + join(dir, 'demo.sqlite3'),
  ],
  { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: city ? 'dongguan' : '' } },
)
let logs = ''
server.stdout.on('data', (chunk) => {
  logs += chunk
})
server.stderr.on('data', (chunk) => {
  logs += chunk
})
try {
  for (let i = 0; i < 250 && !logs.includes('Started WasteApplication') && server.exitCode == null; i++)
    await wait(100)
  const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port, logs)
  const base = 'http://127.0.0.1:' + port + '/api/v1/'
  let calls = 0
  const file = (await readdir(dir)).find((n) => n.startsWith('platform-') && n.endsWith('.txt'))
  const users = new Map(
    (await readFile(join(dir, file), 'utf8'))
      .trim()
      .split('\n')
      .slice(4)
      .map((line) => line.split('\t')),
  )
  const sessions = new Map()
  const admin = '演示管理员'
  async function login(account) {
    const res = await fetch(base + 'account/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account, password: users.get(account) }),
    })
    assert.equal(res.status, 200, account + ' login')
    const { user } = (await res.json()).data
    sessions.set(user.role, res.headers.get('set-cookie').split(';')[0])
    return user
  }
  for (const id of ['demo00', 'demo01', 'demo02', 'demo03', 'demo04', 'demo05', 'demo06', 'demo07', 'demo08'])
    await login(id)
  async function request(path, body, expected = 200, role = admin) {
    const headers = role ? { Cookie: sessions.get(role) } : {}
    if (body) headers['Content-Type'] = 'application/json'
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: JSON.stringify(body),
    })
    const json = await res.json()
    assert.equal(res.status, expected, path + ' ' + (body?.action || '') + ' ' + json.message)
    assert.equal(json.code === '0', expected === 200)
    calls++
    return json.data
  }
  let state = await request('state')
  async function act(action, key, id, fields, role, expected = 200, version = state.version) {
    // The seed task belongs to a different enterprise, driver and center than the three demo tenants.
    const actor = ['企业经办人', '驾驶员', '处置员'].includes(role) && expected !== 403 ? admin : role
    const next = await request('action', { version, action, key, id, fields, role: actor }, expected, actor)
    if (expected === 200) {
      assert.equal(next.version, state.version + 1)
      state = next
    } else assert.equal((await request('state')).version, state.version)
  }
  if (city) {
    const data = state.data
    const locations = JSON.parse(
      await readFile('backend/waste-regulation/src/main/resources/demo/dongguan-routes.json', 'utf8'),
    )
    assert.equal(data.companies.length, 50)
    assert.equal(data.dossiers.length, 295)
    assert.equal(data.batches.length, 226)
    assert.equal(new Set(data.companies.map((c) => c.name)).size, 50)
    assert.equal(new Set(data.companies.map((c) => c.town)).size, 33)
    for (const c of data.companies) {
      const p = locations.places.find((p) => p.name === c.name)
      assert.ok(p && c.latitude === p.lat && c.longitude === p.lng)
      if (c.type === '产废企业') {
        assert.ok(data.sites.some((s) => s.company === c.name))
        assert.ok(data.batches.some((b) => b.company === c.name))
        assert.ok(data.dossiers.some((d) => d.company === c.name && d.kind === 'pickup'))
      }
    }
    for (const route of [...locations.km, ...locations.mins]) {
      assert.ok(route[0] > 0 && route[1] > 0 && route[2].every((id) => locations.points[id - 23]))
    }
    const orders = data.dossiers.filter((d) => d.kind === 'pickup' && d.collectDay?.startsWith('2026-11'))
    assert.equal(orders.length, 47)
    assert.equal(
      orders.reduce((n, d) => n + d.collected, 0),
      185,
    )
    assert.equal(
      orders.reduce((n, d) => n + Math.round(d.received * 1000), 0),
      184800,
    )
    const demo = JSON.parse(
      await readFile('backend/waste-regulation/src/main/resources/demo/dongguan.json', 'utf8'),
    )
    for (const org of [demo.companies[25], demo.companies[49]]) {
      const login = await fetch(base + 'account/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: org.name, password: org.phone }),
      })
      assert.equal(login.status, 200)
      const view = await fetch(base + 'state', {
        headers: { Cookie: login.headers.get('set-cookie').split(';')[0] },
      })
      const visible = (await view.json()).data.data
      assert.ok(
        visible.batches.length > 0 &&
          visible.batches.every((b) => [b.company, b.destination].includes(org.name)),
      )
      assert.ok(visible.dossiers.every((r) => [r.company, r.destination].includes(org.name)))
      calls += 2
    }
    const visitor = await request('state', undefined, 200, null)
    assert.equal(visitor.data.companies.length, 50)
    assert.equal(visitor.waterOutlook.version, visitor.version)
    assert.equal(visitor.waterOutlook.rows.length, 47)
    assert.ok(visitor.waterOutlook.rows.some((r) => r.days === 30 && r.generatedWeekT !== r.pickupWeekT))
    assert.ok(visitor.data.companies.every((c) => !/\d/.test(c.phone)))
    assert.equal(visitor.data.users.length, 0)
  }
  const forecast = () => request('models/forecast')
  const trace = (ref) => request('trace?ref=' + encodeURIComponent(ref))
  const optimize = (ids) => request('models/dispatch?ids=' + ids.join(','))
  const initial = await forecast()
  assert.equal(initial.rows.length, city ? 47 : 12)
  assert.equal(initial.model, 'pickup-rate-2.0')
  assert.ok(initial.rows.every((x) => x.inventory && x.levelTrend))
  assert.ok(initial.backtest.rolling.coveragePct >= 0 && initial.backtest.rolling.coveragePct <= 100)
  // Five Dongguan sites have no same-code peer with a known matching zone at the training cutoff.
  assert.equal(initial.backtest.count, city ? 42 : 10)
  assert.equal(initial.backtest.cases.length, initial.backtest.count)
  assert.equal(initial.backtest.rolling.eligible, initial.rows.length * 4)
  assert.equal(state.dispatchModel, 'lab-load-2.2')
  assert.ok(initial.backtest.maeT < initial.backtest.baselineMaeT)
  const site = state.data.sites.find((s) => s.id === 'CD-2612-001')
  const prediction = initial.rows.find((r) => r.siteId === site.id)
  assert.equal(prediction.days, 4)
  assert.equal(prediction.urgent, true)
  assert.equal((await trace('GD-2612-038')).checks.gapT, 0.2)
  assert.equal((await trace('HZ-2612-086')).closed, false)
  const ids = state.data.batches
    .filter((b) => b.status === '待派车')
    .map((b) => b.id)
    .sort()
  const proposal = await optimize(ids)
  assert.deepEqual(proposal.plans.map((p) => p.metric), ['km', 'mins', 'balanced'])
  assert.ok(proposal.plans[0].km <= proposal.plans[1].km)
  assert.ok(proposal.plans[1].mins <= proposal.plans[0].mins)
  assert.ok(Object.values(proposal.excluded).every((v) => Object.values(v).includes('定位离线')))
  for (const p of proposal.plans) {
    assert.deepEqual(p.groups.flatMap((g) => g.added).sort(), ids)
    assert.equal(p.groups.length, 3)
    assert.equal(p.newVehicles, 2)
    assert.equal(p.service + p.drivingMinutes, p.mins)
    for (const group of p.groups) {
      assert.deepEqual(group.serviceBreakdown.map((s) => s.id), group.order)
      assert.equal(group.service, group.serviceBreakdown.reduce((n, s) => n + s.minutes, 0))
      assert.ok(group.serviceBreakdown.every((s) => s.minutes >= 10))
    }
    assert.ok(!p.limited)
    for (const g of p.groups) {
      if (city) {
        const routes = JSON.parse(
          await readFile('backend/waste-regulation/src/main/resources/demo/dongguan-routes.json', 'utf8'),
        )
        const stops = g.order.map((id) => state.data.batches.find((b) => b.id === id))
        const names = [...stops.map((b) => b.company), stops.at(-1).destination]
        const indices = names.map((name) => routes.places.findIndex((p) => p.name === name))
        const expected = [indices[0] + 23]
        for (const [j, dst] of indices.slice(1).entries()) {
          const src = indices[j]
          if (src === dst) continue
          const hi = Math.max(src, dst)
          const via = routes[g.routeMetric ?? p.metric][(hi * (hi - 1)) / 2 + Math.min(src, dst)][2]
          expected.push(...(src < dst ? via : [...via].reverse()).slice(1))
        }
        assert.deepEqual(g.nodes, expected)
      }
      assert.ok(g.loadT <= g.capacityT)
      assert.equal(g.order.length, g.eta.length)
      const assigned = g.order.map((id) => state.data.batches.find((b) => b.id === id))
      assert.equal(new Set(assigned.map((b) => [b.code, b.destination, b.slot].join('|'))).size, 1)
      assert.equal(Math.round(assigned.reduce((n, b) => n + b.amount, 0) * 1000), g.loadT * 1000)
      assert.ok(state.data.vehicles.some((v) => v.plate === g.plate && v.status === '在线'))
    }
  }
  const dispatch = '调度员',
    company = '企业经办人',
    driver = '驾驶员',
    receiver = '处置员'
  await act('adoptPlan', 'batches', '', { ids, metric: 'km' }, company, 403)
  await act('adoptPlan', 'batches', '', { ids: [ids[0], ids[0]], metric: 'km' }, dispatch, 400)
  assert.deepEqual(state.forecast, initial)
  const unauth = {
    version: state.version,
    key: 'batches',
    id: '',
    action: 'adoptPlan',
    fields: { ids, metric: 'km' },
    role: dispatch,
  }
  await request('action', unauth, 401, null)
  await request('action', unauth, 403, company)
  await act(
    'save',
    'dossiers',
    '',
    {
      kind: 'weekly',
      source: site.id,
      decision: '采纳',
      week: 999,
      pending: 999,
      recommendation: '伪造',
      note: '试点核对',
    },
    dispatch,
  )
  const decision = state.data.dossiers[0]
  assert.equal(decision.week, prediction.week)
  assert.equal(decision.rhythm, prediction.recommendation)
  assert.equal(decision.pending, prediction.qty)
  await act('adoptPlan', 'batches', '', { ids, metric: 'mins' }, dispatch, 409, initial.version)
  const first = await trace('LD-2612-086')
  assert.equal(first.openCases, 1)
  const batch = (action, id, fields, role, status) => act(action, 'batches', id, fields, role, status)
  const create = async (manifest, amount, slot, extra = {}) => {
    await batch(
      'save',
      '',
      { company: site.company, site: site.name, code: site.code, manifest, amount },
      company,
    )
    const id = state.data.batches.find((b) => b.manifest === manifest).id
    await batch('approve', id, { note: '审核通过' }, '审批员')
    await batch(
      'book',
      id,
      { slot, destination: city ? '东莞东部处理中心（模拟）' : '东部资源再生中心', ...extra },
      company,
    )
    return id
  }
  const slot = '2026-12-18 10:00–12:00'
  const id = await create('LD-LAB', 2, slot)
  assert.equal((await trace(id)).checks.gapT, null)
  const bad = await create('LD-OVER', 999, slot)
  const tiny = await create('LD-TIME', 1, '2026-12-18 23:49–23:59')
  const amended = { destination: state.data.batches.find((b) => b.id === tiny).destination, note: '调整到场时段' }
  for (const period of ['10:00–10:05', '16:00–14:00']) {
    await batch('rebook', tiny, { ...amended, slot: '2026-12-18 ' + period }, dispatch, 400)
  }
  await batch('rebook', tiny, { ...amended, slot: '2026-12-18 23:48 - 23:58' }, dispatch)
  assert.equal(state.data.batches.find((b) => b.id === tiny).slot, '2026-12-18 23:48–23:58')
  const volume = await create('LD-VOL', 1, slot, { volume: 2 })
  for (const other of [bad, tiny, volume]) {
    const result = await optimize([id, other])
    assert.ok(result.plans.every((p) => !p.feasible))
    await batch('adoptPlan', '', { ids: [id, other], metric: 'km' }, dispatch, 409)
    assert.equal((await trace(id)).batch.status, '待派车')
  }
  const vehicles = await request('models/dispatch?manual=true&ids=' + id, undefined, 200, dispatch)
  assert.equal(vehicles.version, state.version)
  assert.deepEqual(vehicles.choices[vehicles.recommended].order, [id])
  await batch('adoptPlan', '', { ids: [id], metric: 'mins' }, dispatch)
  let chain = await trace('LD-LAB')
  assert.equal(chain.weeklyPlan.id, decision.id)
  assert.equal(chain.weeklyPlan.result.week, prediction.week)
  await request('trace?ref=LD-LAB', undefined, 404, null)
  await request('trace?ref=LD-LAB', undefined, 404, company)
  await request('models/dispatch?ids=' + id, undefined, 404, company)
  const limited = await request('models/forecast', undefined, 200, company)
  assert.ok(limited.rows.length && limited.rows.every((s) => s.company !== site.company))
  assert.deepEqual(await request('models/forecast', undefined, 200, null), initial)
  assert.equal(chain.batch.dispatchDecision.metric, 'mins')
  const task = chain.task
  assert.equal((await trace(task)).batch.id, id)
  await batch('handover', id, { handover: 2 }, driver, 409)
  await batch('driverNode', id, { node: '接单' }, driver)
  await batch('driverNode', id, { node: '到达' }, driver)
  await batch('handover', id, { handover: 2 }, driver)
  await batch('receive', id, { received: 2 }, receiver, 409)
  await batch('driverNode', id, { node: '离开' }, driver)
  assert.equal((await trace(id)).batch.handoverSource, '未登记')
  const at = (await trace(id)).batch.handoverAt
  const collect = (kind, source, recordId, extra, role = '运维员', status = 200) =>
    batch('collect', id, { kind, source, recordId, at, ...extra }, role, status)
  const quality = { online: true, calibratedUntil: '2029-01-01', stable: true, postureOk: true,
    pumpInterrupted: false, uncertaintyT: 0.01, uncertaintyBasis: '演示标定' }
  const r = { reagentId: 'SJ-2612-001', usageKg: 1000 }
  await collect('reagent', 'LIMS', 'R1', r, company)
  await collect('reagent', 'LIMS', 'R1', r, company, 409)
  await collect('reagent', 'LIMS', 'R2', r, company, 409)
  await act('save', 'reagents', r.reagentId, { usage: 999 }, company, 409)
  await collect('monitor', 'LEVEL', 'M1', { ...quality, levelPct: 88 })
  await collect('scale', 'SCALE', 'S1', { ...quality, task, value: 2000, unit: 'kg' })
  await collect('flow', 'FLOW', 'F0', { ...quality, task, value: 2, unit: 'm3' }, '运维员', 400)
  const flow = { ...quality, task, value: 2, unit: 'm3', densityKgM3: 1000, basis: '本批演示标定' }
  await collect('flow', 'FLOW', 'F1', { ...flow, online: false, value: 8 })
  await collect('gps', 'GPS', 'G0', { task: 'wrong', lat: 30, lon: 110 }, driver, 409)
  await collect('gps', 'GPS', 'G1', { ...quality, task, lat: 30, lon: 110, drift: false }, driver)
  assert.equal((await trace(id)).checks.meterCount, 1)
  await collect('flow', 'FLOW', 'F2', flow)
  assert.equal((await trace(id)).evidence.closed, false)
  await collect('level', 'LEVEL-METER', 'V1', flow)
  await collect('duration', 'TIMER', 'D1', { ...quality, task, minutes: 10 })
  await collect(
    'ledger',
    'ERP',
    'L1',
    { day: state.today, openingT: 1, generatedT: 2, treatedT: 0, closingT: 1 },
    company,
  )
  await batch('receive', id, { received: 1.8 }, receiver)
  await batch('dispose', id, { disposed: 1.8, receipt: 'HZ-LAB', method: '示例处置' }, receiver)
  chain = await trace('HZ-LAB')
  assert.equal(chain.checks.gapT, 0.2)
  assert.equal(chain.checks.theoryT, 0.92)
  assert.equal(chain.checks.spreadT, 0)
  assert.equal(chain.checks.balanceT, 0)
  assert.equal(chain.openCases, 1)
  const alert = chain.issues[0].id
  await act('inspect', 'alerts', alert, { owner: '演示人员', note: '核对磅单' }, '核查员')
  await act('return', 'alerts', alert, { note: '补交新回执' }, '复核员')
  await batch('correct', id, { received: 2, note: '核准签收' }, receiver)
  await batch('dispose', id, { disposed: 2, receipt: 'HZ-LAB', method: '示例处置' }, receiver, 400)
  assert.equal((await trace('HZ-LAB')).invalidReference, true)
  await batch('dispose', id, { disposed: 2, receipt: 'HZ-NEW', method: '示例处置' }, receiver)
  for (const party of [company, driver, receiver])
    await collect('confirm', 'MANIFEST', party, { party, manifest: 'LD-LAB', receipt: 'HZ-NEW' }, party)
  await batch(
    'upload',
    id,
    {
      name: 'demo.png',
      note: '演练凭证',
      dataURL:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    },
    receiver,
  )
  assert.equal((await trace(id)).closed, false)
  await act('inspect', 'alerts', alert, { owner: '演示人员', note: '补交有效回执' }, '核查员')
  await act('close', 'alerts', alert, { note: '复核当前签收与回执' }, '复核员')
  chain = await trace(alert)
  assert.equal(chain.complete, 12)
  assert.equal(chain.closed, true)
  assert.equal(chain.evidence.validSources, 5)
  assert.equal(chain.evidence.calibrated, true)
  assert.deepEqual(state.data.batches.find((b) => b.id === id).evidence, chain.evidence)
  assert.notEqual((await forecast()).rows.find((x) => x.siteId === site.id).week, prediction.week)
  await batch('link', id, { manifest: 'LD-LAB', manifestStatus: '已确认', manifestWeight: 2 }, company)
  const changed = await trace(id)
  assert.equal(changed.batch.manifestWeight, 2)
  assert.deepEqual(changed.confirmed, [])
  assert.equal(changed.closed, false)
  await collect('flow', 'FLOW', 'F3', { ...flow, value: 1.7 })
  assert.equal((await trace(id)).evidence.conflict, true)
  assert.equal(state.data.batches.find((b) => b.id === id).evidence.closed, false)
  assert.equal((await trace(id)).openCases, 1)
  await batch('adoptPlan', '', { ids, metric: 'km' }, dispatch)
  assert.ok(ids.every((id) => state.data.batches.find((b) => b.id === id).status === '已派车'))
  const shared = proposal.plans[0].groups.find((g) => g.order.length > 1)
  const [start, second] = shared.order
  const member = (key) => state.data.batches.find((b) => b.id === key)
  const tripId = member(start).tripId
  assert.ok(tripId && shared.order.every((key) => member(key).tripId === tripId))
  await batch('driverNode', start, { node: '接单' }, driver)
  await batch('driverNode', start, { node: '到达' }, driver)
  await batch('setRoute', second, { metric: 'mins' }, dispatch, 409)
  await batch('handover', start, { handover: member(start).amount }, driver)
  await batch('driverNode', start, { node: '离开' }, driver)
  assert.equal(member(start).tripWait, '待同车取运完成')
  await batch('receive', start, { received: member(start).handover }, receiver, 409)
  const transfer = await request('models/dispatch?manual=true&ids=' + second, undefined, 200, dispatch)
  const nextPlate = transfer.recommended
  assert.ok(nextPlate && nextPlate !== shared.plate)
  await batch('reassign', second, {
    plate: nextPlate, driver: state.data.vehicles.find((v) => v.plate === nextPlate).driver, note: '分车取运',
  }, dispatch)
  assert.equal(member(start).tripId, tripId)
  assert.notEqual(member(second).tripId, tripId)
  assert.deepEqual(member(start).plannedRoute.trip.order, shared.order.filter((key) => key !== second))
  await act(
    'save',
    'sites',
    '',
    {
      name: '新建实验室',
      company: site.company,
      storage: 'ZC-X',
      code: site.code,
      level: 10,
      capacity: 5,
      water: 0,
    },
    company,
  )
  const peer = (await forecast()).rows.find((s) => s.site === '新建实验室')
  assert.equal(peer.basis, '相似点位')
  assert.ok(peer.peers.length > 0 && peer.week > 0 && peer.days === 0)
  assert.equal((await trace('PC-2612-082')).weeklyPlan, null)
  const tenant = await request('state', undefined, 200, company)
  const own = tenant.data.sites[0]
  const weekly = {
    kind: 'weekly',
    source: own.id,
    decision: '调整',
    rhythm: '每周 2 车次',
    note: '调整演示班次',
  }
  await act('save', 'dossiers', '', weekly, dispatch)
  const scoped = await request('state', undefined, 200, company)
  const scopedPlan = scoped.data.dossiers.find((r) => r.source === own.id && r.kind === 'weekly')
  assert.equal(scopedPlan.rhythm, weekly.rhythm)
  assert.ok(!scopedPlan.result && !scopedPlan.sampleIds && scopedPlan.operator === '—')
  const tenantWrite = {
    version: state.version,
    key: 'batches',
    action: 'save',
    id: '',
    role: company,
    fields: {
      company: own.company,
      site: own.name,
      code: own.code,
      amount: 0.25,
      manifest: 'LD-SCOPED',
    },
  }
  const created = await request('action', tenantWrite, 200, company)
  const tenantBatch = created.data.batches.find((r) => r.manifest === 'LD-SCOPED')
  assert.ok(tenantBatch && created.data.batches.every((r) => r.company === own.company))
  state = await request('state')
  await act('save', 'dossiers', '', { ...weekly, decision: '不采纳' }, dispatch)
  await batch('approve', tenantBatch.id, {}, '审批员')
  await batch(
    'book',
    tenantBatch.id,
    { slot, destination: city ? '东莞东部处理中心（模拟）' : '东部资源再生中心' },
    dispatch,
  )
  assert.equal((await trace(tenantBatch.id)).weeklyPlan, null)
  const available = state.data.vehicles.find(
    (v) =>
      v.status === '在线' &&
      v.codes.includes(site.code) &&
      !state.data.batches.some((b) => ['已派车', '在途'].includes(b.status) && b.plate === v.plate),
  )
  assert.ok(available)
  await act('save', 'vehicles', available.id, { volume: 1.999 }, dispatch)
  assert.ok((await optimize([volume])).plans.every((p) => !p.feasible))
  await act(
    'save',
    'vehicles',
    available.id,
    { volume: 2, availableFrom: '11:00', availableTo: '14:00' },
    dispatch,
  )
  assert.equal((await optimize([volume])).excluded[volume][available.plate], '不在车辆可用时段')
  await act('save', 'vehicles', available.id, { availableFrom: '10:00', availableTo: '12:00' }, dispatch)
  const exactFit = await optimize([volume])
  assert.ok(exactFit.plans.every((p) => p.feasible && p.groups[0].volumeChecked))
  await batch('adoptPlan', '', { ids: [volume], metric: 'km' }, dispatch)
  assert.equal((await trace(volume)).batch.plate, available.plate)
  await act(
    'save',
    'sites',
    '',
    {
      name: '无同类样本',
      company: site.company,
      storage: 'ZC-Z',
      code: 'NO-PEERS',
      level: 10,
      capacity: 5,
      water: 0,
    },
    company,
  )
  const unknown = (await forecast()).rows.find((r) => r.site === '无同类样本')
  assert.equal(unknown.week, null)
  assert.equal(unknown.frequency, null)
  if (city) {
    const pickup = state.data.dossiers.find((d) => d.kind === 'pickup' && d.status === '草稿')
    const fields = { actualDay: state.today, actual: 2, sourceLabel: '东莞测试计量' }
    await act('receive', 'dossiers', pickup.id, fields, receiver, 400)
    await act('submit', 'dossiers', pickup.id, {}, company)
    await act(
      'approve',
      'dossiers',
      pickup.id,
      { carrier: pickup.destination, plate: '粤S·T0001', driver: '王磊', licence: 'DG-001' },
      receiver,
    )
    await act('collect', 'dossiers', pickup.id, fields, driver)
    await act('receive', 'dossiers', pickup.id, { ...fields, actual: 1.85 }, receiver)
    assert.equal(state.data.dossiers.find((d) => d.id === pickup.id).status, '已接收')
    assert.ok(state.data.alerts.some((a) => a.source === pickup.id && a.type === '收水联单量差'))
    await act('receive', 'dossiers', pickup.id, fields, receiver, 400)
  }
  console.log(
    JSON.stringify({
      calls,
      complete: chain.complete,
      closed: chain.closed,
      backtest: initial.backtest.count,
      maeT: initial.backtest.maeT,
      baselineMaeT: initial.backtest.baselineMaeT,
      plans: proposal.plans.map((p) => [p.metric, p.km, p.mins, p.newVehicles]),
    }),
  )
} finally {
  if (server.exitCode == null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 3 })
}
