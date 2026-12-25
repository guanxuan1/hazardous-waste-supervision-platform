// Run after building the backend. Start a private server and exercise only a new temporary database.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { once } from 'node:events'

const city = process.argv.includes('--dongguan')
const ports = process.argv.includes('--ports')
const env = { ...process.env }
// Exercise a plain restart without launcher configuration as well as the legacy fixture.
if (city) delete env.WASTE_SCENARIO
else env.WASTE_SCENARIO = 'park'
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
  { windowsHide: true, env },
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
  async function login(account, password = users.get(account), session) {
    const res = await fetch(base + 'account/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account, password }),
    })
    assert.equal(res.status, 200, account + ' login')
    const { user } = (await res.json()).data
    const key = session || (user.role === '审批员' ? user.role + user.zone : user.role)
    sessions.set(key, res.headers.get('set-cookie').split(';')[0])
    return user
  }
  for (const id of ['demo00', 'demo01', 'demo02', 'demo03', 'demo04', 'demo05', 'demo06', 'demo07', 'demo08','demo10','demo11'])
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
    const assignedDriver = key === 'dossiers' && role === '驾驶员'
    const actor = !assignedDriver && ['企业经办人', '驾驶员', '处置员'].includes(role) && expected !== 403 ? admin : role
    const session = actor === '审批员' ? actor + state.data[key].find((r) => r.id === id).zone : actor
    const next = await request('action', { version, action, key, id, fields, role: actor }, expected, session)
    if (expected === 200) {
      assert.equal(next.version, state.version + 1)
      // Cross-zone test setup needs a complete fixture after a scoped action response.
      state = actor === admin ? next : await request('state')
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
    assert.equal(await request('state', undefined, 401, null), null)
    assert.equal(state.data.companies.length, 50)
    assert.equal(state.waterOutlook.version, state.version)
    assert.equal(state.waterOutlook.rows.length, 47)
    assert.ok(state.waterOutlook.rows.some((r) => r.days === 30 && r.generatedWeekT !== r.pickupWeekT))
  }
  const forecast = () => request('models/forecast')
  const trace = (ref) => request('trace?ref=' + encodeURIComponent(ref))
  const indexed = [...state.data.batches, ...state.data.dossiers.filter((r) => r.kind === 'pickup')]
  assert.equal(new Set(indexed.map((r) => r.batchNo)).size, indexed.length)
  for (const r of indexed) {
    assert.ok(r.batchNo.includes('-' + r.date.replaceAll('-', '') + '-' + r.id.replaceAll('-', '') + '-'))
    assert.equal(r.batchHash, createHash('sha256').update(r.batchNo).digest('hex'))
  }
  assert.equal((await trace(indexed[0].batchNo)).batch.id, indexed[0].id)
  const sampleTrust = (await trace('GD-2612-038')).batch.trust
  assert.deepEqual(sampleTrust, indexed.find((r) => r.id === 'PC-2612-086').trust)
  assert.equal(sampleTrust.status, '待复核')
  assert.deepEqual(sampleTrust.layers.map((l) => l.name), ['源头可信', '过程可信', '内容可信'])
  assert.deepEqual(sampleTrust.layers.map((l) => l.total), [7, 5, 5])
  const check = (trust, name) => trust.layers.flatMap((l) => l.items).find((i) => i.name === name)
  assert.equal(check(sampleTrust, '哈希链').status, '待接入')
  assert.equal(check(sampleTrust, '人工复核').status, '待复核')
  assert.match(check(sampleTrust, '两端量差').detail, /差 0\.2 吨/)
  if (city) {
    assert.ok(indexed.every((r) => r.batchNo.startsWith('441900-')))
    assert.ok(indexed.every((r) => r.kind === 'pickup' ? r.batchPending === '品类' : !r.batchPending))
    const old = 'TMPF0C935-QY2612002-20261217-PC2612086-900-047-49'
    assert.equal((await trace(old)).batch.id, 'PC-2612-086')
    assert.equal((await trace(createHash('sha256').update(old).digest('hex'))).batch.id, 'PC-2612-086')
  }
  assert.ok((await trace(indexed[0].company)).choices.length > 1)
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
  const policy = { objectClass: '实验室废液', route: '液态危险废物', note: '模拟鉴别报告及名录核对' }
  const classify = (id, key='batches', fields=policy) => act('classify',key,id,fields,'审批员')
  const permit = async (id,key='batches') => {
    const row = state.data[key].find(r=>r.id===id)
    const fields={ destination:row.destination, scope:row.code||row.waterType, expiry:'2029-01-01', note:'虚构许可及适用范围' }
    await act('verifyPermit',key,id,{...fields,scope:'错误范围'},'审批员',409)
    await act('verifyPermit',key,id,fields,'审批员')
    if (key==='batches') await act('collect',key,id,{kind:'monitor',source:'PRE',recordId:id,
      at:'2026-01-01T10:00:00',levelPct:65,calibratedUntil:'2029-01-01',online:true},'运维员')
  }
  const photo = (id,key='batches',user=admin) => act('upload',key,id,{purpose:'现场影像', name:'site.png',
    dataURL:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='},user)
  assert.equal(state.matrix.length,5)
  await request('models/dispatch?ids='+ids[0],undefined,409)
  for (const id of ids) {
    const r=state.data.batches.find(b=>b.id===id)
    await classify(id,'batches',{ ...policy,objectClass:r.code==='900-047-49'?'实验室废液':'液态危险废物' })
    await permit(id)
  }
  await request('models/dispatch?ids='+ids.join(','),undefined,409)
  const branchUser=state.data.users.find(u=>u.account==='demo06')
  const zone=branchUser.zone
  async function inspectionArea(area) {
    if (state.data.users.find(u=>u.account==='demo06').zone!==area) {
      await act('save','users',branchUser.id,{zone:area},admin)
      await login('demo06')
    }
  }
  for(const a of state.data.alerts.filter(a=>ids.includes(a.batch)&&a.status==='待核查')){
    await inspectionArea(a.zone)
    await act('inspect','alerts',a.id,{owner:'样本现场核查',note:'逐项核对'},'核查员')
    await act('close','alerts',a.id,{basis:'逐项核对现场记录与申报材料',conclusion:'试点复核完成'},admin)
  }
  await inspectionArea(zone)
  const proposal = await optimize(ids)
  if (ports) {
    const seed = JSON.parse(await readFile(
      'backend/waste-regulation/src/main/resources/demo/' + (city ? 'dongguan' : 'state') + '.json', 'utf8',
    ))
    const org = seed.companies.find(c => c.type === '处置单位' && c.zone === '东部园区')
    const ownerPassword = randomUUID()
    const employeePassword = randomUUID()
    await login(org.name, org.phone, 'owner')
    await request('account/update', { currentPassword: org.phone, password: ownerPassword }, 200, 'owner')
    await login(org.name, ownerPassword, 'owner')
    await request('account/employees', {
      account: 'local-agent', name: '演示调度', phone: org.phone, role: '调度员', password: employeePassword,
    }, 200, 'owner')
    const staff = await login('local-agent', employeePassword, 'local')
    assert.equal(staff.companyId, org.id)
    assert.equal(staff.role, '调度员')
    const view = async (key) => request('state', undefined, 200, key)
    const cityDispatch = await view('调度员')
    assert.equal(cityDispatch.current.type, 'platform')
    assert.ok(!cityDispatch.current.companyId)
    assert.equal(cityDispatch.data.batches.length, state.data.batches.length)
    const operation = await view('运维员')
    assert.equal(operation.data.companies.length, state.data.companies.length)
    assert.equal(operation.data.users.length, 0)
    const west = await view('处置员')
    assert.equal(west.current.zone, '西部园区')
    assert.equal(west.current.companyId, west.data.companies[0].id)
    const driver = await view('驾驶员')
    assert.equal(driver.data.people.length, 1)
    assert.ok(driver.data.batches.every(b => b.driver === driver.current.name))
    const local = await view('local')
    for (const scoped of [west, local, await view('owner')]) {
      const name = scoped.current.company
      assert.ok(scoped.data.batches.length && scoped.data.batches.every(b => b.destination === name))
      assert.ok(scoped.data.dossiers.every(d => d.destination === name || d.company === name))
      assert.ok(scoped.data.people.every(p => p.company === name))
      assert.ok(scoped.data.vehicles.length && scoped.data.vehicles.every(v =>
        scoped.data.people.some(p => p.name === v.driver && p.role === '驾驶员')))
      assert.equal(scoped.data.users.length + scoped.data.logs.length, 0)
    }
    const own = local.data.batches.find(b => ids.includes(b.id))
    const other = west.data.batches.find(b => ids.includes(b.id))
    for (const role of ['审批员东部园区', '审批员西部园区', '审批员北部园区', '核查员', '复核员']) {
      const branch = await view(role)
      for (const key of ['companies', 'people', 'sites', 'vehicles', 'batches', 'alerts', 'dossiers', 'messages', 'reports'])
        assert.ok(branch.data[key].every(r => r.zone === branch.current.zone), role + ' ' + key)
      assert.ok(branch.data.companies.length && branch.data.batches.length)
      assert.equal(branch.data.messages.length, state.data.messages.filter(m => m.zone === branch.current.zone).length)
      const hidden = branch.current.zone === own.zone ? other : own
      await request('trace?ref=' + hidden.id, undefined, 404, role)
      await request('action', {
        version: state.version, key: 'batches', action: 'approve', id: hidden.id, fields: {},
      }, 403, role)
    }
    const ownPlates = new Set(local.data.vehicles.map(v => v.plate))
    const manual = (id, status) => request('models/dispatch?manual=true&ids=' + id, undefined, status, 'local')
    const preview = await manual(own.id, 200)
    const plates = [...Object.keys(preview.choices), ...Object.keys(preview.excluded)]
    assert.ok(plates.length && plates.every(p => ownPlates.has(p)))
    await manual(other.id, 404)
    await request('trace?ref=' + other.id, undefined, 404, 'local')
    const deny = (key, action, id, fields) =>
      request('action', { version: state.version, key, action, id, fields }, 403, 'local')
    const foreignTruck = west.data.vehicles[0]
    await deny('batches', 'adoptPlan', '', { ids: [own.id, other.id], metric: 'km' })
    await deny('batches', 'assignMany', '', { assignments: [{ id: own.id, plate: foreignTruck.plate }] })
    await deny('batches', 'rebook', own.id, { destination: other.destination, slot: own.slot, note: '改约' })
    await deny('batches', 'receive', own.id, {})
    await deny('vehicles', 'save', foreignTruck.id, { volume: 1 })
    await deny('vehicles', 'save', local.data.vehicles[0].id, { driver: foreignTruck.driver })
    assert.equal((await request('state')).version, state.version)
  }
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
  assert.deepEqual(state.forecast,await forecast())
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
    assert.equal(state.data.batches.find(b=>b.id===id).status,'待定性暂存/核查')
    await batch('approve',id,{},'审批员',409)
    await batch('reconcile',id,{note:'禁止提前'},receiver,409)
    await classify(id)
    await batch('approve', id, { note: '审核通过' }, '审批员')
    await batch(
      'book',
      id,
      { slot, destination: city ? '东莞东部处理中心（模拟）' : '东部资源再生中心', ...extra },
      company,
    )
    await permit(id)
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
  const plans=await optimize([id])
  const best=plans.plans.filter(p=>p.feasible).sort((a,b)=>b.score-a.score)[0]
  const alternative=plans.plans.find(p=>p.metric!==best.metric)
  await batch('adoptPlan','',{ids:[id],metric:alternative.metric},dispatch,400)
  await batch('adoptPlan', '', { ids: [id], metric: 'mins', note:'演示选择用时方案' }, dispatch)
  let chain = await trace('LD-LAB')
  assert.equal(chain.weeklyPlan.id, decision.id)
  assert.equal(chain.weeklyPlan.result.week, prediction.week)
  assert.equal(await request('trace?ref=LD-LAB', undefined, 401, null), null)
  await request('trace?ref=LD-LAB', undefined, 404, company)
  await request('models/dispatch?ids=' + id, undefined, 404, company)
  const limited = await request('models/forecast', undefined, 200, company)
  assert.ok(limited.rows.length && limited.rows.every((s) => s.company !== site.company))
  assert.equal(await request('models/forecast', undefined, 401, null), null)
  assert.equal(chain.batch.dispatchDecision.metric, 'mins')
  const task = chain.task
  assert.equal((await trace(task)).batch.id, id)
  await batch('handover', id, { handover: 2 }, driver, 409)
  await batch('driverNode', id, { node: '接单' }, driver)
  await batch('driverNode', id, { node: '到达' }, driver)
  await batch('handover', id, { handover: 2 }, driver,409)
  await photo(id)
  await batch('handover', id, { handover: 2 }, driver)
  await batch('receive', id, { received: 2 }, receiver, 409)
  await batch('driverNode', id, { node: '离开' }, driver,409)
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
  await collect('scale', 'SCALE', 'S0', { ...quality, task, value: 2000, unit: 'kg', calibratedUntil: '2020-01-01' })
  assert.equal(check((await trace(id)).batch.trust, '校准有效期').status, '待复核')
  await collect('scale', 'SCALE', 'S1', { ...quality, task, value: 2000, unit: 'kg' })
  assert.equal(check((await trace(id)).batch.trust, '设备身份').status, '待补证')
  await act('save', 'devices', '', {
    name: '隔离测试秤', serialNumber: 'SCALE', type: '称重', company: site.company, site: site.name,
    calibration: '2026-01-01', calibrationExpiry: '2029-01-01', calibrationNo: 'TEST-CERT',
    sourceType: '称重', meterReview: '通过', measurementError: '0.05', uncertainty: '0.01', stableSeconds: 10,
  }, admin)
  const scaleTrust = (await trace(id)).batch.trust
  assert.equal(check(scaleTrust, '设备身份').status, '已核验')
  assert.equal(check(scaleTrust, '校准有效期').status, '已核验')
  await collect('flow', 'FLOW', 'F0', { ...quality, task, value: 2, unit: 'm3' }, '运维员', 400)
  const flow = { ...quality, task, value: 2, unit: 'm3', densityKgM3: 1000, basis: '本批演示标定' }
  await collect('flow', 'FLOW', 'F1', { ...flow, online: false, value: 8 })
  assert.equal(check((await trace(id)).batch.trust, '读数稳定性').status, '待复核')
  await collect('gps', 'GPS', 'G0', { task: 'wrong', lat: 30, lon: 110 }, driver, 409)
  await collect('gps', 'GPS', 'G1', { ...quality, task, lat: 30, lon: 110, drift: false }, driver)
  assert.equal((await trace(id)).checks.meterCount, 1)
  await collect('flow', 'FLOW', 'F2', flow)
  assert.equal((await trace(id)).evidence.closed, false)
  await collect('level', 'LEVEL-METER', 'V1', flow)
  await collect('duration', 'TIMER', 'D1', { ...quality, task, minutes: 10 })
  await batch('driverNode', id, { node: '离开' }, driver)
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
  const number = chain.batch.batchNo
  assert.ok(number.endsWith('-' + chain.batch.code))
  assert.equal((await trace('V1')).batch.batchNo, number)
  assert.equal((await trace(chain.batch.batchLinks['预约单'][0])).batch.id, id)
  assert.equal((await trace(chain.batch.batchLinks['入库台账'][0])).batch.id, id)
  await request('trace?ref=' + number, undefined, 401, null)
  await request('trace?ref=' + number, undefined, 404, company)
  const refs = { inboundNo: 'RK-LAB', settlementNo: 'JS-LAB', note: '核实原单' }
  await batch('linkRecords', id, refs, '审批员', 403)
  await batch('linkRecords', id, refs, receiver)
  assert.equal((await trace('RK-LAB')).batch.batchNo, number)
  assert.equal((await trace('JS-LAB')).batch.receipt, 'HZ-LAB')
  assert.equal(chain.checks.gapT, 0.2)
  assert.equal(chain.checks.theoryT, 0.92)
  assert.equal(chain.checks.spreadT, 0)
  assert.equal(chain.checks.balanceT, 0)
  assert.equal(chain.openCases, 1)
  const alert = chain.issues[0].id
  await act('inspect', 'alerts', alert, { owner: '演示人员', note: '核对磅单' }, '核查员')
  await act('return', 'alerts', alert, { basis: '签收与磅单差额', conclusion: '补交新回执' }, '复核员')
  await batch('correct', id, { received: 2, note: '核准签收' }, receiver)
  await batch('dispose', id, { disposed: 2, receipt: 'HZ-LAB', method: '示例处置' }, receiver, 400)
  assert.equal((await trace('HZ-LAB')).invalidReference, true)
  assert.equal((await trace(number)).batch.settlementNo, undefined)
  assert.equal((await trace(number)).batch.inboundNo, undefined)
  await batch('dispose', id, { disposed: 2, receipt: 'HZ-NEW', method: '示例处置' }, receiver)
  await batch('link',id,{manifest:'LD-LAB',manifestStatus:'已确认',manifestWeight:2},company)
  for (const party of [company, driver, receiver])
    await collect('confirm', 'MANIFEST', party, { party, manifest: 'LD-LAB', receipt: 'HZ-NEW' }, party)
  await batch(
    'upload',
    id,
    {
      purpose:'处置凭证', name: 'demo.png',
      note: '演练凭证',
      dataURL:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    },
    receiver,
  )
  assert.equal((await trace(id)).closed, false)
  await batch('reconcile',id,{note:'复核前不可结算'},receiver,409)
  await act('inspect', 'alerts', alert, { owner: '演示人员', note: '补交有效回执' }, '核查员')
  await act('close', 'alerts', alert, { basis: '核对 HZ-NEW 与当前签收', conclusion: '记录一致' }, '复核员')
  chain = await trace(alert)
  assert.equal(chain.complete, 15, JSON.stringify(chain.evidence))
  assert.equal(chain.issues[0].reviews.length, 2)
  assert.match(chain.issues[0].reviews.at(-1).receipt, /HZ-NEW/)
  assert.equal(chain.closed, true)
  assert.equal(chain.evidence.validSources, 5)
  for (const label of ['五源比对', '地理位置', '电子联单', '交接记录', '人工复核', '两端量差', '账实分级'])
    assert.equal(check(chain.batch.trust, label).status, '已核验', label)
  assert.equal(chain.batch.trust.layers[1].status, '待接入')
  assert.equal(check(chain.batch.trust, '现场视频').status, '待接入')
  assert.equal((await trace(chain.batch.files[0].id)).batch.batchNo, number)
  assert.equal((await trace(chain.batch.files[0].sha256)).batch.batchNo, number)
  assert.equal((await trace(chain.batch.batchHash)).batch.batchNo, number)
  assert.equal(chain.evidence.calibrated, true)
  assert.deepEqual(state.data.batches.find((b) => b.id === id).evidence, chain.evidence)
  assert.notEqual((await forecast()).rows.find((x) => x.siteId === site.id).week, prediction.week)
  await batch('settle',id,{note:'禁止跳步'},company,409)
  await batch('reconcile',id,{note:'清单复核'},receiver)
  await batch('settle',id,{note:'数量一致'},company)
  await batch('settle',id,{note:'禁止重复'},company,409)
  await batch('link', id, { manifest: 'LD-LAB', manifestStatus: '已办结', manifestWeight: 2 }, company)
  assert.equal(state.data.batches.find(b=>b.id===id).billing,'待更正')
  const changed = await trace(id)
  assert.equal(changed.batch.manifestWeight, 2)
  assert.deepEqual(changed.confirmed, [])
  assert.equal(check(changed.batch.trust, '电子联单').status, '待补证')
  assert.equal(changed.closed, false)
  await collect('flow', 'FLOW', 'F3', { ...flow, value: 1.7 })
  assert.equal((await trace(id)).evidence.conflict, true)
  assert.equal(check((await trace(id)).batch.trust, '五源比对').status, '待复核')
  assert.equal(state.data.batches.find((b) => b.id === id).evidence.closed, false)
  assert.equal((await trace(id)).openCases, 1)
  await batch('adoptPlan', '', { ids, metric: 'km', note:'合并里程方案' }, dispatch)
  assert.ok(ids.every((id) => state.data.batches.find((b) => b.id === id).status === '已派车'))
  const shared = proposal.plans[0].groups.find((g) => g.order.length > 1)
  const [start, second] = shared.order
  const member = (key) => state.data.batches.find((b) => b.id === key)
  const tripId = member(start).tripId
  assert.ok(tripId && shared.order.every((key) => member(key).tripId === tripId))
  await batch('driverNode', start, { node: '接单' }, driver)
  await batch('driverNode', start, { node: '到达' }, driver)
  await batch('setRoute', second, { metric: 'mins' }, dispatch, 409)
  await photo(start)
  await batch('link',start,{manifest:'LD-SHARED',manifestStatus:'办理中'},company)
  await batch('handover', start, { handover: member(start).amount }, driver)
  const sharedTask=(await trace(start)).task
  for(const kind of ['flow','scale','level','duration']) await batch('collect',start,
    {...flow,task:sharedTask,kind,source:'SHARED-'+kind,recordId:start,at:member(start).handoverAt,
      value:member(start).amount,unit:kind==='scale'?'t':'m3',minutes:12},'运维员')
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
  await classify(tenantBatch.id)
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
  await batch('adoptPlan', '', { ids: [volume], metric: 'km', note:'演示选择里程' }, dispatch)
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
  const otherWaste = state.data.wastes.find((w) => w.status === '启用' && w.code !== site.code)
  await act('save', 'sites', '', {
    name: '品类核准点', company: site.company, storage: 'ZC-Y', code: otherWaste.code, level: 10, capacity: 5, water: 0,
  }, company)
  await batch('save', '', {
    company: site.company, site: site.name, code: site.code, manifest: 'LD-DRAFT', amount: 1,
  }, company)
  const draft = state.data.batches.find((r) => r.manifest === 'LD-DRAFT')
  await classify(draft.id)
  await batch('reject', draft.id, { note: '品类有误' }, '审批员')
  await batch('resubmit', draft.id, { site: '品类核准点', code: otherWaste.code, note: '核准品类' }, company)
  const corrected = (await trace(draft.batchNo)).batch
  assert.equal(corrected.id, draft.id)
  assert.notEqual(corrected.batchNo, draft.batchNo)
  assert.ok(corrected.batchNo.endsWith('-' + otherWaste.code))
  if (city) {
    const pickup = state.data.dossiers.find((d) => d.kind === 'pickup' && d.status === '草稿')
    const fields = { actualDay: state.today, actualType: pickup.waterType, actual: 2, sourceLabel: '东莞测试计量' }
    await act('receive', 'dossiers', pickup.id, fields, receiver, 400)
    await act('requestCheck', 'dossiers', pickup.id, {}, company)
    await classify(pickup.id,'dossiers',{objectClass:'零散工业废水',route:'零散工业废水',note:'演示转移依据'})
    await permit(pickup.id,'dossiers')
    await act('submit', 'dossiers', pickup.id, {}, company)
    await act(
      'approve',
      'dossiers',
      pickup.id,
      { carrier: pickup.destination, plate: '粤S·T0001', driver: '王磊', licence: 'DG-001', note:'按收水合同指定承运人' },
      receiver,
    )
    await act('acceptPickup', 'dossiers', pickup.id, {}, driver)
    await act('arrivePickup', 'dossiers', pickup.id, {}, driver)
    await act('verifyPickup','dossiers',pickup.id,fields,driver)
    const verified = state.data.dossiers.find((d) => d.id === pickup.id)
    assert.equal(verified.verifiedAmount, fields.actual)
    assert.equal(verified.verifiedBy, 'demo04')
    assert.equal(verified.events.at(-1).account, verified.verifiedBy)
    await act('collect','dossiers',pickup.id,fields,driver,409)
    await photo(pickup.id,'dossiers',driver)
    await act('collect', 'dossiers', pickup.id, {}, driver)
    await act('receive', 'dossiers', pickup.id, { ...fields, actual: 1.85 }, receiver)
    const links = { note: '核对废水联单', settlementNo: 'JS-WATER' }
    await act('linkRecords', 'dossiers', pickup.id, links, receiver, 409)
    await act('linkRecords', 'dossiers', pickup.id, { ...links, receipt: 'HZ-NEW' }, receiver, 409)
    await act('linkRecords', 'dossiers', pickup.id, { note: links.note, inboundNo: 'RK-WATER' }, receiver)
    const receiptFields = { disposed: 1.85, note: '核实接收量及处理记录' }
    await act('waterReceipt', 'dossiers', pickup.id, { ...receiptFields, receipt: 'HZ-NEW' }, receiver, 409)
    await act('waterReceipt', 'dossiers', pickup.id, { ...receiptFields, receipt: 'HZ-WATER' }, receiver)
    await act('linkRecords', 'dossiers', pickup.id, links, receiver, 409)
    const water = await trace('HZ-WATER')
    assert.equal(water.batch.id, pickup.id)
    assert.equal(water.batch.batchNo, pickup.batchNo)
    assert.ok(water.batch.batchLinks['申报计划'].includes(pickup.parent))
    assert.ok(water.batch.batchLinks['合同'].length)
    for (const ref of ['RK-WATER', water.batch.manifestNo, water.issues[0].id, water.batch.batchLinks['计量记录'][0]]) {
      assert.equal((await trace(ref)).batch.batchNo, pickup.batchNo)
    }
    assert.equal(state.data.dossiers.find((d) => d.id === pickup.id).status, '已接收')
    assert.ok(state.data.alerts.some((a) => a.source === pickup.id && a.type === '收水联单量差'))
    await act('receive', 'dossiers', pickup.id, fields, receiver, 400)
    const existing = new Set(state.data.dossiers.map((d) => d.id))
    const { parent, day, slot, precautions } = pickup
    const input = {
      kind: 'pickup', company: pickup.company, parent, day, slot, precautions, amount: 1, batchNo: 'CLIENT-INPUT',
    }
    await act('save', 'dossiers', '', input, company)
    const newPickup = state.data.dossiers.find((d) => !existing.has(d.id))
    assert.notEqual(newPickup.batchNo, pickup.batchNo)
    assert.ok(newPickup.batchNo.includes(newPickup.id.replaceAll('-', '')))
    await act('linkRecords', 'dossiers', newPickup.id, links, receiver, 409)
    await act('save', 'dossiers', newPickup.id, { ...input, amount: 1.2 }, company)
    const edited = (await trace(newPickup.batchNo)).batch
    assert.equal(edited.amount, 1.2)
    assert.equal(edited.batchNo, newPickup.batchNo)
    const choices = (await trace(parent)).choices.map((row) => row.id)
    assert.ok(choices.includes(pickup.id) && choices.includes(newPickup.id))
  }
  if (city) {
    const water = indexed.find((r) => r.id === 'YW-2612-004')
    assert.equal(check(water.trust, '两端量差').status, '待复核')
    const archive = { name: water.waterType, code: 'TEST-ONLY-01', category: '其他废水', package: '测试',
      objectClass: '零散工业废水', classBasis: '隔离测试', status: '启用' }
    await act('save', 'wastes', '', { ...archive, status: '停用' }, admin)
    assert.equal((await trace(water.id)).batch.batchNo, water.batchNo)
    const archiveId = state.data.wastes.find((r) => r.code === archive.code).id
    await act('save', 'wastes', archiveId, archive, admin)
    const updated = (await trace(water.batchNo)).batch
    assert.equal(updated.batchPending, undefined)
    assert.ok(updated.batchNo.endsWith('-TEST-ONLY-01'))
    assert.equal((await trace(water.previousBatchNos[0])).batch.batchNo, updated.batchNo)
    assert.equal((await trace(water.batchHash)).batch.batchNo, updated.batchNo)
    assert.ok(state.data.dossiers.filter((r) => r.kind === 'pickup' && r.waterType !== water.waterType)
      .every((r) => r.batchPending === '品类'))
    await act('save', 'wastes', archiveId, { ...archive, status: '停用' }, admin)
    assert.equal((await trace(water.id)).batch.batchNo, updated.batchNo)
  }
  if (ports) {
    const extra = await create('LD-LOCAL', 1, '2026-12-21 09:00–15:00')
    const plan = await request('models/dispatch?ids=' + extra, undefined, 200, 'local')
    assert.ok(plan.plans.some(p => p.feasible))
    const assigned = await request('action', {
      version: state.version, key: 'batches', action: 'adoptPlan', id: '',
      fields: { ids: [extra], metric: 'km', note: '本单位车辆派车' },
    }, 200, 'local')
    const task = assigned.data.batches.find(b => b.id === extra)
    assert.equal(task.status, '已派车')
    assert.ok(assigned.data.vehicles.some(v => v.plate === task.plate && v.driver === task.driver))
    console.log('四端账号、分局辖区、处置单位车辆与调度、跨单位拒绝验证通过')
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
