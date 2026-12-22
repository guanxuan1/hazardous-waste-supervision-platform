// Read-only browser checks for the local Dongguan preview. Requires Playwright and Chrome.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const base = 'http://127.0.0.1:' + Number(process.env.WASTE_PORT || 18850) + '/ims/#'
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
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
    assert.equal(await page.locator('.topTools .dg-launch').getAttribute('href'), '#cockpit/screen')
    await page.goto(base + 'cockpit')
    const map = page.locator('.dg-board')
    await map.locator('.dg-dot').first().waitFor()
    await page.waitForFunction(() => document.querySelector('.dg-sheet img')?.naturalWidth === 1000)
    const sections = page.locator('.workspace-flow .fleet-shell')
    assert.equal(await sections.count(), 65)
    assert.deepEqual(
      await sections.evaluateAll((els) =>
        els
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
    await page.locator('.campus-draft polyline').first().waitFor({ state: 'attached' })
    assert.equal(await page.locator('.campus-site').count(), 47)
    assert.equal(await page.locator('.campus-destination').count(), 3)
    await page.locator('.campus-site').first().click()
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /周预测/)
    await page.keyboard.press('Escape')
    await page.goto(base + 'dispatch/PC-2612-085')
    const route = page.locator('.lg-map[data-trip="PC-2612-085"]')
    await route.waitFor()
    assert.ok(await route.locator('.lg-road').evaluate((line) => line.getTotalLength() > 0))
    await route.locator('[data-zoom="0.5"]').click()
    assert.match(await route.locator('.lg-plane').getAttribute('style'), /150%/)
    await page.goto(base + 'dispatch/PC-2612-086')
    const replay = page.locator('.lg-map[data-trip="PC-2612-086"]')
    await replay.waitFor()
    await replay.locator('input[type=range]').fill('37')
    assert.equal(await replay.locator('output').innerText(), '37%')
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
      '65 sections rendered, workbench and archive gallery, 50 markers, search, filters, dialogs, mobile, planning, replay and water balance OK',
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
