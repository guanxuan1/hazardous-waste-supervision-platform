// Use an isolated Dongguan demo after completing preflight for its pending batches.
// The signed-in administrator can confirm a valid plan. This check never submits it.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const port = Number(process.env.WASTE_PORT || 18850)
const root = 'http://127.0.0.1:' + port + '/ims/#'
async function main() {
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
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
    await require('./fixtures/sign-in.cjs')(page, root)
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
    const state = (await (await page.request.get('http://127.0.0.1:' + port + '/api/v1/state')).json()).data
    const tasks = state.data.batches.filter((b) =>
      ['已批准', '待派车', '已派车', '在途', '已签收', '已处置'].includes(b.status),
    )
    const stageRows = (stage) => tasks.filter((r) => r.status === stage)
    const center = (name) => ui('.dw-spaces').getByText(name, { exact: false }).first().click()
    const dashboard = async () => {
      await center('调度驾驶舱')
      await ui('.dw-stages').waitFor()
    }
    assert.match(await ui('.dw-capacity').innerText(), /11 \/ 12/)
    assert.equal(await ui('.ds-map .ds-kpis,.dw-drawer').count(), 0)
    assert.equal(await ui('.dw-options button').count(), 7)
    assert.equal(await ui('.dw-plot div').count(), 14)
    const chart = page.getByLabel('按申报日查看计划与实际交接重量')
    await chart.focus()
    await chart.press('End')
    assert.match(await chart.getAttribute('aria-valuetext'), /12-17.*18 批.*实际.*计划/)
    await chart.press('ArrowLeft')
    assert.match(await chart.getAttribute('aria-valuetext'), /12-16.*4 批/)
    await chart.blur()
    await clickText('.dw-trend', '近 7 日')
    assert.equal(await ui('.dw-plot div').count(), 7)
    const recent = tasks.filter(
      (b) => b.status !== '已批准' && Date.parse(state.today) - Date.parse(b.date) < 7 * 86400000,
    )
    const actual = recent.reduce((sum, b) => sum + Math.round((b.handover || 0) * 1000), 0) / 1000
    assert.equal(await ui('.dw-trend .dw-pairs b').first().innerText(), actual + ' 吨')
    for (const [width, height] of [
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [3840, 2160],
      [1024, 768],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      // The map's ResizeObserver updates its projection after the layout changes.
      await page.waitForFunction(() => {
        const map = document.querySelector('.ds-map')
        const world = map?.querySelector('.ds-world')
        return (
          world?.offsetWidth > 0 &&
          Math.abs(world.offsetWidth + 2 * world.offsetLeft - map.clientWidth) <= 2 &&
          Math.abs(world.offsetHeight + 2 * world.offsetTop - map.clientHeight) <= 2
        )
      })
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
    const box = await ui('.ds-map').boundingBox()
    assert.ok((await ui('.dw-stages').boundingBox()).y >= box.y + box.height)
    assert.equal(await ui('.dw-stages button').count(), 5)
    for (const stage of ['已批准', '待派车', '已派车', '在途', '已签收']) {
      const target = ui('.dw-stages [data-stage="' + stage + '"]')
      const rows = stageRows(stage)
      assert.equal(Number(await target.locator('b').innerText()), rows.length)
      const tons = rows.reduce((sum, r) => sum + Math.round(r.amount * 1000), 0) / 1000
      assert.ok((await target.innerText()).includes(tons + ' 吨'))
      await target.click()
      assert.equal(await page.getByLabel('任务状态', { exact: true }).inputValue(), stage)
      assert.deepEqual((await ui('.tc-id').allTextContents()).sort(), rows.map((r) => r.id).sort())
      await dashboard()
    }
    await clickText('.dw-todo .dw-options', '待派车')
    assert.equal(await ui('.dw-ticket').count(), stageRows('待派车').length)
    const ticket = ui('.dw-ticket').last()
    const id = await ticket.locator('b').first().innerText()
    await ticket.click()
    assert.equal(await ui('.tc-detail h2').innerText(), id)
    assert.equal(await ui('.tc-table tr[data-selected=true] .tc-id').innerText(), id)
    assert.equal(await ui('.ds-kpis .dw-stat').count(), 6)
    await clickText('.tc-action', '查看方案')
    await ui('.pc-route').first().waitFor({ state: 'attached' })
    assert.deepEqual(await ui('.pc-pool input:checked').evaluateAll((els) => els.map((el) => el.ariaLabel)), [
      id,
    ])
    await page.getByLabel('返回上一级').click()
    assert.equal(await ui('.tc-detail h2').innerText(), id)
    await clickText('.tc-footer', '操作日志')
    assert.match(await ui('.tc-audit').innerText(), /收运预约/)
    await clickText('.tc-tabs', '关联信息')
    assert.match(await ui('.tc-related').innerText(), /历史收运/)
    await ui('.ds-kpis button').first().click()
    await page.getByLabel('每页条数').selectOption('10')
    assert.equal(await ui('.tc-id').count(), 10)
    const first = await ui('.tc-id').first().innerText()
    await page.getByLabel('下一页').click()
    assert.notEqual(await ui('.tc-id').first().innerText(), first)
    await ui('.ds-kpis button').nth(2).click()
    for (const row of stageRows('待派车').slice(0, 2)) await page.getByLabel('勾选 ' + row.id).check()
    assert.match(await ui('.tc-bulk').innerText(), /已选 2 批/)
    const download = page.waitForEvent('download')
    await clickText('.tc-bulk', '批量导出')
    assert.match((await download).suggestedFilename(), /csv$/)
    await clickText('.tc-bulk', '批量派车')
    assert.equal(await ui('.pc-pool input:checked').count(), 2)
    await page.getByLabel('返回上一级').click()
    assert.equal(await ui('.tc-table tbody input:checked').count(), 2)
    await dashboard()
    assert.equal(await ui('.dw-trend .dw-plot div').count(), 7)
    assert.equal(await ui('.dw-todo [aria-pressed=true]').first().innerText(), '待派车')
    await ui('.dw-capacity .dw-line').first().click()
    await page.getByLabel('搜索车队').fill('PC-2612-085')
    assert.equal(await ui('.ds-vehicle').count(), 1)
    assert.match(await ui('.ds-vehicle').innerText(), /T0002/)
    await clickText('.ds-fleet', '执行中')
    assert.equal(await ui('.ds-lane').count(), 5)
    const before = await ui('.ds-map').boundingBox()
    await ui('.ds-lane-items')
      .last()
      .evaluate((el) => (el.scrollTop = el.scrollHeight))
    assert.ok(
      await ui('.ds-lane-items')
        .last()
        .evaluate((el) => el.scrollTop > 0),
    )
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
    await dashboard()
    await ui('.dw-shortcuts button').nth(1).click()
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
    await ui('.dw-regions button').first().click()
    assert.equal(await page.getByLabel('任务园区').inputValue(), '北部园区')
    await dashboard()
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
    assert.ok(await ui('.ds-paths polyline').count())
    await center('智能调度中心')
    await ui('.pc-route').first().waitFor({ state: 'attached' })
    assert.equal(await ui('.pc-plan').count(), 3)
    assert.equal(await ui('.pc-pool input:checked').count(), stageRows('待派车').length)
    assert.equal(await ui('.ds-kpis .dw-stat').count(), 6)
    assert.equal(state.current.role, '演示管理员')
    assert.ok(stageRows('待派车').every((row) => row.evidence.preflight.length === 0))
    assert.ok(await ui('.pc-confirm').isEnabled())
    assert.equal(await ui('.ds-risk,.dw-tray,.dw-warnings,.ds-modes,.dw-stages').count(), 0)
    for (const i of [0, 1, 2]) {
      await ui('.pc-plan').nth(i).click()
      assert.equal(await ui('.pc-plan').nth(i).getAttribute('aria-pressed'), 'true')
      assert.equal(await ui('.pc-route:not(.pc-faint)').count(), 3)
      assert.equal(await ui('.pc-route.pc-faint').count(), 6)
    }
    await clickText('.pc-mapbar', '单车路线')
    assert.equal(await ui('.pc-route:not(.pc-faint)').count(), 1)
    await clickText('.pc-mapbar', '路线全览')
    await ui('.pc-route:not(.pc-faint)').first().press('Enter')
    assert.match(await ui('.pc-tripinfo').innerText(), /km.*分钟/)
    await page.getByLabel('关闭路线详情').click()
    await clickText('.pc-result', '保存方案')
    assert.match(await ui('.ds-notification').innerText(), /未派车/)
    await clickText('.pc-pool', '清空')
    assert.equal(await ui('.pc-route').count(), 0)
    assert.ok(await ui('.pc-confirm').isDisabled())
    await page.getByLabel('PC-2612-082', { exact: true }).check()
    await ui('.pc-route').first().waitFor({ state: 'attached' })
    assert.equal(await ui('.pc-pool input:checked').count(), 1)
    await clickText('.pc-pool', '全选')
    await dashboard()
    assert.match(await ui('.ds-modes [aria-pressed=true]').innerText(), /收运路线/)
    await checkMode('风险预警')
    await clickText('.dw-warnings', '进入监管中心')
    await ui('.ds-severity .red').click()
    assert.equal(await ui('.ds-case').count(), 1)
    await ui('.ds-case').first().click()
    assert.match(await ui('.ds-details').innerText(), /液位超限/)
    await close()
    await dashboard()
    await checkMode('点位负荷')
    await clickText('.ds-strategy', '周预测')
    assert.ok((await ui('.ds-point.cyan').count()) > 30)
    await checkMode('废水转移')
    await ui('.dw-shortcuts button').nth(2).click()
    await page.getByLabel('选择水量月份').selectOption('2026-11')
    assert.match(await ui('.ds-water').innerText(), /184.8/)
    assert.equal(await ui('.ds-liquid').count(), 1)
    await page.keyboard.press('Escape')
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
