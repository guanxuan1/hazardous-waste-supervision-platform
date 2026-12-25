import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { withReviewSession } from './review-session.mjs'

async function verifyForm(base, cookie, id) {
  const { chromium } = createRequire(import.meta.url)('playwright-core')
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'msedge', headless: true })
  try {
    const errors = []
    const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(e.message))
    const origin = new URL(base).origin
    const [name, ...value] = cookie.split('=')
    await page.context().addCookies([{ name, value: value.join('='), url: origin }])
    await page.goto(origin + '/ims/#review')
    const record = page.locator('[data-page="review"]').getByRole('row').filter({ hasText: id })
    await record.getByRole('button', { name: '进入复核' }).press('Enter')
    const detail = page.locator('dialog[open] .sv-detail')
    assert.match(await detail.innerText(), /AI提示，仅供复核/)
    await detail.getByText('查看触发证据包').first().click()
    assert.match(await detail.innerText(), /review-1/)
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await detail.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await detail.getByText('登记移送（模拟）').click()
    const form = page.locator('dialog[open] #editor')
    for (const key of ['basis', 'conclusion', 'assessment', 'explanationReview']) {
      assert.ok(await form.locator('[name="' + key + '"]').evaluate((el) => el.required))
    }
    assert.ok(await form.locator('[name="reviewer"]').isDisabled())
    await page.keyboard.press('Escape')
    await form.waitFor({ state: 'hidden' })
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}

await withReviewSession(async ({ read, request, base, sessions, login }) => {
  const admin = 'demo00', company = 'demo01', receiver = 'demo05', inspector = 'demo06', reviewer = 'demo07'
  let state = await read(admin)
  const act = async (user, action, id, fields, expected = 200, version = state.version) => {
    const key = action === 'collect' ? 'batches' : 'alerts'
    await request(user, { version, action, key, id, fields }, expected)
    const updated = await read(admin)
    assert.equal(updated.version, state.version + Number(expected === 200))
    state = updated
  }
  const get = (id, snapshot = state) => snapshot.data.alerts.find((a) => a.id === id)
  const issue = 'GD-2612-038'
  const inspect = { owner: '核查员', note: '现场核实企业记录和原始磅单' }
  const review = { basis: '复核原始磅单和电子回执', conclusion: '材料一致', account: '伪造', time: '旧时间' }
  const zone = get(issue).zone
  // The seed ticket belongs to a different jurisdiction. Switch the demo accounts only after checking isolation.
  assert.equal(get(issue, await read(inspector)), undefined)
  assert.equal(get(issue, await read(reviewer)), undefined)
  await act(inspector, 'inspect', issue, inspect, 403)
  await act(reviewer, 'close', issue, review, 403)
  for (const account of [inspector, reviewer]) {
    const { id } = state.data.users.find((u) => u.account === account)
    await request(admin, { version: state.version, action: 'save', key: 'users', id, fields: { zone } })
    state = await read(admin)
    await login(account)
    assert.equal(get(issue, await read(account)).zone, zone)
  }
  await act(inspector, 'close', issue, review, 403)
  await act(reviewer, 'close', issue, { note: '不能跳过依据及结论' }, 400)
  await act(reviewer, 'return', issue, { basis: review.basis, conclusion: ' ' }, 400)
  await act(reviewer, 'close', issue, { conclusion: review.conclusion }, 400)
  await act(reviewer, 'refer', issue, { ...review, referralEligible: true }, 409)
  await act(company, 'explain', 'GD-2612-039', { note: '他企工单' }, 403)
  await act(receiver, 'explain', issue, { note: '岗位无权限' }, 403)
  await act(company, 'explain', issue, { note: '补充交接说明' })
  assert.equal(get(issue).status, '待补证')
  await act(reviewer, 'close', issue, review, 409)
  await act(inspector, 'inspect', issue, inspect)
  await act(reviewer, 'close', issue, review, 409, state.version - 1)
  await act(reviewer, 'close', issue, review)
  const decision = get(issue).reviews[0]
  assert.equal(decision.account, reviewer)
  assert.match(decision.time, /^\d{4}-\d{2}-\d{2} /)
  assert.equal(decision.basis, review.basis)
  assert.equal(decision.conclusion, review.conclusion)
  assert.match(decision.receipt, /HZ-2612-086/)
  assert.ok(state.data.logs.some((l) => l.target === issue && l.action === '复核办结'
    && l.account === reviewer && l.note.includes(review.basis) && l.note.includes(review.conclusion)))
  assert.equal(get(issue, await read('demo02')), undefined)
  const visible = get(issue, await read(company)).reviews[0]
  assert.equal(visible.conclusion, review.conclusion)
  assert.equal(visible.basis, undefined)
  assert.equal(visible.account, undefined)
  await act(company, 'appeal', issue, { note: '重新核对磅单原件' })
  assert.equal(get(issue).status, '待核查')
  assert.deepEqual(get(issue).reviews[0], decision)
  assert.equal(get(issue).statements.at(-1).kind, '申诉')
  await act(company, 'appeal', issue, { note: '重复申诉' }, 409)

  const batch = 'PC-2612-086'
  const companyName = get(issue).company
  await act(inspector, 'save', '', {
    type: '申报量异常线索', batch, company: companyName, reason: '人工核实申报量', origin: 'anomalies',
    scorePct: 12345, referralEligible: true, samples: [{ id: '假样本' }],
  })
  const manual = state.data.alerts.find((a) => a.reason === '人工核实申报量')
  assert.equal(manual.evidencePack.model, 'knn-1.0-demo')
  assert.equal(manual.evidencePack.k, 3)
  assert.equal(manual.evidencePack.referralEligible, false)
  assert.notEqual(manual.evidencePack.scorePct, 12345)
  assert.equal(manual.evidencePack.samples.length, Math.min(3, manual.evidencePack.sampleSize))
  assert.ok(manual.evidencePack.samples.every((s) => s.id !== '假样本' && s.date < '2026-12-17'))
  await act(inspector, 'inspect', manual.id, inspect)
  await act(reviewer, 'close', manual.id, { note: '缺少复核字段' }, 400)
  await act(reviewer, 'close', manual.id, review)
  assert.equal(get(manual.id).reviews[0].evidencePack.model, 'knn-1.0-demo')
  await act(inspector, 'reopen', manual.id, { note: '重核申报量' }, 403)
  await act(reviewer, 'reopen', manual.id, {}, 400)
  await act(reviewer, 'reopen', manual.id, { note: '重核申报量' })
  assert.equal(get(manual.id).status, '待核查')
  assert.equal(get(manual.id).reviewedBy, undefined)
  assert.equal(get(manual.id).reviews.length, 1)
  await act(admin, 'inspect', manual.id, inspect)
  await act(admin, 'close', manual.id, review, 403)
  await act(reviewer, 'close', manual.id, review)
  assert.equal(get(manual.id).reviews.length, 2)
  await act(company, 'collect', batch, {
    kind: 'ledger', day: '2026-12-17', source: 'ERP', recordId: 'review-1',
    at: '2026-12-17T12:00:00', openingT: 1, generatedT: 2, treatedT: 0, closingT: 0.1,
  })
  const alert = state.data.alerts.find((r) => r.batch === batch && r.type === '账实偏差')
  assert.equal(alert.evidencePack.referralEligible, true)
  assert.equal(alert.status, '待核查')
  assert.equal(get(alert.id, await read('demo02')), undefined)
  assert.equal(get(alert.id, await read(company)).evidencePack, undefined)
  await act(inspector, 'inspect', alert.id, inspect)
  if (process.argv.includes('--browser')) await verifyForm(base, sessions.get(reviewer), alert.id)
  await act(reviewer, 'refer', alert.id, review, 400)
  const refer = { ...review, assessment: '无合理解释', explanationReview: '核对库存和补充说明后仍存在差额' }
  await act(reviewer, 'refer', alert.id, { ...refer, assessment: '解释合理' }, 400)
  await act(reviewer, 'refer', alert.id, refer)
  assert.equal(get(alert.id).status, '待补证')
  assert.equal(get(alert.id).referralPending, true)
  assert.deepEqual(get(alert.id).reviews[0].evidencePack, alert.evidencePack)
  await act(company, 'appeal', alert.id, { note: '补充盘点表' })
  await act(company, 'appeal', alert.id, { note: '重复申诉' }, 409)
  await act(inspector, 'inspect', alert.id, inspect)
  await act(reviewer, 'refer', alert.id, refer, 409)
  await act(reviewer, 'close', alert.id, review, 400)
  await act(reviewer, 'close', alert.id, { ...review, explanationReview: '模拟移送反馈已核实' })
  assert.equal(get(alert.id).status, '已办结')
  assert.equal(get(alert.id).referralPending, false)
  console.log('Alert reviews OK: roles, version, evidence, appeal, simulated referral, audit and redaction')
})
