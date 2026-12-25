const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { mkdtemp, mkdir, readFile, readdir, rm, writeFile } = require('node:fs/promises')
const { once } = require('node:events')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { chromium } = require('playwright')

async function main() {
  const dir = await mkdtemp(join(tmpdir(), 'water-surfaces-'))
  const out = process.env.WASTE_SHOTS
  if (out) await mkdir(out, { recursive: true })
  const server = spawn('java', ['-jar', process.env.WASTE_TEST_JAR || 'backend/waste-bootstrap/target/waste-bootstrap.jar',
    '--server.port=0', '--server.address=127.0.0.1', '--waste.db=' + join(dir, 'test.sqlite3'),
    '--waste.initial-dir=' + dir, '--waste.ims=' + resolve('ims/dist'), '--waste.portal=' + resolve('frontend/dist')],
  { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'dongguan' } })
  let logs = ''
  server.stdout.on('data', chunk => { logs += chunk })
  server.stderr.on('data', chunk => { logs += chunk })
  let browser
  try {
    for (let i = 0; i < 400 && server.exitCode === null && !logs.includes('Started WasteApplication'); i++) {
      await new Promise(done => setTimeout(done, 100))
    }
    const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
    assert.ok(port, 'local preview did not start')
    const home = 'http://127.0.0.1:' + port + '/'
    const root = home + 'ims/'
    const issued = (await readdir(dir)).find(name => name.startsWith('platform-') && name.endsWith('.txt'))
    assert.ok(issued, 'temporary platform credentials not generated')
    const accounts = new Map((await readFile(join(dir, issued), 'utf8')).trim().split(/\r?\n/).slice(4)
      .map(line => line.split('\t')))
    browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
    const failures = [], profiles = [], screensChecked = []
    const page = await browser.newPage({ viewport: { width: 1440, height: 935 }, locale: 'zh-CN' })
    page.setDefaultTimeout(6000)
    page.on('pageerror', e => { console.error(e.message); failures.push(e.message) })
    async function login(actor, account, end, entry = home) {
      assert.ok(accounts.has(account), 'missing test account ' + account)
      actor.on('request', r => {
        if (r.method() === 'POST' && r.url() === home + 'api/v1/account/login') return
        if (r.method() !== 'GET') failures.push(r.method() + ' ' + r.url())
      })
      await actor.goto(entry)
      await actor.waitForURL(url => url.pathname === '/')
      if (entry === home) await actor.locator('.portal-login').click()
      const form = actor.locator('dialog.account-dialog[open] form')
      await form.locator('input[name=account]').fill(account)
      await form.locator('input[name=password]').fill(accounts.get(account))
      await form.locator('button.account-primary[type=submit]').click()
      await actor.getByRole('button', {name: '进入工作台', exact: true}).click()
      await actor.locator('header.top[data-end="' + end + '"]').waitFor()
    }
    const ui = selector => page.locator(selector)
    const button = (selector, name) => ui(selector).getByRole('button', { name, exact: true })
    const hub = ui('dialog.water-hub[open]')
    const row = '.ww-row[data-water-row]'
    const noCards = async scope => {
      assert.equal(await scope.locator('.record-card,.record-deck,.ext-steps,.view-switch').count(), 0)
    }
    const snapshot = async name => {
      if (out) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
      }
    }
    const open = async (action, tab) => {
      const address = page.url()
      await action.click()
      await hub.locator('[data-water-tab="' + tab + '"][aria-current]').waitFor()
      assert.equal(page.url(), address)
      const body = hub.locator('.wh-content')
      await noCards(body)
      const sizes = await body.evaluate(el => [el.clientWidth, el.scrollWidth, el.clientHeight])
      assert.equal(await body.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)')
      assert.ok(sizes[1] <= sizes[0] + 2 && sizes[2] > 90, 'drawer geometry ' + tab + ' ' + sizes)
    }
    const close = async () => {
      await hub.locator('.wh-close').click()
      await hub.waitFor({ state: 'hidden' })
    }
    const screens = [
      ['registry', '.archive-gallery .archive-business', '01-基础档案'],
      ['traceability', '.tg-water', '02-源头溯源'],
      ['cockpit/screen', '.dw-water-actions', '03-收运调度'],
      ['supervision', '.sv-water', '04-智能校验与监管'],
    ]
    try {
      await login(page, 'demo00', '产业中心端', root + '#registry')
      await page.waitForURL(/#\/?analysis$/)
      await page.goto(root + '#registry')
      await ui('.archive-gallery').waitFor()
      await page.waitForURL(/#\/?registry$/)
      assert.equal(await ui('.moduleNav a').count(), 6)
      for (const width of [1440, 1080, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 930 })
        for (const [route, trigger, name] of screens) {
          await page.goto(root + '#' + route)
          const area = ui(trigger)
          await area.waitFor()
          if (route === 'traceability') {
            const sphere = page.getByRole('button', { name: '球形', exact: true })
            if (await sphere.count() || width > 700) await sphere.click()
          }
          if (route === 'cockpit/screen') await ui('.ds-base').first().waitFor({ state: 'attached' })
          await page.waitForFunction(() => document.fonts.status === 'loaded')
          await page.waitForTimeout(450) // let the gallery and globe draw their first frame
          await snapshot(name + '-' + width)
          const dims = await area.evaluate(el => {
            const box = el.getBoundingClientRect()
            return [Math.round(box.x), Math.round(box.y), Math.round(box.right), Math.round(box.height), document.documentElement.scrollWidth]
          })
          console.log(route, width, dims)
          screensChecked.push({ route, width, left: dims[0], right: dims[2], documentWidth: dims[4] })
          if (dims[0] < -1 || dims[2] > width+1 || dims[4] > width+1) failures.push(route + ' overflow ' + width)
          if (route === 'registry') {
            assert.equal(await ui('.archive-slide').count(), 10)
            await open(button(trigger, '基本信息'), 'filing')
            await snapshot('05-企业资料-' + width)
            for (const tab of ['change','agreement','annual','pickup','manifest','quality','monthly','outlet','inbox']) {
              await open(hub.locator('[data-water-tab="' + tab + '"]'), tab)
            }
            await close()
          } else if (route === 'traceability') {
            await open(button(trigger, '申报计划'), 'annual')
            await close()
            await open(button(trigger, '联单查询'), 'manifest')
            await snapshot('06-联单台账-' + width)
            await close()
            await button(trigger, '查原单').click()
            await ui('.tg-water-lookup select').selectOption('manifest')
            await snapshot('07-查找原单-' + width)
            await open(ui('.tg-water-results button').first(), 'pickup')
            assert.equal(await hub.locator(row).count(), 1)
            await hub.locator(row).getByText('详情', {exact:true}).click()
            await ui('#dialog[open]').waitFor()
            await page.keyboard.press('Escape')
            await ui('#dialog[open]').waitFor({state:'hidden'})
            assert.ok(await hub.isVisible())
            await close()
          } else if (route === 'cockpit/screen') {
            assert.equal(await ui('.ds-kpis button').count(), 6)
            await open(ui('.dw-water-pickup'), 'pickup')
            await snapshot('08-拉水申请-' + width)
            await close()
            await open(ui('.dw-water-dispatch'), 'pickup')
            await close()
            if (width === 1440) {
              await ui('.ds-full').click()
              await page.waitForFunction(() => !!document.fullscreenElement)
            }
            await open(ui('.dw-water-manifest'), 'manifest')
            const ref = await hub.locator(row).first().getAttribute('data-water-row')
            assert.ok(ref)
            await close()
            if (width === 1440) {
              await ui('.ds-full').click()
              await page.getByLabel('搜索地图').fill(ref)
              await page.getByLabel('搜索地图').press('Enter')
              const record = ui('.ds-details .ds-record.chosen').filter({hasText:ref})
              await open(record.getByText('查看联单 →', {exact: true}), 'manifest')
              assert.equal(await hub.locator(row).getAttribute('data-water-row'), ref)
              await snapshot('10-地图定位联单')
              await close()
              await open(record.getByText('核对凭证与回执 →', {exact: true}), 'pickup')
              assert.ok((await hub.locator('.gov-task').innerText()).includes(ref))
              await close()
            }
          } else {
            await open(ui('.sv-water-inbox'), 'inbox')
            await snapshot('09-废水收件箱-' + width)
            await hub.locator('.wi-action').first().click()
            await hub.locator('.wh-back').waitFor()
            assert.ok(page.url().endsWith('#supervision'))
            await close()
            await open(ui('.sv-water-quality'), 'quality')
            if (width === 1440) {
              await page.setViewportSize({ width: 390, height: 844 })
              await page.waitForFunction(() => {
                const tab = document.querySelector('.water-hub .wh-nav [aria-current]')?.getBoundingClientRect()
                return tab && tab.left >= 0 && tab.right <= window.innerWidth + 1
              })
              await page.setViewportSize({ width, height: 930 })
            }
            await close()
          }
          assert.ok(page.url().endsWith('#' + route))
        }
        for (const route of ['outfall/pickup', 'water/manifest', 'water/annual', 'outfall/quality']) {
          await page.goto(root + '#' + route)
          const kind = route.split('/')[1]
          const list = ui('.ww-desk[data-water-kind="' + kind + '"]:visible')
          await list.locator(row).first().waitFor()
          await noCards(list)
          assert.ok(await list.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'list overflow ' + route + ' ' + width)
          const active = await list.locator('.ww-tabs [aria-current]').boundingBox()
          assert.ok(active && active.x >= 0 && active.x + active.width <= width + 1, 'active tab outside viewport ' + route + ' ' + width)
          const extra = list.locator('.ww-extra')
          assert.equal(await extra.isVisible(), false)
          if (kind === 'pickup') {
            await snapshot('11-收水联单-' + width)
            await list.getByRole('button', { name: '更多筛选' }).click()
            await extra.locator('[data-filter=destination]').waitFor()
            await list.getByRole('button', { name: '更多筛选' }).click()
            const id = await list.locator(row).first().getAttribute('data-water-row')
            await list.getByRole('searchbox').fill(id)
            assert.equal(await list.locator(row).count(), 1)
            const exportFile = page.waitForEvent('download')
            await list.getByRole('button', { name: '导出', exact: true }).click()
            const text = await readFile(await (await exportFile).path(), 'utf8')
            assert.ok(text.includes(id))
            await list.getByRole('button', { name: '重置' }).click()
            await page.goto(root + '#outfall/' + id)
            await list.locator('[data-water-row="' + id + '"]').waitFor()
            assert.equal(await list.locator(row).count(), 1)
          }
        }
      }
      await page.setViewportSize({ width: 1440, height: 930 })
      await page.goto(root + '#platform')
      await ui('.pm-water > button').click()
      const selected = ui('.pm-items details').first()
      await selected.locator('summary').click()
      await selected.locator('.pm-source-link').click()
      await hub.locator(row).waitFor()
      assert.ok(page.url().endsWith('#platform'))
      await close()
      // Use separate browser sessions and the login page for each role. No business writes.
      for (const [account, end, expected] of [
        ['demo01', '产废企业端', ['filing', 'change', 'agreement', 'annual', 'pickup', 'manifest', 'quality', 'monthly', 'outlet']],
        ['demo05', '处置企业端', ['pickup', 'manifest', 'agreement', 'annual', 'outlet']],
        ['demo04', '处置企业端', ['pickup', 'manifest', 'agreement', 'annual', 'outlet']],
        ['demo02', '环境分局端', ['filing', 'change', 'agreement', 'annual', 'pickup', 'manifest', 'quality', 'monthly', 'outlet']],
        ['demo08', '产业中心端', ['filing', 'change', 'agreement', 'annual', 'pickup', 'manifest', 'quality', 'monthly', 'outlet']],
      ]) {
        const actor = await browser.newPage({ viewport: { width: 1440, height: 935 }, reducedMotion: 'reduce' })
        actor.setDefaultTimeout(10000)
        actor.on('pageerror', error => failures.push(error.message))
        try {
          await login(actor, account, end)
          await actor.goto(root + '#outfall/pickup')
          const list = actor.locator('.ww-desk[data-water-kind=pickup]:visible')
          await list.waitFor()
          await noCards(list)
          const tabs = await list.locator('[data-water-tab]').evaluateAll(nodes => nodes.map(n => n.dataset.waterTab))
          profiles.push({ end, role: (await actor.locator('header.top button.actor').getAttribute('title')).split(' · ').at(-1), tabs: [...tabs] })
          assert.deepEqual(tabs.sort(), expected.sort(), 'role navigation ' + end)
          if (out) await actor.screenshot({ path: join(out, '12-' + end + '-' + account + '.png'), animations: 'disabled' })
        } finally {
          await actor.close()
        }
      }
      assert.deepEqual(failures, [])
      if (out) await writeFile(join(out, '核验结果.json'), JSON.stringify({
        testedAt: new Date().toISOString(), temporary: true, profiles, screensChecked, browserErrors: failures,
        checks: ['按岗位登录并展示水务标签', '四个原位入口和驾驶舱全屏', '原单详情及退出后保留来源页',
          '旧地址直达新版列表', '手机与桌面切换后标签可见', '次要筛选折叠', '编号搜索、重置和 CSV 导出', '无业务写入'],
      }, null, 2))
      console.log('PASS 4 surfaces · 3 viewport widths · 4 business ends · legacy URLs · exports · nested detail · fullscreen · no business writes')
    } catch (error) {
      await snapshot('error')
      throw error
    }
  } finally {
    await browser?.close()
    if (server.exitCode === null) {
      const ended = once(server, 'exit')
      server.kill()
      await ended
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}

main().catch(err => { console.error(err); process.exitCode = 1 })
