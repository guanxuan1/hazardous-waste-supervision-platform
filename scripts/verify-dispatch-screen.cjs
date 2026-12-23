// Browser checks for the bundled Dongguan dataset. No business command is submitted.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const port = Number(process.env.WASTE_PORT || 18850)
const root = 'http://127.0.0.1:' + port + '/ims/#'
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const failures = []
  const ui = (sel) => page.locator(sel)
  const clickText = (sel, text) => ui(sel).getByText(text, { exact: true }).click()
  const checkMode = (name) => clickText('.ds-modes', name)
  const close = () => page.getByLabel('关闭详情').click()
  const find = async (q) => {
    await page.getByLabel('搜索地图').fill(q)
    await page.getByLabel('搜索地图').press('Enter')
    await ui('.ds-details').waitFor()
  }
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.url() + ' ' + r.status())
  })
  page.on('request', (r) => {
    if (r.method() !== 'GET') failures.push(r.method() + ' ' + r.url())
  })
  page.setDefaultTimeout(8000)
  try {
    await page.goto(root + 'cockpit')
    await ui('.dg-board .dg-launch').click()
    await ui('.ds-screen').waitFor()
    assert.ok(page.url().endsWith('#cockpit/screen'))
    await page.waitForFunction(() => document.querySelector('.ds-base')?.naturalWidth === 1000)
    assert.equal(await ui('.ds-point').count(), 50)
    assert.equal(await ui('.ds-truck').count(), 4)
    assert.equal(await ui('.ds-liquid').count(), 2)
    assert.equal(await ui('.ds-kpis button').count(), 6)
    const flowCount = await ui('.dc-flows g').count()
    assert.ok(flowCount > 0)
    const totals = ui('.dc-ratio small')
    assert.deepEqual(await totals.allTextContents(), ['11 / 12', '203 / 213'])
    const chart = page.getByLabel('按申报日查看近七日任务和前七日同期任务')
    await chart.focus()
    await chart.press('End')
    assert.match(await chart.getAttribute('aria-valuetext'), /12-17.*18批.*16批/)
    await chart.press('ArrowLeft')
    assert.match(await chart.getAttribute('aria-valuetext'), /12-16.*4批.*16批/)
    await chart.blur()
    for (const [width, height] of [
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [3840, 2160],
      [1024, 768],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(150)
      const clipped = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.ds-main,.ds-header,.ds-center,.ds-modes,.ds-kpis,.ds-panel,.ds-panel-head,.ds-tools,.ds-map,.ds-tabs',
          ),
        ]
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.left < -0.5 ||
              r.right > innerWidth + 0.5 ||
              (innerWidth > 875 && r.bottom > innerHeight + 1) ||
              el.scrollWidth - el.clientWidth > 3
            )
          })
          .map((el) => [el.className, el.scrollWidth, el.clientWidth]),
      )
      assert.deepEqual(clipped, [], width + 'px: ' + JSON.stringify(clipped))
      if (width === 390) {
        await ui('.ds-point.red').first().click()
        await close()
      }
    }
    await page.setViewportSize({ width: 1920, height: 1080 })
    // All stages stay mounted and each queue scrolls without moving the map.
    assert.equal(await ui('.ds-lane').count(), 5)
    assert.equal(await ui('.ds-lane details').count(), 0)
    for (const lane of await ui('.ds-lane').all()) {
      assert.equal(
        await lane.locator('.ds-lane-items button').count(),
        Number(await lane.locator('b').innerText()),
      )
    }
    const before = await ui('.ds-map').boundingBox()
    const lastLane = ui('.ds-lane-items').last()
    await lastLane.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    assert.ok(await lastLane.evaluate((el) => el.scrollTop > 0))
    assert.equal(
      await ui('.ds-lane-items')
        .first()
        .evaluate((el) => el.scrollTop),
      0,
    )
    assert.deepEqual(await ui('.ds-map').boundingBox(), before)
    await page.getByLabel('切换表格').click()
    await page.getByLabel('搜索收运任务').fill('PC-2612-086')
    assert.equal(await ui('.ds-mini-table tbody tr').count(), 1)
    await ui('.ds-mini-table tbody button').click()
    await clickText('.ds-work-foot', '查看回单')
    await ui('.ds-inline').waitFor()
    await page.getByLabel('关闭办理面板').click()
    await close()
    await page.getByLabel('重置任务筛选').click()
    await ui('.dc-ratio').first().click()
    await page.getByLabel('搜索车队').fill('PC-2612-085')
    assert.equal(await ui('.ds-vehicle').count(), 1)
    assert.match(await ui('.ds-vehicle').innerText(), /T0002/)
    await clickText('.ds-fleet', '执行中')
    await ui('.ds-forecast-link').click()
    await ui('.ds-forecast-row').first().click()
    await clickText('.ds-work-foot', '测算明细')
    assert.match(await ui('.ds-inline').innerText(), /签收样本/)
    await page.getByLabel('关闭办理面板').click()
    await close()
    assert.ok(page.url().endsWith('#cockpit/screen'))
    await page.getByLabel('全屏显示').click()
    await page.waitForFunction(() => document.fullscreenElement?.classList.contains('ds-screen'))
    await page.getByLabel('退出全屏').click()
    await page.waitForFunction(() => !document.fullscreenElement)
    await page.getByLabel('只看地图').click()
    assert.equal(await ui('.ds-left').count(), 0)
    await page.getByLabel('显示面板').click()
    await checkMode('综合态势')
    await ui('.ds-layer button').click()
    await page.getByLabel('当日任务流向').uncheck()
    assert.equal(await ui('.dc-flows').count(), 0)
    await page.getByLabel('当日任务流向').check()
    assert.equal(await ui('.dc-flows g').count(), flowCount)
    await page.getByLabel('产废企业', { exact: true }).uncheck()
    assert.equal(await ui('.ds-point').count(), 3)
    await page.getByLabel('产废企业', { exact: true }).check()
    await ui('.ds-layer button').click()
    const initial = await ui('.ds-world').boundingBox()
    await page.getByLabel('放大地图').click()
    assert.ok((await ui('.ds-world').boundingBox()).width > initial.width)
    assert.equal(await ui('.dc-flows').count(), 0)
    await page.getByLabel('地图复位').click()
    await page.getByLabel('选择园区').selectOption('北部园区')
    assert.ok((await ui('.ds-point').count()) < 50)
    assert.ok((await ui('.dc-flows g').count()) < flowCount)
    const signedCount = parseInt(await totals.last().innerText(), 10)
    await ui('.dc-ratio').last().click()
    assert.equal(await ui('.dc-ratio').count(), 0)
    assert.equal(await page.getByLabel('任务状态', { exact: true }).inputValue(), '全部已签收')
    assert.equal(await ui('.ds-mass').count(), signedCount)
    await clickText('.ds-tools', '重置')
    await find('粤S·T0002')
    await page.getByLabel('预览车辆位置').fill('70')
    assert.match(await ui('.ds-details').innerText(), /模拟进度 70%/)
    await close()
    await find('PC-2612-086')
    await page.getByText('播放轨迹', { exact: true }).click()
    await page.waitForFunction(
      () => Number(document.querySelector('.ds-details input[type=range]')?.value) > 0,
    )
    await page.getByText('暂停轨迹', { exact: true }).click()
    assert.equal(await ui('.ds-truck').count(), 1)
    await page.getByText('结束回放').click()
    await find('PC-2612-082')
    assert.match(await ui('.ds-record.chosen').first().innerText(), /PC-2612-082/)
    await close()
    await checkMode('收运路线')
    await page
      .getByText(/88.6 km/)
      .first()
      .waitFor()
    await clickText('.ds-strategy', '时间优先')
    await page
      .getByText(/92.7 km/)
      .first()
      .waitFor()
    assert.equal(await ui('.ds-paths g.gold').count(), 3)
    assert.equal(await page.getByLabel('任务范围').inputValue(), '任务看板')
    await clickText('.ds-tools', '园区沙盘')
    await ui('.ds-car-plan').first().waitFor()
    assert.equal(await ui('.ds-plan-strip article').count(), 6)
    await clickText('.ds-fleet', '清空')
    assert.equal(await ui('.ds-paths g.gold').count(), 0)
    await page.getByLabel('勾选 PC-2612-082').check()
    await clickText('.ds-fleet', '全选')
    await ui('.ds-plan-strip article button').first().click()
    await ui('.ds-work').getByText('调度沙盘 · 选择拼车任务', { exact: false }).click()
    await ui('.ds-car-plan').first().waitFor()
    assert.match(await ui('.ds-work-summary').innerText(), /已选 1 批/)
    assert.equal(await ui('.ds-work-foot .ds-run').count(), 0)
    assert.equal(await ui('.ds-plan-strip article').count(), 1)
    assert.equal(await ui('.ds-water,.ds-risk,.ds-forecast').count(), 0)
    for (const mode of ['风险预警', '综合态势', '点位负荷', '废水转移', '设备监测', '收运路线']) {
      await checkMode(mode)
      assert.equal(await page.getByLabel('任务范围').inputValue(), '园区调度沙盘')
      assert.equal(await ui('.ds-plan-strip article').count(), 1)
      assert.equal(await ui('.ds-pickrow :checked').count(), 1)
    }
    await page.getByLabel('返回总览').click()
    assert.equal(await page.getByLabel('任务范围').inputValue(), '任务看板')
    assert.match(await ui('.ds-modes [aria-pressed=true]').innerText(), /收运路线/)
    await checkMode('风险预警')
    await ui('.ds-severity .red').click()
    assert.equal(await ui('.ds-case').count(), 1)
    await ui('.ds-case').first().click()
    assert.match(await ui('.ds-details').innerText(), /液位超限/)
    await close()
    await checkMode('点位负荷')
    await clickText('.ds-strategy', '周预测')
    assert.ok((await ui('.ds-point.cyan').count()) > 30)
    await checkMode('废水转移')
    await page.getByLabel('选择水量月份').selectOption('2026-11')
    assert.match(await ui('.ds-water').innerText(), /184.8/)
    assert.equal(await ui('.ds-liquid').count(), 1)
    await ui('.ds-liquid').click()
    assert.match(await ui('.ds-record.chosen').innerText(), /量差 0.2 吨/)
    await close()
    await checkMode('设备监测')
    assert.equal(await ui('.ds-point.red').count(), 1)
    await ui('.ds-point.red').click()
    assert.match(await ui('.ds-details').innerText(), /离线/)
    await close()
    await find('YW-2612-004')
    assert.match(await ui('.ds-record.chosen').innerText(), /YW-2612-004/)
    await close()
    await page.getByLabel('自动轮播').click()
    await page.waitForFunction(
      () => document.querySelector('.ds-modes button[aria-pressed=true]')?.textContent.includes('收运路线'),
      null,
      { timeout: 15500 },
    )
    await page.getByLabel('暂停轮播').click()
    const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/state'))
    await page.getByLabel('刷新数据').click()
    assert.equal((await response).status(), 200)
    await page.getByLabel('返回综合驾驶舱').click()
    await ui('.dg-board').waitFor()
    assert.deepEqual(failures, [])
    console.log(
      'Dispatch screen OK: six viewport sizes, task board, fleet, receipt, forecasting, read-only plan selection, fullscreen, layers, search, vehicles, routing model, risk, forecast, water, devices, tour, refresh and return',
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
