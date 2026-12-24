// Read-only browser checks for the local Dongguan preview. Requires Playwright and Chrome.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const base = 'http://127.0.0.1:' + Number(process.env.WASTE_PORT || 18850) + '/ims/#'
async function main() {
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
  const failures = []
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 970 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => failures.push(e.message))
    page.on('response', (r) => {
      if (r.status() >= 400) failures.push([r.status(), r.url()])
    })
    await page.goto(base)
    await page.locator('.workbench').waitFor()
    await page.goto(base + 'registry')
    await page.locator('.archive-gallery').waitFor()
    assert.equal(await page.locator('.archive-slide').count(), 10)
    assert.equal(
      await page.locator('.moduleNav a[href="#cockpit/screen"]').getAttribute('href'),
      '#cockpit/screen',
    )
    await page.goto(base + 'cockpit')
    const map = page.locator('.dg-board')
    await map.locator('.dg-dot').first().waitFor()
    await page.waitForFunction(() => document.querySelector('.dg-sheet img')?.naturalWidth === 1000)
    const sections = page.locator('.workspace-flow .fleet-shell')
    assert.equal(await sections.count(), 57)
    // React Activity suspends effects on hidden analysis pages. Check each one while visible.
    const analyses = await sections.evaluateAll((els) =>
      els.filter((el) => el.dataset.feature === 'analysis').map((el) => el.dataset.page),
    )
    for (const id of analyses) {
      await page.goto(base + id)
      const view = page.locator(`.fleet-shell[data-page="${id}"]:not([hidden]) .workspace`)
      await view.filter({ hasText: /\S/ }).waitFor()
      assert.doesNotMatch(await view.innerText(), /页面加载失败/, id)
    }
    await page.goto(base + 'cockpit')
    await map.locator('.dg-dot').first().waitFor()
    assert.deepEqual(
      await sections.evaluateAll((els) =>
        els
          .filter((el) => el.dataset.feature !== 'analysis')
          .filter(
            (el) =>
              !el.querySelector('.workspace')?.innerText.trim() || el.innerText.includes('页面加载失败'),
          )
          .map((el) => el.dataset.page),
      ),
      [],
    )
    assert.equal(await map.locator('.dg-dot').count(), 50)
    assert.equal(await map.locator('.dg-car').count(), 2)
    await map.locator('[type=checkbox]').uncheck()
    assert.equal(await map.locator('.dg-car').count(), 0)
    await map.locator('input[type=search]').fill('虎门镇')
    assert.equal(await map.locator('.dg-dot').count(), 2)
    await map.locator('.dg-dot').last().click()
    assert.match(await map.locator('article').innerText(), /虎门镇/)
    await map.locator('.dg-zoom button').first().click()
    assert.match(await map.locator('.dg-sheet').getAttribute('style'), /150%/)
    await map.getByText('查看档案', { exact: false }).click()
    const dialog = page.locator('dialog[open]').last()
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /虎门镇/)
    await page.keyboard.press('Escape')
    await map.locator('.dg-count button').click()
    await map.locator('select').selectOption('处置单位')
    assert.equal(await map.locator('.dg-dot').count(), 3)
    await map.locator('select').selectOption('有预警')
    assert.equal(await map.locator('.dg-dot').count(), 8)
    await map.locator('input[type=search]').fill('不存在的单位')
    assert.equal(await map.locator('.dg-dot').count(), 0)
    await map.locator('.dg-count button').click()
    await map.getByText('预警详情', { exact: false }).click()
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(300)
    assert.ok(
      await map.evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1 && document.body.scrollWidth <= innerWidth,
      ),
    )
    await map.locator('select').selectOption('产废企业')
    assert.equal(await map.locator('.dg-dot').count(), 47)
    await page.setViewportSize({ width: 1440, height: 970 })
    await page.goto(base + 'campus')
    await page.locator('.pc-route:not(.pc-faint) polyline').first().waitFor({ state: 'attached' })
    assert.equal(await page.locator('.ds-point:not(.is-center)').count(), 6)
    assert.equal(await page.locator('.pc-pool input:checked').count(), 6)
    assert.equal(await page.locator('.ds-point.is-center').count(), 3)
    assert.equal(await page.locator('.pc-point-label:visible').count(), 1)
    assert.equal(await page.locator('.pc-plan').count(), 3)
    assert.equal(await page.locator('.ds-risk,.ds-water,.dw-tray,.dw-alert,.dw-stages').count(), 0)
    await page.getByText('图层开关', { exact: true }).click()
    assert.deepEqual(await page.locator('.ds-options label').allTextContents(), [
      '任务点',
      '车辆',
      '处置点',
      '规划路线',
      '时间窗口',
      '路线约束',
    ])
    await page.getByLabel('任务点', { exact: true }).uncheck()
    assert.equal(await page.locator('.ds-point:not(.is-center)').count(), 0)
    await page.getByLabel('规划路线', { exact: true }).uncheck()
    assert.equal(await page.locator('.pc-route').count(), 0)
    await page.getByLabel('路线约束', { exact: true }).check()
    assert.match(await page.locator('.pc-road-warning').innerText(), /模拟|待接入/)
    await page.goto(base + 'dispatch/PC-2612-085')
    await page.locator('.ds-work .chosen').getByText('PC-2612-085', { exact: true }).waitFor()
    const route = page.locator('.ds-paths .highlighted polyline').first()
    assert.ok(await route.evaluate((line) => line.getTotalLength() > 0))
    await page.getByLabel('放大地图').click()
    await page.locator('.ds-map canvas[data-zoom="1.50"]').waitFor()
    await page.goto(base + 'dispatch/PC-2612-086')
    await page.locator('.ds-work .chosen').getByText('PC-2612-086', { exact: true }).waitFor()
    await page.getByLabel('预览车辆位置').fill('37')
    await page.getByText('模拟进度 37%').waitFor()
    await page.goto(base + 'balance/2026-11')
    const gap = page.getByText('本月接收有量差 1 单')
    await gap.click()
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /0\.2(0+)? 吨/)
    await page.keyboard.press('Escape')
    await page.goto(base + 'balance/2026-12')
    await page.getByText('本月收运待接收 2 单').waitFor()
    assert.equal(await page.getByText('页面加载失败，请刷新重试。').count(), 0)
    assert.deepEqual(failures, [])
    console.log(
      '57 workspace sections and dispatch screen rendered, workbench and archive gallery, 50 markers, search, filters, dialogs, mobile, planning, replay and water balance OK',
    )
  } finally {
    if (failures.length) console.error(failures)
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
