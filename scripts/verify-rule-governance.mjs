// Uses a private server and disposable SQLite database. No requests go to a running workspace.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { withReviewSession } from './review-session.mjs'

async function checkBrowser(base, sessions, example) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 860 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(6000)
    page.on('pageerror', (error) => errors.push(error.message))
    const url = new URL('/ims/#rules', base).href
    const button = (locator, name) => locator.getByRole('button', { name, exact: true })
    const title = '网页试剂系数'
    const rows = page.locator('[data-page="rules"] tbody tr')
    const rule = rows.filter({ hasText: title })
    const dialog = page.locator('dialog[open]').last()
    const open = async (actor) => {
      await page.goto('about:blank')
      const [name, value] = sessions.get(actor).split('=')
      await page.context().addCookies([{ name, value, url: new URL(base).origin }])
      await page.goto(url)
      await rows.first().waitFor()
    }
    async function submit(values) {
      for (const [key, value] of Object.entries(values)) {
        if (key === 'type') continue
        const field = dialog.locator('[name="' + key + '"]')
        if (await field.evaluate((el) => el.tagName === 'SELECT')) await field.selectOption(value)
        else await field.fill(String(value))
      }
      const result = page.waitForResponse((r) => r.url() === base + 'action')
      await dialog.locator('[type=submit]').click()
      assert.equal((await result).status(), 200)
      await page.locator('#editor').waitFor({ state: 'detached' })
    }
    await open('demo08')
    await button(page, '新增产废系数').click()
    await submit({ ...example, name: title })
    await rule.waitFor()
    for (const [actor, action, values] of [
      ['demo02', '审批通过', { note: '确认演示参数' }],
      ['demo08', '灰度试算', { sample: 10, note: '样本 A' }],
      ['demo07', '评估', { verdict: '通过', note: '确认预期' }],
      ['demo08', '发布归档', { note: '演示发布' }],
    ]) {
      await open(actor)
      await button(rule, action).click()
      await submit(values)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await button(rule, '版本与依据').click()
    assert.match(await dialog.innerText(), /演示发布/)
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1))
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(errors, [])
    console.log('Rule UI OK · coefficient entry, approval, pilot, assessment, publication and mobile history')
  } finally {
    await browser.close()
  }
}

await withReviewSession(async ({ read, request, base, sessions }) => {
  let state = await read('demo00')
  const ops = 'demo08', approver = 'demo02', reviewer = 'demo07'
  const row = (id) => state.data.rules.find((r) => r.id === id)
  const byName = (name) => state.data.rules.find((r) => r.name === name)
  async function run(user, action, id, fields, expected = 200, version = state.version) {
    const before = state.version
    await request(user, { version, action, key: 'rules', id, fields }, expected)
    state = await read('demo00')
    assert.equal(state.version, before + (expected === 200 ? 1 : 0), action + ' transaction')
  }
  async function release(id, sample, result) {
    await run(approver, 'approve', id, { note: '核对适用范围与版本' })
    assert.equal(row(id).flowState, '待灰度')
    await run(ops, 'pilot', id, { sample, note: '模拟样本，核对边界' })
    assert.equal(row(id).pending.pilot.result, result)
    await run(reviewer, 'evaluate', id, { verdict: '通过', note: '样例与预期一致' })
    assert.equal(row(id).flowState, '待发布')
    const approved = row(id).pending
    await run(ops, 'publish', id, { note: '按评估结论发布', upper: 99 })
    assert.equal(row(id).pending, undefined)
    assert.equal(row(id).version, approved.version)
    assert.equal(row(id).publisher, ops)
    assert.equal(row(id).reviewer, approver)
    assert.equal(row(id).evaluator, reviewer)
    assert.equal(row(id).versions.at(-1).releaseState, '已发布')
  }

  const change = {
    validFrom: state.today, validUntil: '2028-12-31', report: '演示测试-01', note: '试运行',
  }
  const coefficient = {
    ...change, name: '材料实验室试剂产废区间', type: '产废强度系数', version: 'v1', status: '启用',
    scope: '实验室', inputs: '试剂消耗量', logic: '用量乘系数区间', basis: '演示记录',
    industry: '材料', process: '分析', reagent: '分析试剂', unit: 'kg/kg', lower: 0.8, upper: 1,
    sampleSource: '模拟样本01', confidence: 95, conditions: '同工艺',
  }
  await run(ops, 'propose', '', { ...coefficient, lower: 2 }, 400)
  await run(ops, 'propose', '', { ...coefficient, sampleSource: '' }, 400)
  await run(ops, 'propose', '', { ...coefficient, validUntil: '2025-12-31' }, 400)
  await run('demo03', 'propose', '', coefficient, 403)
  await run(ops, 'propose', '', coefficient)
  const id = byName(coefficient.name).id
  assert.equal(row(id).status, '待配置')
  assert.equal(row(id).lower, undefined)
  const tenant = (await read('demo01')).data.rules.find((r) => r.id === id)
  assert.equal(tenant?.pending, undefined)
  assert.equal(tenant?.sampleSource, undefined)
  await run(ops, 'save', id, { status: '启用' }, 403)
  await run('demo00', 'delete', id, {}, 403)
  await run(ops, 'publish', id, { note: '跳步' }, 409)
  await run(ops, 'approve', id, { note: '自审' }, 403)
  await run(approver, 'approve', id, { note: '过期版本' }, 409, state.version - 1)
  await release(id, 10, '8.0 – 10 kg')
  assert.equal(row(id).upper, 1)
  await run(ops, 'propose', id, { ...coefficient, version: 'v2', upper: 2 })
  assert.equal(row(id).upper, 1)
  await release(id, 10, '8.0 – 20 kg')
  await run(ops, 'rollback', id, { ...change, rollbackFrom: 'v1', version: 'v3', upper: 77 })
  assert.equal(row(id).upper, 2)
  assert.equal(row(id).pending.upper, 1)
  await release(id, 10, '8.0 – 10 kg')
  assert.equal(row(id).rollbackFrom, 'v1')
  assert.equal(row(id).upper, 1)
  assert.equal(row(id).versions.length, 3)
  const company = (await read('demo01')).data.rules.find((r) => r.id === id)
  assert.equal(company.lower, 0.8)
  assert.equal(company.versions, undefined)
  assert.equal(company.sampleSource, undefined)
  await run(ops, 'propose', id, coefficient, 409)
  await run(ops, 'propose', id, { ...coefficient, version: 'v4' })
  await run(approver, 'reject', id, { note: '缺少样本说明' })
  assert.equal(row(id).version, 'v3')
  assert.equal(row(id).versions.at(-1).releaseState, '已退回')
  await run(ops, 'rollback', id, { ...change, rollbackFrom: 'v4', version: 'v5' }, 409)

  const limits = {
    ...change, name: '演示偏离分级', type: '动态偏离阈值', version: 'v1', status: '启用',
    scope: '各批次', inputs: '不确定度、风险、趋势', logic: '分级核查', basis: '模拟样本',
    warnPct: 10, reviewPct: 30, coverageFactor: 2, riskFactor: 0.9, trendFactor: 0.95,
  }
  await run(ops, 'propose', '', { ...limits, riskFactor: 0 }, 400)
  await run(ops, 'propose', '', { ...limits, trendFactor: 1.1 }, 400)
  await run(ops, 'propose', '', { ...limits, warnPct: 31 }, 400)
  await run(ops, 'propose', '', limits)
  await release(byName(limits.name).id, 20, '核查')
  const testName = '隔离模拟规则'
  await run('demo00', 'propose', '', { ...limits, name: testName })
  const test = byName(testName).id
  await run('demo00', 'approve', test, { note: '模拟越权自审' }, 403)
  await run(approver, 'approve', test, { note: '独立审批' })
  await run(ops, 'pilot', test, { sample: 15, note: '模拟' })
  await run(reviewer, 'evaluate', test, { verdict: '通过', note: '模拟评估' })
  await run(ops, 'publish', test, { note: '禁止并行启用两套阈值' }, 409)
  await run(ops, 'withdraw', test, { note: '保留原规则' })
  assert.equal(row(test).status, '待配置')

  const original = 'GZ-2612-001'
  const { name, type, unit, value, version } = row(original)
  await run(ops, 'propose', original, {
    ...change, name, type, unit, value: 97, status: '启用', version: '试点2',
    scope: '暂存点', inputs: '液位', logic: '达到阈值', basis: '模拟演示',
  })
  assert.equal(row(original).value, value)
  await release(original, 97, '达到触发条件')
  assert.equal(row(original).versions[0].version, version)
  assert.ok(state.data.logs.some((log) => log.target === id && log.action === '提请规则回滚'))
  const policy = state.matrix.find((r) => r.objectClass === '液态危险废物')
  await run(ops, 'publishMatrix', '', {
    ...policy, zone: '东部园区', level: '高风险', hours: 48, note: '核对分类矩阵独立发布权限',
  })
  const matrix = state.data.rules.find((r) => r.policy?.version === 'R' + state.version)
  await run(ops, 'propose', matrix.id, coefficient, 409)
  await run('demo03', 'propose', matrix.id, coefficient, 403)
  assert.deepEqual(row(matrix.id), matrix)
  console.log('Rule governance OK · reviewed releases, pilot, limits, version history, rollback, built-in and denied actions')
  if (process.argv.includes('--browser')) await checkBrowser(base, sessions, coefficient)
})
