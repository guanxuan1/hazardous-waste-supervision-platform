// Run against an initial local Dongguan instance with Chrome and Playwright.
// Only isolated browser profiles are modified. All server requests are read-only.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const url = 'http://127.0.0.1:' + Number(process.env.WASTE_PORT || 18850) + '/ims/#cockpit/screen'
const names = ['车辆调度', '废水转移', '风险工单', '收运分析']
const selectors = ['.ds-fleet', '.ds-water', '.ds-risk', '.ds-forecast']

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 2560, height: 1389 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(5000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    page.on('request', (r) => {
      if (r.method() !== 'GET') errors.push(r.method() + ' ' + r.url())
    })
    const ui = (selector) => page.locator(selector)
    const byName = (name) => page.getByRole('button', { name, exact: true })
    const trigger = byName('模块设置')
    const switchFor = (name) => page.getByRole('switch', { name, exact: true })
    const menu = ui('.ds-module-menu')
    const check = async (mask) => {
      const result = await page.evaluate((selectors) => {
        const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect()
        const left = rect('.ds-left'),
          right = rect('.ds-right'),
          map = rect('.ds-center'),
          main = rect('.ds-main')
        const panels = selectors.map((sel) => rect(sel)?.height || 0)
        const popup = rect('.ds-module-menu')
        return {
          mask: panels.reduce((n, v, i) => n + (v ? 1 << i : 0), 0),
          left: left?.height || 0,
          right: right?.height || 0,
          panels,
          main: main.width,
          map: map.width,
          clipped: [
            ...document.querySelectorAll(
              '.ds-header,.ds-main,.ds-panel-head,.ds-panel-head h2,.ds-module-menu',
            ),
          ]
            .filter(
              (e) => e.scrollWidth > e.clientWidth + 2 || e.getBoundingClientRect().right > innerWidth + 1,
            )
            .map((e) => e.className),
          bounds: !popup || (popup.left >= 0 && popup.bottom <= innerHeight),
          buttons: [...document.querySelectorAll('.ds-module-row')].map((e) => e.ariaChecked === 'true'),
          scroll: document.querySelector('.ds-screen').scrollHeight,
        }
      }, selectors)
      assert.equal(result.mask, mask)
      assert.equal(!!result.left, !!(mask & 3))
      assert.equal(!!result.right, !!(mask & 12))
      assert.ok(result.bounds)
      assert.deepEqual(result.clipped, [])
      if (result.buttons.length)
        assert.deepEqual(
          result.buttons,
          names.map((_, i) => !!(mask & (1 << i))),
        )
      for (const [height, start] of [
        [result.left, 0],
        [result.right, 2],
      ]) {
        const active = result.panels.slice(start, start + 2).filter(Boolean)
        if (active.length === 1) assert.ok(Math.abs(active[0] - height) < 2)
      }
      if (!mask) {
        assert.ok(result.map >= result.main - 52)
        assert.ok(result.scroll <= page.viewportSize().height + 2)
      }
      assert.equal(await ui('.ds-kpis > button').count(), 6)
      return result.map
    }
    await page.goto(url)
    await trigger.waitFor()
    const original = await check(15)
    await trigger.click()
    for (let i = 0; i < 16; i++) {
      const mask = 15 ^ (i ^ (i >> 1))
      if (i) await switchFor(names[Math.log2(i & -i)]).click()
      const width = await check(mask)
      if (!(mask & 3) || !(mask & 12)) assert.ok(width > original)
    }
    await byName('全部显示').click()
    await byName('收起左栏').click()
    await check(12)
    await byName('展开左栏').click()
    await byName('收起右栏').click()
    await check(3)
    await byName('展开右栏').click()
    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate((e) => e === document.activeElement))
    await byName('放大地图').click()
    await ui('.dg-detail[data-zoom="1.50"]').waitFor()
    for (const name of names) await byName('隐藏' + name).click()
    await check(0)
    await ui('.dg-detail[data-zoom="1.50"]').waitFor()
    assert.equal(await ui('.ds-truck').count(), 4)
    await byName('地图复位').click()
    await ui('.ds-truck').first().click()
    await ui('.ds-details').waitFor()
    await byName('关闭详情').click()
    await check(0)
    await trigger.click()
    await switchFor('车辆调度').click()
    await switchFor('收运分析').click()
    await byName('关闭模块设置').click()
    await check(9)
    await byName('只看地图').click()
    assert.equal(await ui('.ds-main aside').count(), 0)
    await byName('显示面板').click()
    await check(9)
    await ui('.ds-tools').getByText('重置').click()
    await check(9)
    await page.reload()
    await trigger.waitFor()
    await check(9)
    await byName('全屏显示').click()
    await page.waitForFunction(() => document.fullscreenElement)
    await trigger.click()
    await byName('全部隐藏').click()
    await check(0)
    await byName('全部显示').click()
    await check(15)
    await trigger.click()
    await byName('退出全屏').click()
    await page.waitForFunction(() => !document.fullscreenElement)
    for (const [width, height] of [
      [1366, 768],
      [1024, 768],
      [768, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      await trigger.click()
      await byName('全部隐藏').click()
      await check(0)
      await switchFor('风险工单').click()
      await check(4)
      await byName('全部显示').click()
      await check(15)
      await ui('.ds-title').click()
      await menu.waitFor({ state: 'hidden' })
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await ui('.ds-modes').getByText('点位负荷').click()
    await byName('隐藏点位负荷').click()
    await check(7)
    await trigger.click()
    await switchFor('点位负荷').click()
    await trigger.click()
    await ui('.ds-load').first().waitFor()
    await ui('.ds-modes').getByText('设备监测').click()
    await byName('隐藏设备监测').click()
    await check(7)
    await trigger.click()
    await switchFor('设备监测').click()
    await check(15)
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new Error('storage blocked')
        },
      })
    })
    await page.reload()
    await trigger.waitFor()
    await byName('隐藏车辆调度').click()
    await check(14)
    assert.deepEqual(errors, [])
    console.log(
      'Screen modules OK: 16 layouts, side controls, restore, details, pure map, zoom, fullscreen, mobile and blocked storage',
    )
  } finally {
    await browser.close()
  }
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
