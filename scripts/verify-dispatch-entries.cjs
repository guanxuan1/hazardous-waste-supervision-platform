// Run against either local demo scenario. No business commands.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const origin = 'http://127.0.0.1:' + Number(process.env.WASTE_PORT || 18850)
async function main() {
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
    await require('./fixtures/sign-in.cjs')(page, origin)
    const errors = []
    page.setDefaultTimeout(7500)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (r.method() !== 'GET') errors.push(r.method() + ' ' + r.url())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    const ui = (s) => page.locator(s)
    const goto = async (key) => {
      await page.goto(origin + '/ims/#' + key)
      await page.waitForURL(/#\/?cockpit\/screen/)
      await ui(key === 'campus' ? '.pc-layout' : '.ds-board').waitFor()
      assert.equal(await ui('.workspace-flow,.dispatch-shell,.task-lane,.campus-map').count(), 0)
    }
    const {
      data: {
        data: { batches },
        forecast,
      },
    } = await (await page.request.get(origin + '/api/v1/state')).json()
    const count = (...states) => batches.filter((b) => states.includes(b.status)).length
    const active = count('已派车', '在途'),
      signed = count('已签收', '已处置')
    const total = active + signed + count('待派车')
    const area = page.getByLabel('任务范围', { exact: true })
    const stage = page.getByLabel('任务状态', { exact: true })
    await page.goto(origin + '/#modules/booking')
    const card = ui('.module-strip a[href="/ims/#cockpit/screen"]')
    await card.waitFor({ state: 'attached' })
    assert.match(await card.innerText(), /收运调度/)
    await page.goto(origin + '/ims/#workbench')
    const nav = ui('.moduleNav a[href="#cockpit/screen"]')
    await nav.focus()
    const navBox = await nav.boundingBox()
    await page.keyboard.press('Enter')
    await ui('.dw-stages').waitFor()
    assert.deepEqual(await nav.boundingBox(), navBox, '进入收运调度时顶栏入口应保持原位')
    assert.equal(await ui('.dw-spaces button').count(), 4)
    assert.equal(await ui('.dw-ticket').count(), active + count('待派车', '已批准'))
    assert.equal(await nav.getAttribute('aria-current'), 'location')
    assert.deepEqual(await ui('.top .moduleNav a').allTextContents(), [
      '基础档案',
      '源头溯源',
      '收运调度',
      '智能校验与监管',
      '运营分析',
      '平台管理',
    ])
    const menu = page.getByLabel('展开收运调度导航')
    const closed = async () => {
      assert.equal(await ui('#rail').count(), 0)
      assert.equal(await nav.getAttribute('aria-expanded'), 'false')
    }
    await closed()
    const map = await ui('.ds-map').elementHandle()
    const frame = async () => {
      const top = await ui('.top').boundingBox()
      const screen = await ui('.ds-screen').boundingBox()
      assert.ok(top && screen.y >= top.y + top.height - 1)
      assert.equal(screen.x, 0)
      assert.equal(screen.width, page.viewportSize().width)
      assert.ok(screen.y + screen.height <= page.viewportSize().height + 1)
    }
    await frame()
    const before = await map.boundingBox()
    await nav.press('Enter')
    await ui('#rail a[aria-current=page]').waitFor()
    assert.equal(await ui('#rail .sub a').count(), 8)
    const groups = ['调度总览', '预测与计划', '预约与派车', '执行与签收']
    assert.deepEqual(await ui('#rail .dispatch-group h3').allTextContents(), groups)
    const menuLabels = await ui('#rail .sub a').allTextContents()
    assert.equal(await nav.getAttribute('aria-expanded'), 'true')
    assert.deepEqual(await map.boundingBox(), before)
    await frame()
    await page.keyboard.press('Escape')
    await closed()
    await menu.click()
    await page.getByLabel('收起导航').click()
    await closed()
    await menu.click()
    await ui('.backdrop').click()
    await closed()
    await page.getByLabel('全局搜索').click()
    await ui('#finder').fill('收运')
    await ui('dialog[open] button[aria-label="关闭"]').click()
    await ui('#finder').waitFor({ state: 'detached' })
    await page.getByLabel('使用帮助').click()
    await ui('.guide').waitFor()
    await page.keyboard.press('Escape')
    await page.getByLabel('选择园区').selectOption('北部园区')
    let current = '收运任务看板'
    for (const [name, target] of [
      ['收运预约', '收运预约'],
      ['收运需求预测', '.ds-forecast-stats'],
      ['收运任务工作台', '路线图册'],
      ['现场计量与交接', '现场计量与交接'],
      ['收运周计划', '.ds-forecast-stats'],
      ['园区调度沙盘', '.pc-layout'],
      ['司机任务反馈', '司机任务反馈'],
      ['收运任务看板', '任务看板'],
    ]) {
      await menu.click()
      assert.equal(await ui('#rail a[aria-current=page]').innerText(), current)
      await ui('#rail').getByText(name, { exact: true }).click()
      await closed()
      current = name
      if (name === '园区调度沙盘') {
        await ui('.pc-layout').waitFor()
        assert.equal(await ui('.ds-modes').count(), 0)
        assert.equal(await page.getByLabel('选择园区').inputValue(), '北部园区')
        continue
      }
      assert.deepEqual(await area.locator('optgroup').evaluateAll((els) => els.map((el) => el.label)), groups)
      assert.deepEqual(await area.locator('option').allTextContents(), menuLabels)
      assert.equal(await area.locator('option:checked').textContent(), name)
      assert.equal(await ui('.ds-modes button').count(), 6)
      if (name !== '收运任务看板')
        assert.equal(await ui('.ds-water,.ds-risk,.ds-forecast,.ds-lanes').count(), 0)
      if (target.startsWith('.')) await ui(target).waitFor()
      else assert.equal(await area.inputValue(), target)
      assert.equal(await page.getByLabel('选择园区').inputValue(), '北部园区')
      assert.equal(await ui('.ds-map').count(), 1)
    }
    assert.ok(page.url().endsWith('#cockpit/screen'))
    await page.getByLabel('返回总览').click()
    await page.getByLabel('模块设置', { exact: true }).click()
    await page.getByRole('switch', { name: '运力与预约' }).click()
    await page.keyboard.press('Escape')
    await ui('.dw-options').getByText('待派车').click()
    await page.getByLabel('放大地图').click()
    await ui('.ds-map').press('ArrowLeft')
    const overviewPosition = await ui('.ds-world').boundingBox()
    await menu.click()
    await ui('#rail').getByText('收运任务看板', { exact: true }).click()
    assert.equal(
      await ui('.ds-lane-items button').count(),
      batches.filter((b) => b.zone === '北部园区' && !['已批准', '待审批', '已退回'].includes(b.status))
        .length,
    )
    await page.getByLabel('切换表格').click()
    await stage.selectOption('已处置')
    await page.getByLabel('搜索收运任务').fill('PC-')
    await page.getByLabel('放大地图').click()
    await ui('.ds-map').press('ArrowLeft')
    assert.equal(await stage.inputValue(), '已处置')
    await area.selectOption('收运需求预测')
    await menu.click()
    assert.equal(await ui('#rail a[aria-current=page]').innerText(), '收运需求预测')
    await page.keyboard.press('Escape')
    await page.getByLabel('选择园区').selectOption('')
    await page.getByLabel('筛选预测点位').fill(forecast.rows[0].company)
    await ui('.ds-forecast-row').first().click()
    await area.selectOption('收运周计划')
    assert.equal(await page.getByLabel('筛选预测点位').inputValue(), forecast.rows[0].company)
    await ui('.ds-work .chosen').waitFor()
    await area.selectOption('园区调度沙盘')
    await page.getByLabel('放大地图').click()
    await page.getByLabel('返回上一级').click()
    await ui('.dw-stages').waitFor()
    assert.deepEqual(await ui('.ds-world').boundingBox(), overviewPosition)
    assert.equal(await page.getByLabel('选择园区').inputValue(), '北部园区')
    assert.equal(await ui('.dw-options [aria-pressed=true]').first().innerText(), '待派车')
    assert.equal(await ui('.dw-capacity').count(), 0)
    await page.getByLabel('选择园区').selectOption('')
    for (const [key, name, n] of [
      ['booking', '收运预约', count('已批准', '待派车', '已派车')],
      ['routes', '路线图册', total],
      ['tracking', '路线图册', count('在途')],
      ['driver', '司机任务反馈', active],
      ['handover', '现场计量与交接', active + signed],
    ]) {
      await goto(key)
      await ui('.ds-jobs[aria-label="' + name + '"]').waitFor()
      assert.equal(await area.inputValue(), name)
      assert.equal(await ui('.ds-jobs article').count(), n, key)
      if (key === 'booking') assert.equal(await ui('.ds-time-range').count(), count('待派车', '已派车'))
      if (key === 'routes') {
        assert.equal(await ui('.ds-mini-route').count(), total)
        await ui('.ds-board-tools').getByText('清空勾选', { exact: true }).click()
        await ui('.ds-jobs input[type=checkbox]').first().check()
        await page.getByLabel('切换表格').click()
        assert.equal(await ui('.ds-board tbody input:checked').count(), 1)
        await ui('.ds-board-tools').getByText('预演 1 批', { exact: true }).click()
        await ui('.pc-pool').waitFor()
        assert.equal(await ui('.pc-pool input:checked').count(), 1)
        await page.getByLabel('返回上一级').click()
        assert.equal(await ui('.ds-board tbody input:checked').count(), 1)
        await page.getByLabel('切换看板').click()
      }
      if (key === 'driver') {
        await page.getByLabel('下一步', { exact: true }).selectOption('接单')
        assert.equal(
          await ui('.ds-jobs article').count(),
          batches.filter((b) => b.status === '已派车' && !b.driverNode).length,
        )
      }
    }
    await stage.selectOption('全部已签收')
    assert.equal(await ui('.ds-mass').count(), signed)
    await page.getByLabel('切换表格').click()
    assert.equal(await ui('.ds-board tbody tr').count(), signed)
    await stage.selectOption('已签收')
    assert.equal(await ui('.ds-board tbody tr').count(), count('已签收'))
    await page.getByLabel('重置任务筛选').click()
    await goto('tasks')
    await ui('.ds-mini-table').waitFor()
    await page.getByLabel('切换看板').click()
    await ui('.ds-lanes').waitFor()
    assert.equal(await ui('.ds-lane').count(), 5)
    await goto('forecast')
    await ui('.ds-forecast-row').first().waitFor()
    assert.equal(await ui('.ds-forecast-row').count(), forecast.rows.length)
    await ui('.ds-forecast-stats button').filter({ hasText: '待安排量' }).click()
    assert.equal(await ui('.ds-forecast-row').count(), forecast.rows.filter((r) => r.qty > 0).length)
    await ui('.ds-work-actions').getByText('表格', { exact: true }).click()
    assert.equal(await ui('.ds-site-table tbody tr').count(), forecast.rows.filter((r) => r.qty > 0).length)
    await goto('weekly/' + forecast.rows[0].siteId)
    await ui('.ds-record').getByText('收运周计划', { exact: true }).waitFor()
    await goto('campus')
    await ui('.pc-compare').waitFor()
    assert.ok(await ui('.pc-confirm').isDisabled())
    const trip = batches.find((b) => b.status === '在途')
    await goto('dispatch/' + trip.id)
    await ui('.ds-work .chosen').getByText(trip.id, { exact: true }).waitFor()
    assert.match(await ui('.ds-work').innerText(), /预计还需 \d+ 分钟/)
    await goto('handover/PC-0000-000')
    await ui('.ds-notice').waitFor()
    assert.equal(await ui('.ds-work').count(), 0)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(origin + '/ims/#workbench')
    await nav.click()
    await ui('.dw-stages').waitFor()
    await closed()
    await frame()
    await menu.click()
    await ui('#rail').getByText('司机任务反馈', { exact: true }).click()
    assert.equal(await area.inputValue(), '司机任务反馈')
    await ui('#rail').waitFor({ state: 'hidden' })
    await nav.click()
    await ui('#rail').getByText('收运任务看板', { exact: true }).click()
    await ui('.ds-lanes').waitFor()
    for (const label of ['收运预约', '路线图册', '现场计量与交接', '司机任务反馈']) {
      await area.selectOption(label)
      assert.equal(await page.evaluate(() => document.body.scrollWidth > innerWidth), false, label)
    }
    await ui('.moduleNav').getByText('基础档案', { exact: true }).click()
    await ui('.workspace-flow').waitFor()
    assert.equal(await ui('.ds-screen').count(), 0)
    assert.deepEqual(errors, [])
    console.log('Dispatch entries OK', { total, active, signed, points: forecast.rows.length })
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
