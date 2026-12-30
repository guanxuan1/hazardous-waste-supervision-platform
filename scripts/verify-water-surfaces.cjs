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
    page.setDefaultTimeout(15000)
    page.on('pageerror', e => { console.error(e.message); failures.push(e.message) })
    page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()) })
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
      const enter = actor.getByRole('button', {name: '进入工作台', exact: true})
      await enter.or(actor.locator('header.top')).first().waitFor()
      if (await enter.isVisible()) await enter.click().catch(e=>{if(!actor.url().includes('/ims/'))throw e})
      await actor.locator('header.top[data-end="' + end + '"]').waitFor()
    }
    // The per-role menus intentionally expose different subsets of the active page registry.
    async function walk(actor, account) {
      if (!process.argv.includes('--all')) return
      const routes = {
        demo01: ['workbench','companies','water/filing','water/agreement','water/annual','water/pickup',
          'water/manifest','outfall/outlet','analysis','governance/bills','alerts','messages'],
        demo02: ['supervision','review','signals','cross','variance','alerts','grid','quarter','cockpit/screen'],
        demo03: ['platform','analysis','registry','sites','vehicles','people','devices','water/manifest',
          'governance/gate','water/pickup','maintenance','rules','models','users','logs','cockpit/screen'],
        demo04: ['workbench','water/pickup','water/manifest','messages'],
        demo05: ['workbench','receive','disposal','outfall/pickup','outfall/outlet','governance/bills','alerts'],
        demo08: ['platform','users','logs'],
      }
      routes[account].push('traceability')
      for (const width of [1440,390]) {
        await actor.setViewportSize({width,height:width===390?844:935})
        for (const route of routes[account]) {
          const tag = [account,width,route].join(' ')
          const page = route.split('/')[0]
          await actor.goto(root + '#' + route)
          const section = actor.locator(page === 'cockpit' ? '.d1-dispatch' :
            '.fleet-shell[data-page="' + page + '"]:visible .workspace')
          await section.waitFor({timeout:5000}).catch(e=>{throw new Error(tag + ' ' + e.message)})
          await actor.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
          assert.equal(new URL(actor.url()).hash.replace(/^#\/?/,''),route,tag)
          const text = await section.innerText()
          assert.ok(text.trim().length>1,tag)
          assert.doesNotMatch(text,/页面加载失败|危废申报|实验室改造|产废批次管理|废物代码|试剂消耗量|处置演练|水表|今日用水|储水能耗|企业月报|液态危险废物|产废申报|PC-2612-/,tag)
          assert.ok(await actor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),tag)
          screensChecked.push({route,width,account})
        }
      }
      await actor.setViewportSize({width:1440,height:935})
      console.log('D-1 pages', account, routes[account].length,'× desktop and mobile')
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
    try {
      await login(page, 'demo03', '产业中心端')
      await page.waitForURL(/#\/?analysis$/)
      await walk(page, 'demo03')
      for (const width of [1440, 1080, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 930 })
        await page.goto(root + '#cockpit/screen')
        const area = ui('.d1-dispatch')
        await area.waitFor()
        await snapshot('01-收运调度-' + width)
        await open(button('.d1-dispatch > header', '收水联单'), 'manifest')
        await hub.locator(row).first().waitFor()
        await snapshot('02-联单台账-' + width)
        await close()
        const stop = area.locator('.d1-stop-list button').first()
        const ref = (await stop.locator('span').first().innerText()).match(/YW-[\w-]+/)[0]
        await open(stop, 'pickup')
        assert.equal(await hub.locator(row).getAttribute('data-water-row'), ref)
        await hub.locator(row + ' .ww-number').click()
        await ui('#dialog[open]').waitFor()
        await page.keyboard.press('Escape')
        await ui('#dialog[open]').waitFor({state:'hidden'})
        assert.ok(await hub.isVisible())
        await close()
        screensChecked.push({route:'cockpit/screen', width})
        for (const route of ['water/pickup', 'water/manifest']) {
          await page.goto(root + '#' + route)
          const kind = route.split('/')[1]
          const list = ui('.ww-desk[data-water-kind="' + kind + '"]:visible')
          await list.locator(row).first().waitFor()
          await noCards(list)
          assert.ok(await list.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'list overflow ' + route + ' ' + width)
          assert.equal(await ui('.fleet-shell:visible .section-bar nav').count(), 0)
          const moduleButton = ui('.moduleNav .nav-link[aria-current]')
          const active = await moduleButton.boundingBox()
          await moduleButton.press('Enter')
          const selected = ui('.moduleNav .nav-popup [aria-current]')
          assert.equal(await selected.getAttribute('href'), '#' + route)
          await page.keyboard.press('Escape')
          await selected.waitFor({state:'hidden'})
          assert.ok(active && active.x >= 0 && active.x + active.width <= width + 1, 'active tab outside viewport ' + route + ' ' + width)
          const extra = list.locator('.ww-extra')
          assert.equal(await extra.isVisible(), false)
          if (kind === 'pickup') {
            await snapshot('11-收水联单-' + width)
            await list.getByRole('button', { name: '更多筛选' }).click()
            await extra.locator('[data-filter=from]').waitFor()
            await list.getByRole('button', { name: '更多筛选' }).click()
            const id = await list.locator(row).first().getAttribute('data-water-row')
            await list.getByRole('searchbox').fill(id)
            assert.equal(await list.locator(row).count(), 1)
            const exportFile = page.waitForEvent('download')
            await list.getByRole('button', { name: '导出 Excel', exact: true }).click()
            const excel = await readFile(await (await exportFile).path())
            assert.equal(excel.toString('ascii', 0, 2), 'PK')
            await list.getByRole('button', { name: '重置' }).click()
            await page.goto(root + '#outfall/' + id)
            await list.locator('[data-water-row="' + id + '"]').waitFor()
            assert.equal(await list.locator(row).count(), 1)
          }
        }
      }
      // Reuse no cookies between roles and leave the underlying records unchanged.
      const complete = ['filing', 'agreement', 'annual', 'pickup', 'manifest', 'outlet']
      for (const [account, end, expected] of [
        ['demo01', '产废企业端', complete],
        ['demo05', '处置企业端', ['agreement', 'pickup', 'manifest', 'outlet']],
        ['demo04', '驾驶员', ['pickup', 'manifest']],
        ['demo02', '环境局端', complete],
        ['demo08', '产业中心端', ['pickup', 'manifest']],
      ]) {
        const actor = await browser.newPage({ viewport: { width: 1440, height: 935 }, reducedMotion: 'reduce' })
        actor.setDefaultTimeout(10000)
        actor.on('pageerror', error => failures.push(error.message))
        try {
          await login(actor, account, end)
          await walk(actor, account)
          await actor.goto(root + '#outfall/pickup')
          const list = actor.locator('.ww-desk[data-water-kind=pickup]:visible')
          await list.waitFor()
          await noCards(list)
          assert.equal(await list.locator('.ww-tabs').count(),0,'no duplicate ledger menu')
          await actor.locator('[data-water-inbox]:visible').click()
          const drawer=actor.locator('dialog.water-hub[open]')
          await drawer.locator('.wh-nav').waitFor()
          const tabs = await drawer.locator('[data-water-tab]').evaluateAll(nodes => nodes.map(n => n.dataset.waterTab)
            .filter(key=>key!=='inbox'&&key!=='registration'))
          await drawer.locator('.wh-close').click()
          await drawer.waitFor({state:'hidden'})
          profiles.push({ end, role: (await actor.locator('header.top button.actor').getAttribute('title')).split(' · ').at(-1), tabs: [...tabs] })
          assert.deepEqual(tabs, expected, 'role navigation ' + end)
          assert.equal(await list.getByRole('button', { name: '新增收运申请' }).count(), account === 'demo01' ? 1 : 0)
          assert.equal(await list.getByRole('button', { name: '批量提交' }).count(), 0)
          if (account === 'demo04') assert.equal(await list.locator('.ww-excel').count(), 0)
          if (account === 'demo01') {
            for (const width of [1440, 390]) {
              await actor.setViewportSize({ width, height: width === 390 ? 844 : 930 })
              const sheets = [
                ['agreement','转移合同',['destination','start','expiry'],['contractType','signedDay']],
                ['annual','年度转移计划',['parent','year'],['pollutants','monthAmount']],
                ['pickup','收运申请',['parent','station','waterType','amount','day','slotStart','slotEnd'],
                  ['phone','contact','declarationBasis','characteristics','pollutants','plate','driver']],
              ]
              for (const [kind, title, required, omitted] of sheets) {
                await actor.goto(root + '#water/' + kind)
                const desk = actor.locator('.ww-desk[data-water-kind="' + kind + '"]:visible')
                await desk.getByRole('button', { name: '新增' + title, exact: true }).click()
                const editor = actor.locator('#editor')
                await editor.waitFor()
                for (const field of required) await editor.locator('[name="' + field + '"]').waitFor()
                for (const field of omitted) {
                  assert.equal(await editor.locator('[name="' + field + '"],[data-key="' + field + '"]').count(), 0, field)
                }
                assert.ok(await editor.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'form overflow ' + kind + ' ' + width)
                if (out) await actor.screenshot({ path: join(out, title + '-' + width + '.png'), animations: 'disabled' })
                await actor.keyboard.press('Escape')
                await editor.waitFor({ state: 'hidden' })
                screensChecked.push({route:'water/' + kind, width})
              }
            }
          }
          if (out) await actor.screenshot({ path: join(out, '12-' + end + '-' + account + '.png'), animations: 'disabled' })
        } catch (error) {
          if (out) await actor.screenshot({path:join(out, account + '-error.png')})
          throw error
        } finally {
          await actor.close()
        }
      }
      assert.deepEqual(failures, [])
      if (out) await writeFile(join(out, '核验结果.json'), JSON.stringify({
        testedAt: new Date().toISOString(), temporary: true, profiles, screensChecked, browserErrors: failures,
        checks: ['按岗位登录并展示水务标签', '调度弹窗查看联单及原单', '原单详情及退出后保留来源页',
          '旧地址直达新版列表', '手机与桌面精简表单', '次要筛选折叠', '编号搜索、重置和 Excel 导出', '无业务写入'],
      }, null, 2))
      console.log('PASS D-1 dispatch · 3 viewport widths · 4 business ends · form fields · exports · nested detail · no business writes')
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
