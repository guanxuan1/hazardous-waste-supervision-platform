// Add --browser for a real two-account review in an isolated preview with Playwright.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { withReviewSession } from './review-session.mjs'
import { runtimeModels } from '../ims/src/features/platform/runtime-models.js'
import { anomalyThreshold, nearestSamples } from '../ims/src/features/supervision/nearest-samples.js'

const admin = 'demo00', reviewer = 'demo07', operator = 'demo08'

async function verifyPage({ base, sessions, read }) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'msedge', headless: true })
  const origin = new URL(base).origin
  const errors = []
  async function enter(user, width) {
    const view = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' })
    const [name, value] = sessions.get(user).split('=')
    await view.addCookies([{ name, value, url: origin }])
    const page = await view.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(10000)
    await page.goto(origin + '/ims/#models')
    await page.locator('.runtime-model-grid').waitFor()
    assert.match(await page.locator('.runtime-models').innerText(), /AI提示，仅供复核/)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    return page
  }
  try {
    const submit = await enter(operator, 1440)
    assert.equal(await submit.locator('.runtime-model').count(), 7)
    for (const label of ['训练数据', '验证数据', '退出条件', '监控指标', '复核人'])
      assert.equal(await submit.locator('.runtime-model dt').filter({ hasText: label }).count(), 7)
    const card = submit.locator('.runtime-model').first()
    await card.locator('summary').focus()
    await submit.keyboard.press('Enter')
    await card.getByRole('button', { name: '登记本版资料' }).click()
    assert.ok(await submit.locator('#editor [name=validationData]').inputValue())
    await submit.locator('#editor [type=submit]').click()
    await submit.locator('#editor').waitFor({ state: 'detached' })
    const review = await enter(reviewer, 390)
    await review.locator('.runtime-model summary').first().click()
    await review.getByRole('button', { name: '查看登记 · 待复核' }).click()
    await review.getByRole('button', { name: '复核模型卡' }).click()
    await review.locator('#editor [name=reviewBasis]').fill('已核对四周滚动回测及适用边界')
    await review.locator('#editor [name=conclusion]').selectOption('通过')
    await review.locator('#editor [type=submit]').click()
    await review.locator('#editor').waitFor({ state: 'detached' })
    const state = await read(admin)
    assert.equal(state.data.models.find((r) => r.version === state.forecast.model).reviewer, reviewer)
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}

await withReviewSession(async (session) => {
  const { read, request } = session
  let state = await read(admin)
  const versions = (s) => runtimeModels(s).map((m) => m.version)
  const initial = versions(state)
  assert.equal(initial.length, 7)
  assert.ok(initial.every(Boolean))
  const sample = { date: '2026-12-17', amount: 0.2, code: 'A' }
  const peers = [0.2, 0.21, 0.27].map((amount) => ({ ...sample, date: '2026-12-16', received: amount, amount }))
  assert.equal(nearestSamples(sample, peers).score, anomalyThreshold)
  assert.equal(nearestSamples(sample, peers.slice(1)).score, null)
  const card = runtimeModels(state)[2]
  const find = (id) => state.data.models.find((r) => r.id === id)
  async function act(user, action, id, fields, expected = 200, version = state.version) {
    await request(user, { key: 'models', action, id, fields, version }, expected)
    const updated = await read(admin)
    assert.equal(updated.version, state.version + Number(expected === 200))
    assert.deepEqual(versions(updated), initial)
    state = updated
  }
  for (const key of ['trainingData', 'validationData', 'prohibited', 'exitCriteria'])
    await act(operator, 'registerModel', '', { ...card, [key]: ' ' }, 400)
  await act(reviewer, 'registerModel', '', card, 403)
  await act(operator, 'registerModel', '', { ...card, reviewer, status: '已复核' })
  const id = state.data.models.find((r) => r.name === card.name && r.version === card.version).id
  assert.equal(find(id).submittedBy, operator)
  assert.equal(find(id).status, '待复核')
  assert.equal(find(id).reviewer, undefined)
  await act(operator, 'registerModel', '', card, 409)
  await act(admin, 'save', id, { status: '启用' }, 400)
  await act(admin, 'delete', id, {}, 400)
  const result = { reviewBasis: '对照演示样本复查缺测和冲突记录', conclusion: '通过', reviewer: '伪造' }
  await act(operator, 'reviewModel', id, result, 403)
  await act(reviewer, 'reviewModel', id, result, 409, state.version - 1)
  await act(reviewer, 'reviewModel', id, { ...result, reviewBasis: '' }, 400)
  await act(reviewer, 'reviewModel', id, { ...result, conclusion: '' }, 400)
  await act(reviewer, 'reviewModel', id, result)
  assert.equal(find(id).reviewer, reviewer)
  assert.equal((await read('demo01')).data.models.find((r) => r.id === id), undefined)
  assert.equal((await read('demo03')).data.models.find((r) => r.id === id), undefined)
  assert.equal(find(id).status, '已复核')
  assert.ok(find(id).reviewedAt)
  await act(reviewer, 'reviewModel', id, result, 409)
  await act(admin, 'registerModel', id, { ...card, version: '试验修订' })
  const revision = state.data.models.find((r) => r.previousId === id)
  await act(admin, 'reviewModel', revision.id, result, 403)
  await act(reviewer, 'reviewModel', revision.id, { ...result, conclusion: '退回' })
  assert.equal(find(revision.id).status, '已退回')
  await act(operator, 'retireModel', id, {}, 400)
  await act(operator, 'retireModel', id, { note: '验证资料已过适用期' })
  assert.equal(find(id).status, '已退役')
  assert.equal(find(id).reviewBasis, result.reviewBasis)
  assert.equal(find(id).events.length, 3)
  assert.equal(state.data.logs.filter((r) => r.target === id).length, 3)
  if (process.argv.includes('--browser')) await verifyPage(session)
  console.log('模型注册、异人复核、退回、退役、权限、运行版本隔离和审计通过' +
    (process.argv.includes('--browser') ? '，含桌面与手机办理' : ''))
})
