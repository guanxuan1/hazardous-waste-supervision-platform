// Read-only browser checks against the initial local Dongguan snapshot.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const base = 'http://127.0.0.1:' + Number(process.env.WASTE_PORT || 18850) + '/ims/#'
async function main() {
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1536, height: 912 }, reducedMotion: 'reduce' })
  const failures = []
  page.setDefaultTimeout(6500)
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.status() + ' ' + r.url())
  })
  page.on('request', (r) => {
    if (r.method() !== 'GET' || !r.url().startsWith('http://127.0.0.1:'))
      failures.push(r.method() + ' ' + r.url())
  })
  const el = (selector) => page.locator(selector).first()
  const tip = el('.dg-vehicle-card')
  async function checkCard(target, plate) {
    await target.hover()
    await tip.waitFor()
    const text = await tip.innerText()
    assert.ok(text.includes(plate), text)
    assert.match(text, /驾驶员/)
    assert.match(text, /核载/)
    assert.match(text, /预约/)
    assert.match(text, /PC-2612-|YW-2612-/)
    const rect = await tip.boundingBox()
    const { width, height } = page.viewportSize()
    assert.ok(
      rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1,
    )
    return text
  }
  async function clear() {
    await page.mouse.move(5, 5)
    await tip.waitFor({ state: 'hidden' })
  }
  async function detail(selector, minZoom) {
    await page.waitForFunction(
      ([selector, minZoom]) => {
        const c = document.querySelector(selector + ' canvas.dg-detail')
        return (
          c &&
          !c.hidden &&
          Number(c.dataset.zoom) >= minZoom &&
          Number(c.dataset.roads) > 0 &&
          Number(c.dataset.places) > 0
        )
      },
      [selector, minZoom],
    )
  }
  try {
    await require('./fixtures/sign-in.cjs')(page, base)
    await page.goto(base + 'cockpit/screen')
    const truck = el('.ds-truck')
    await truck.waitFor()
    for (const t of await page.locator('.ds-truck').all()) {
      const label = t.locator('[data-plate]')
      const plate = await label.innerText()
      const info = await checkCard(label, plate)
      if (plate === '粤S·T0002') {
        for (const part of [
          '李明',
          'PC-2612-085',
          'LD-2612-085',
          '废有机溶剂',
          '知桐电子科技',
          '北部处理中心',
          '3.2 吨',
          '路线偏离',
        ])
          assert.ok(info.includes(part), part)
      }
      await clear()
      await checkCard(t, plate)
      await clear()
    }
    await checkCard(el('.ds-liquid'), '收水联单')
    await clear()
    await el('.dw-capacity .dw-line').click()
    await el('.ds-fleet').getByText('执行中', { exact: true }).click()
    await checkCard(el('.ds-trip'), '粤S·T0002')
    await page.keyboard.press('Escape')
    await tip.waitFor({ state: 'hidden' })
    await page.getByLabel('返回总览').click()
    await page.getByLabel('全屏显示').click()
    await page.waitForFunction(() => document.fullscreenElement)
    await checkCard(truck, '粤S·T0002')
    assert.ok(await tip.evaluate((e) => document.fullscreenElement.contains(e)))
    await clear()
    await page.getByLabel('退出全屏').click()
    await page.waitForFunction(() => !document.fullscreenElement)
    const pos = await truck.boundingBox()
    await page.mouse.move(pos.x + pos.width / 2, pos.y + pos.height / 2)
    for (let i = 1; i <= 21; i++) {
      await page.mouse.wheel(0, -120)
      await page.waitForTimeout(70)
      if (i === 2) await detail('.ds-map', 1.45)
      if (i === 10) await detail('.ds-map', 7)
    }
    await page.waitForFunction(() => Number(document.querySelector('.ds-map canvas').dataset.zoom) === 64)
    await clear()
    await checkCard(truck.locator('[data-plate]'), '粤S·T0002')
    await truck.click()
    await el('.ds-details').waitFor()
    await page.getByLabel('预览车辆位置').fill('70')
    await page.getByLabel('地图复位').click()
    await checkCard(truck, '粤S·T0002')
    assert.match(await tip.innerText(), /70%/)
    await clear()
    await page.getByLabel('关闭详情').click()
    await page.keyboard.press('Tab')
    await truck.focus()
    await tip.waitFor()
    await page.keyboard.press('Escape')
    await tip.waitFor({ state: 'hidden' })
    for (const [view, marker, stage, zoom] of [
      ['routes', '.ds-truck'],
      ['dispatch/PC-2612-085', '.ds-truck', '.ds-map', '.ds-zoom'],
      ['cockpit', '.dg-car', '.dg-stage', '.dg-zoom'],
    ]) {
      await page.goto(base + view)
      await page.waitForTimeout(450)
      await checkCard(el(marker), '粤S·T0002')
      await clear()
      if (zoom) {
        for (let i = 0; i < 6; i++) await el(zoom + ' button').click()
        await detail(stage, 11)
        await page
          .locator(zoom + ' button')
          .nth(2)
          .click()
        await el(stage + ' canvas').waitFor({ state: 'hidden' })
      }
    }
    assert.deepEqual(failures, [])
    console.log(
      'Detail map OK: local streets, 64x, screen, legacy links and cockpit, vehicle and water cards, keyboard, fullscreen, playback and click-through',
    )
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
