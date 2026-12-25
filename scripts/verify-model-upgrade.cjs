// Read-only Dongguan preview. Prepare clearance for pending dispatch tasks in a private fixture first.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const base = 'http://127.0.0.1:' + Number(process.env.WASTE_PORT || 18850)
async function main() {
  const browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const ui = (s) => page.locator(s)
  const go = async (view) => { await page.goto(base + '/ims/#' + view) }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => { if (r.method() !== 'GET') errors.push(r.method() + ' ' + r.url()) })
  page.setDefaultTimeout(10000)
  const capture = async name => {
    if (process.env.WASTE_CAPTURE) await page.screenshot({path: 'logs/model-' + name + '.png'})
  }
  try {
    await require('./fixtures/sign-in.cjs')(page, base)
    const state = (await (await page.request.get(base + '/api/v1/state')).json()).data
    await go('cockpit/screen')
    await ui('.dw-evidence button').last().click()
    assert.equal(await page.getByLabel('任务状态').inputValue(), '处置未闭环')
    assert.equal(await page.getByLabel('任务时间').inputValue(), '近14日申报')
    await page.getByLabel('任务时间').selectOption('')
    await page.getByLabel('搜索收运任务').fill('PC-2612-086')
    await ui('.tc-detail h2').filter({hasText:'PC-2612-086'}).waitFor()
    const { evidence } = state.data.batches.find((r) => r.id === 'PC-2612-086')
    assert.equal(evidence.total, 15)
    assert.ok((await ui('.tc-evidence summary').innerText()).includes('批次证据 · ' + evidence.complete + '/15'))
    assert.match(await ui('.tc-evidence').innerText(), /待复核工单 1 单/)
    assert.match(await ui('.tc-evidence').innerText(), /交接与签收量不一致/)
    await ui('.tc-evidence').evaluate(el => el.scrollIntoView({ block: 'center' }))
    await capture('evidence')
    await ui('.tc-evidence a[href="#governance/PC-2612-086"]').waitFor()
    await ui('.tc-evidence a[href^="#traceability/"]').click()
    await ui('.tg-item').first().waitFor()
    const timeline = await ui('.tg-item').evaluateAll(rows => rows.map((row, i) => [
      (i + 1) + '　' + row.querySelector('.tg-desc b').textContent,
      row.querySelector('.tg-state').textContent + ' · ' + row.querySelector('.tg-desc small').textContent,
    ]))
    await ui('.tg-ident button').click()
    await page.getByRole('button', { name: '全过程校验', exact: true }).first().click()
    const proof = ui('h3').filter({hasText:'五源可信状态'})
    await proof.evaluate(el => el.scrollIntoView({ block: 'start' }))
    const chain = ui('dialog[open] .trace-grid').filter({ hasText: /已记录|待补齐/ })
    assert.equal(await chain.locator(':scope > div').count(), 15)
    assert.equal(await chain.locator(':scope > div.complete').count(), evidence.complete)
    const cards = await chain.locator(':scope > div').evaluateAll(rows => rows.map(row => [
      row.querySelector('b').textContent, row.querySelector('small').textContent,
    ]))
    assert.deepEqual(cards, timeline, '处理流程与全过程校验的顺序、名称、状态和摘要应一致')
    assert.equal(await ui('dialog[open] h3 + .trace-grid > div').count(), 5)
    assert.match(await proof.innerText(), /0 \/ 5/)
    await capture('trace')
    await page.keyboard.press('Escape')
    await go('forecast')
    await ui('.ds-forecast-row').first().click()
    const basis = ui('.ds-record').filter({hasText:'收运需求与产废核算'})
    await basis.scrollIntoViewIfNeeded()
    assert.match(await basis.innerText(), /近 28 天库存倒算产废/)
    await ui('summary').filter({hasText:'四周滚动回测'}).click()
    await ui('.ds-point-scope').getByText(/平均绝对误差/).first().waitFor()
    await capture('forecast')
    await go('campus')
    const dispatch = state.data.batches.filter(b => b.status === '待派车')
    if (dispatch.some(b => b.evidence?.preflight?.length)) {
      await page.getByText(/暂停派车或交接/).first().waitFor()
    } else {
      await ui('.pc-service summary').click()
      assert.match(await ui('.pc-service').innerText(), /每批至少预留 10 分钟/)
      await ui('.pc-service').evaluate(el => el.scrollIntoView({ block: 'center' }))
      await capture('service')
    }
    await go('balance')
    await ui('.wo-panel > summary').click()
    assert.equal(await ui('.wo-unit').count(), state.waterOutlook.rows.length)
    await ui('.wo-unit summary').first().click()
    assert.match(await ui('.wo-unit[open]').innerText(), /库存差额/)
    await capture('water')
    await go('models')
    await ui('.runtime-model-grid').waitFor()
    for (const model of [state.forecast.model, state.waterOutlook.model, state.dispatchModel, state.data.batches[0].evidence.model])
      assert.ok((await ui('.runtime-model-grid').innerText()).includes(model))
    await ui('.runtime-model-grid summary').first().click()
    await capture('models')
    await go('analysis')
    await ui('[aria-label="闭环运营成果"]').waitFor()
    assert.match(await ui('[aria-label="闭环运营成果"]').innerText(), /0 批/)
    await page.setViewportSize({width:390,height:844})
    for (const [name, selector] of [['balance', '.wo-panel > summary'], ['models', '.runtime-model-grid'], ['cockpit/screen','.dw-evidence']]) {
      await go(name)
      await ui(selector).scrollIntoViewIfNeeded()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name)
    }
    assert.deepEqual(errors, [])
    console.log('Model checks OK · evidence, five sources, forecast, on-site time, water outlook, models, closed totals and phone')
  } catch (e) {
    console.error(page.url(), (await ui('body').innerText()).slice(-380))
    await capture('failure')
    throw e
  } finally {
    await browser.close()
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1 })
