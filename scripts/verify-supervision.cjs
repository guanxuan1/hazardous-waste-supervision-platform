// Read-only checks for the initial Dongguan demo. Uses playwright-core with an installed Edge or Chrome.
const assert = require('node:assert/strict')
const { readFile } = require('node:fs/promises')
const { chromium } = require('playwright-core')

async function verify() {
  const base = 'http://127.0.0.1:' + Number(process.env.WASTE_PORT || 18851) + '/ims/#'
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' })
    await require('./fixtures/sign-in.cjs')(page, base)
    page.setDefaultTimeout(12000)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('response', (res) => {
      if (res.status() >= 400) errors.push(res.status() + ' ' + res.url())
    })
    const section = (name) => page.locator('[data-page="' + name + '"]')
    const count = (area, n) =>
      area
        .locator('.pager > small')
        .filter({ hasText: new RegExp('^共 ' + n + ' 条$') })
        .waitFor()
    await page.goto(base + 'supervision')
    const overview = section('supervision')
    await count(overview, 10)
    assert.deepEqual(await overview.locator('.kpi strong').allTextContents(), ['9', '1', '1', '1'])

    const flow = overview.locator('.vf-flow')
    const summary = flow.locator('.vf-summary')
    const rules = overview.locator('.vf-rules')
    const steps = flow.locator('button[data-step]')
    const order = ['theory', 'cross', 'variance', 'anomalies', 'alerts']
    assert.deepEqual(await steps.evaluateAll((nodes) => nodes.map((node) => node.dataset.step)), order)
    const firstBatch = await flow.innerText()
    assert.match(await summary.innerText(), /PC-2612-086/)
    for (const value of [/10\.00%/, /复核中/]) assert.match(firstBatch, value)
    await steps.nth(2).hover()
    await steps.nth(2).locator('[role="tooltip"]').waitFor()
    for (const step of order) {
      await flow.locator('button[data-step="' + step + '"]').click()
      await overview
        .locator('.vf-rules[data-active="' + step + '"] .vf-rule')
        .first()
        .waitFor()
      if (step === 'anomalies') {
        assert.match(await rules.innerText(), /35%/)
        await rules
          .locator('button')
          .filter({ hasText: /申报线索\s*18\s*批/ })
          .click()
        const matches = page.locator('dialog[open]')
        await matches.waitFor()
        assert.match(await matches.innerText(), /PC-\d+-\d+/)
        await matches.getByText('查看流程').first().click()
        await matches.waitFor({ state: 'hidden' })
        assert.match(await summary.innerText(), /PC-2612-176/)
        assert.match(await flow.innerText(), /230\.8%/)
        assert.equal(await flow.locator('.vf-ticket').isVisible(), false)
      }
    }
    const choose = flow.locator('.vf-choose')
    const picker = page.locator('dialog[open] .vf-picker')
    const search = picker.locator('.vf-search')
    const rows = picker.locator('button[data-batch]:visible')
    await choose.click()
    await picker.locator('[data-group="waiting"]').click()
    assert.deepEqual((await rows.evaluateAll((buttons) => buttons.map((b) => b.dataset.batch))).sort(), [
      'PC-2612-084',
      'PC-2612-085',
    ])
    assert.match(await summary.innerText(), /PC-2612-176/)
    await page.keyboard.press('Escape')
    await picker.waitFor({ state: 'hidden' })
    assert.match(await summary.innerText(), /PC-2612-176/)

    await choose.click()
    await picker.locator('[data-group="all"]').click()
    await search.fill('未匹配批次')
    await picker.locator('.vf-empty').waitFor()
    assert.equal(await rows.count(), 0)
    await search.fill('PC-2612-085')
    const target = picker.locator('[data-batch="PC-2612-085"]')
    await target.waitFor()
    assert.equal(await rows.count(), 1)
    assert.match(await summary.innerText(), /PC-2612-176/)
    await target.click()
    await picker.waitFor({ state: 'hidden' })
    assert.match(await summary.innerText(), /PC-2612-085/)
    assert.match(await flow.innerText(), /待签收/)
    await flow.locator('.vf-recent button[data-recent="PC-2612-086"]').click()
    assert.match(await summary.innerText(), /PC-2612-086/)
    assert.match(await flow.innerText(), /10\.00%/)

    const cell = overview.locator('[data-pick-level="高风险"][data-pick-zone="东部园区"]')
    await cell.press('Enter')
    await count(overview, 1)
    const select = (key) => overview.locator('[data-filter="' + key + '"]')
    assert.equal(await select('zone').inputValue(), '东部园区')
    assert.equal(await select('level').inputValue(), '高风险')
    await overview.locator('.sv-ticket').click()
    const detail = page.locator('dialog[open] .sv-detail')
    assert.match(await detail.innerText(), /CD-2612-001/)
    await page.keyboard.press('Escape')
    await detail.waitFor({ state: 'hidden' })
    await overview.locator('[data-pick-status="待补证"]').click()
    await count(overview, 0)
    await select('status').selectOption('待核查')
    await overview.locator('[data-view="table"]').click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      overview.getByRole('button', { name: '导出' }).click(),
    ])
    const csv = (await readFile(await download.path(), 'utf8')).trim().split(/\r?\n/)
    assert.equal(csv.length, 2)
    assert.match(csv[1], /GD-2612-039/)
    await overview.getByRole('button', { name: '重置' }).click()
    await count(overview, 10)
    assert.equal(await overview.locator('.sv-insights [aria-pressed=true]').count(), 0)

    await overview.locator('[href="#variance/gap"]').click()
    const variance = section('variance')
    await count(variance, 1)
    const mismatch = variance.locator('tbody tr').filter({ hasText: 'PC-2612-086' })
    assert.equal(await mismatch.locator('[data-label="交签偏差率"]').innerText(), '10.00%')
    await variance.locator('[data-result="交接签收偏差"]').click()
    await count(variance, 205)
    await variance.locator('.more-filters summary').click()
    await variance.locator('[data-filter="zone"]').selectOption('西部园区')
    await variance.locator('input[type=search]').fill('PC-2612-086')
    await count(variance, 1)
    assert.equal(await variance.locator('[data-result="交接签收偏差"] small').innerText(), '100.0%')
    await variance.getByRole('button', { name: '重置' }).click()
    await count(variance, 205)

    await page.setViewportSize({ width: 390, height: 900 })
    await page.goto(base + 'anomalies')
    const ai = section('anomalies')
    await count(ai, 226)
    assert.deepEqual(await ai.locator('.measure-summary b').allTextContents(), [
      '226 批',
      '1 批',
      '18 批',
      '29 批',
      '178 批',
    ])
    await ai.locator('[data-result="样本不足"]').click()
    await count(ai, 29)
    const samples = ai.locator('tbody tr')
    await samples.first().waitFor()
    for (const row of await samples.all()) {
      assert.equal(await row.locator('[data-label="核对结果"]').innerText(), '样本不足')
      assert.equal(await row.locator('[data-label="相对距离"]').innerText(), '—')
      assert.ok(Number(await row.locator('[data-label="历史样本"]').innerText()) < 3)
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
    assert.deepEqual(errors, [])
    console.log('Supervision flow, rules, overview, CSV, variance and anomaly filters OK')
  } finally {
    await browser.close()
  }
}
verify().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
