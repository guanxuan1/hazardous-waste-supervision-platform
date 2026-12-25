// Private demo, provisioned by the test. No writes to a workspace or a user database.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { withReviewSession } from './review-session.mjs'

async function browserCheck(base, sessions, id) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 846 }, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(8000)
    const origin = new URL(base).origin
    const [name, ...value] = sessions.get('demo00').split('=')
    await page.context().addCookies([{ name, value: value.join('='), url: origin }])
    await page.goto(origin + '/ims/#trace/' + id)
    await page.locator('.tg-ident button').click()
    await page.getByRole('button', { name: '全过程校验', exact: true }).first().click()
    const section = page.locator('dialog[open] .trace-review')
    await section.waitFor()
    const body = await section.innerText()
    assert.match(body, /0.8 吨 至 1 吨/)
    assert.match(body, /待说明/)
    assert.match(body, /动态阈值/)
    await section.locator('summary').first().click()
    assert.match(await section.innerText(), /演示样本-01/)
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await section.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await section.getByText('分摊试剂并核算').press('Enter')
    const form = page.locator('dialog[open] #editor')
    assert.match(await form.locator('[name="conditions"]').inputValue(), /同工艺/)
    assert.equal(await form.locator('[name="usageKg"]').getAttribute('max'), '870')
    await page.keyboard.press('Escape')
    await page.goto(origin + '/ims/#variance')
    const measurements = page.locator('.measure-view')
    await measurements.locator('.more-filters summary').click()
    await measurements.getByLabel('全部库存分级', { exact: true }).selectOption({ label: '待说明' })
    assert.ok((await measurements.locator('.results').innerText()).includes(id))
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
}

await withReviewSession(async ({ base, sessions, read, request }) => {
  const admin = 'demo00'
  let state = await read(admin)
  const act = async (actor, action, key, id, fields, status = 200) => {
    await request(actor, { version: state.version, key, action, id, fields }, status)
    const next = await read(admin)
    assert.equal(next.version, state.version + Number(status === 200))
    state = next
  }
  const common = {
    version: 'v1', scope: '演示园区', inputs: '批次计量记录', logic: '按已审核区间核对',
    validFrom: '2026-01-01', validUntil: '2027-01-01', report: '演示报告', status: '启用',
    basis: '演示输入', note: '试运行',
  }
  async function publish(fields, id = '') {
    await act('demo08', 'propose', 'rules', id, { ...common, ...fields })
    id ||= state.data.rules.find(r => r.name === fields.name).id
    for (const [actor, action, extra] of [
      ['demo02', 'approve', {}], ['demo08', 'pilot', { sample: 25 }],
      ['demo07', 'evaluate', { verdict: '通过' }], ['demo08', 'publish', {}],
    ]) await act(actor, action, 'rules', id, { ...extra, note: '核对样本与适用条件' })
    return id
  }
  const coeff = {
    type: '产废强度系数', name: '试剂区间', industry: '材料', process: '分析', reagent: '分析试剂',
    lower: 0.8, upper: 1, unit: 'kg/kg', sampleSource: '演示样本-01', confidence: 95, conditions: '同工艺',
  }
  const coefficientId = await publish(coeff)
  const site = state.data.sites.find(s => s.id === 'CD-2612-001')
  await act(admin, 'save', 'batches', '', { company: site.company, site: site.name, code: site.code,
    manifest: 'LD-CHECK', amount: 2 })
  const id = state.data.batches.find(b => b.manifest === 'LD-CHECK').id
  const batch = () => state.data.batches.find(b => b.id === id)
  const trace = async () => (await (await fetch(base + 'trace?ref=' + id,
    { headers: { Cookie: sessions.get(admin) } })).json()).data
  await act('demo02', 'approve', 'batches', id, { note: '须先定性' }, 409)
  await act('demo02', 'classify', 'batches', id, {
    objectClass: '实验室废液', route: '液态危险废物', note: '模拟鉴别报告及名录核对',
  })
  await act('demo02', 'approve', 'batches', id, { note: '演示' })
  await act(admin, 'book', 'batches', id, { slot: '2026-12-18 10:00–12:00', destination: '东部资源再生中心' })
  await act('demo02', 'verifyPermit', 'batches', id, {
    destination: batch().destination, scope: batch().code, expiry: '2029-01-01', note: '模拟许可与范围核验',
  })
  await act('demo08', 'collect', 'batches', id, {
    kind: 'monitor', source: 'PRE', recordId: id, at: '2026-01-01T10:00:00',
    levelPct: 65, calibratedUntil: '2029-01-01', online: true,
  })
  await act('demo03', 'adoptPlan', 'batches', '', { ids: [id], metric: 'mins', note: '演示用时最短方案' })
  for (const node of ['接单', '到达']) await act(admin, 'driverNode', 'batches', id, { node })
  await act(admin, 'upload', 'batches', id, {
    purpose: '现场影像', name: 'site.png',
    dataURL: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  })
  await act(admin, 'handover', 'batches', id, { handover: 2 })
  const {task, batch: {handoverAt: at}} = await trace()
  const add = (kind, source, recordId, data, status = 200) =>
    act(admin, 'collect', 'batches', id, { kind, source, recordId, at, ...data }, status)
  const reagent = { reagentId: 'SJ-2612-001', usageKg: 1000, coefficientId, coefficientVersion: 'v1',
    industry: '材料', process: '分析', note: '逐批分摊' }
  await add('reagent', 'LIMS', 'r', { ...reagent, coefficientVersion: 'v2' }, 409)
  await add('reagent', 'LIMS', 'r', { ...reagent, process: '不适用' }, 400)
  await add('reagent', 'LIMS', 'r', { ...reagent, coefficientId: '' }, 409)
  await add('reagent', 'LIMS', 'r', reagent)
  await publish({ ...coeff, upper: 3, version: 'v2' }, coefficientId)
  const range = (await trace()).checks.intensity
  assert.equal(range.upperT, 1)
  assert.equal(range.lowerT, 0.8)
  assert.equal(range.conclusion, '申报高于区间')
  assert.equal(batch().observations.find(o => o.kind === 'reagent').coefficientSnapshot.version, 'v1')

  const ticket = type => state.data.alerts.find(a => a.type === type && a.batch === id)
  const ledger = { day: state.today, openingT: 1, generatedT: 2, treatedT: 0 }
  for (const [n, [closingT, rate, grade]] of [
    [1, 0, '账实一致'], [0.9, 10, '提示'], [1.1, -10, '提示'],
    [0.899, 10.1, '核查'], [1.3, -30, '核查'], [0.699, 30.1, '待说明'],
  ].entries()) {
    await add('ledger', 'ERP', 'l' + n, { ...ledger, closingT })
    const x = batch().observations.at(-1).check
    assert.equal(x.grade, grade)
    assert.equal(x.ratePct, rate)
    assert.equal(x.referralEligible, n === 5)
    if (n < 3) assert.equal(ticket('账实偏差'), undefined)
  }
  const issue = ticket('账实偏差')
  await act('demo06', 'inspect', 'alerts', issue.id, { owner: '核查员', note: '核对' })
  await add('ledger', 'ERP', 'zero', { ...ledger, openingT: 0, closingT: 1 })
  const corrected = ticket('账实偏差')
  assert.equal(corrected.id, issue.id)
  assert.equal(corrected.status, '待核查')
  assert.equal(corrected.evidencePack.ratePct, null)
  assert.equal(corrected.evidencePack.referralEligible, false)
  assert.equal(corrected.evidenceHistory.at(-1).ratePct, 30.1)

  const limits = { name: '试行阈值', type: '动态偏离阈值', warnPct: 10, reviewPct: 30,
    coverageFactor: 2, riskFactor: 0.9, trendFactor: 0.95 }
  const ruleId = await publish(limits)
  await add('ledger', 'ERP', 'dynamic', { ...ledger, closingT: 0.6, ledgerUncertaintyT: 0.01,
    uncertaintyBasis: '台账独立标定' })
  const pack = ticket('账实偏差').evidencePack
  assert.equal(pack.rule, ruleId)
  assert.equal(pack.adjustment, 0.9)
  assert.equal(pack.marginT, 0.02)
  assert.equal(pack.upperPct, 27)
  for (const [i, suffix] of ['024', '036', '048'].entries()) {
    const pastId = 'PC-2612-' + suffix
    const past = state.data.batches.find(row => row.id === pastId)
    await act(admin, 'collect', 'batches', pastId, {
      kind: 'ledger', day: past.date, at, source: 'ERP', recordId: pastId, openingT: 1,
      generatedT: past.handover, treatedT: 0, closingT: (99 - i) / 100,
    })
  }
  await add('ledger', 'ERP', 'margin', { ...ledger, closingT: 0.6, ledgerUncertaintyT: 0.21,
    uncertaintyBasis: '演示不确定度覆盖偏离' })
  assert.equal(ticket('账实偏差').evidencePack.referralEligible, false)
  assert.equal(ticket('账实偏差').evidencePack.grade, '核查')
  await add('ledger', 'ERP', 'trend', { ...ledger, closingT: 0.6, ledgerUncertaintyT: 0.01,
    uncertaintyBasis: '重新核实台账' })
  const updated = ticket('账实偏差').evidencePack
  assert.equal(updated.adjustment, 0.855)
  assert.deepEqual(updated.historySamples.map(x => x.ratePct), [3, 2, 1])
  assert.equal(updated.referralEligible, true)
  const quality = { task, online: true, stable: true, postureOk: true, pumpInterrupted: false,
    calibratedUntil: '2029-01-01', uncertaintyT: 0.01, uncertaintyBasis: '标定-01' }
  const flow = { ...quality, unit: 'm3', value: 2, densityKgM3: 1000, basis: '密度依据' }
  await add('scale', 'S', 's', { ...quality, value: 2, unit: 't' })
  await add('flow', 'F', 'f', flow)
  await add('level', 'L', 'l0', { ...flow, postureOk: false, value: 8 })
  assert.equal(ticket('多源计量偏差'), undefined)
  await add('gps', 'G', 'g', { ...quality, lat: 30, lon: 110, drift: false, uncertaintyM: 8 })
  await add('duration', 'D', 'd', { ...quality, minutes: 12, uncertaintyMinutes: 0.1 })
  await add('level', 'L', 'l1', { ...flow, value: 2.026 })
  const meters = ticket('多源计量偏差').evidencePack
  assert.equal(meters.readings.length, 5)
  assert.equal(meters.comparisons.length, 3)
  assert.ok(meters.comparisons.some(p => p.conflict && p.differenceT < p.expandedT))
  assert.equal(meters.referralEligible, false)
  await publish({ ...limits, version: 'v2', coverageFactor: 3 }, ruleId)
  assert.equal((await trace()).checks.fiveSources.coverageFactor, 2)
  assert.equal(ticket('多源计量偏差').evidencePack.version, 'v1')
  if (process.argv.includes('--browser')) await browserCheck(base, sessions, id)
  console.log('Trace controls OK · coefficient match, version isolation, ledger boundaries, zero base, fresh evidence, risk and five sources')
})
