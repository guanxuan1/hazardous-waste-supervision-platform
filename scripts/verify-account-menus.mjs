// Exercise the actual login screen and a new Dongguan database. Never write to an existing preview.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, writeFile, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'

const { chromium } = createRequire(import.meta.url)('playwright')
const dir = await mkdtemp(join(tmpdir(), 'waste-menus-'))
const out = process.env.WASTE_SHOTS
const localDemo = process.argv.includes('--demo-logins')
const aliases = {demo01:'产废企业端', demo05:'处置企业端', demo02:'环境局端', demo08:'产业中心端'}
const ends = [
  ['产废企业端','workbench','工作台 企业档案 计划与收运 联单追溯 台账与对账'],
  ['处置企业端','workbench','工作台 业务受理 整车接收 处置管理 联单追溯 运营分析'],
  ['环境局端','supervision','监管总览 辖区档案 业务审批 联单追溯 收运监管 智能监管 统计分析'],
  ['产业中心端','analysis','运营总览 基础档案 收运调度 联单追溯 风险校验 平台管理'],
  ['驾驶员','workbench','任务 作业 联单 通知'],
]
const roles = [['demo01',0],['demo05',1],['demo02',2],['demo08',3],['demo04',4],
  ['demo03',3],['demo06',2],['demo07',2],['demo00',3],['demo09',2],['demo10',2],['demo11',2]]
  .map(([account, end]) => [account,...ends[end]])
const snapshots = new Map()
const server = spawn('java', [
  '-jar', 'backend/waste-bootstrap/target/waste-bootstrap.jar','--server.port=0',
  '--waste.portal=' + join(process.cwd(),'frontend/dist'), '--waste.ims=' + join(process.cwd(),'ims/dist'),
  '--waste.initial-dir=' + dir, '--waste.db=' + join(dir,'test.sqlite3'),
  '--waste.demo-logins=' + localDemo,
], { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'dongguan' } })
let browser, log = ''
const report = [], errors = []
server.stdout.on('data', bytes => { log += bytes })
server.stderr.on('data', bytes => { log += bytes })
try {
  if (out) await mkdir(out, {recursive:true})
  for (let n=0;n<200 && !log.includes('Started WasteApplication') && server.exitCode == null;n++) await wait(100)
  const port = log.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port, 'Private preview did not start')
  const home = 'http://127.0.0.1:' + port + '/'
  const base = home + 'ims/#'
  const at = path => url => url.pathname === '/ims/' && url.hash.replace(/^#\/?/, '') === path
  const file = (await readdir(dir)).find(n => n.startsWith('platform-') && n.endsWith('.txt'))
  const users = new Map((await readFile(join(dir, file), 'utf8')).trim().split(/\r?\n/).slice(4).map(line => line.split('\t')))
  const endpoints = home + 'api/v1/'
  const api = endpoints + 'account'
  const profile = (await (await fetch(api)).json()).data
  assert.equal(profile.user, null)
  assert.deepEqual(profile.employees, [])
  const hosts = ['desk1.localhost','desk2.localhost','desk3.localhost','desk4.localhost','driver.localhost']
  assert.deepEqual(profile.workspaceHosts, localDemo ? hosts : [])
  for (const n of [1,2,3,4,5,6]) {
    const status = await new Promise((resolve,reject) => {
      get(api, {headers:{Host:'desk' + n + '.localhost:' + port}}, response => {
        response.resume()
        resolve(response.statusCode)
      }).on('error',reject)
    })
    assert.equal(status, n <= 4 ? 200 : 403, '协作窗口 ' + n)
  }
  const pinRequest = (account, origin = new URL(home).origin) => fetch(api + '/demo-pin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ account }),
  })
  assert.equal((await pinRequest(aliases.demo01, 'https://example.invalid')).status, 403)
  assert.equal((await pinRequest(aliases.demo01, 'http://desk1.localhost:' + port)).status, 403)
  if (localDemo) {
    assert.equal((await (await pinRequest('demo01')).json()).data, null)
    assert.equal((await (await pinRequest('企业自建账号')).json()).data, null)
    assert.deepEqual(profile.demoLogins, aliases)
    for (const name of ['产业中心-管理员','环境分局-复核','处置企业-司机','司机','产业中心-运维','demo00','demo03','demo04','产业中心-调度','司机移动端'])
      assert.equal((await (await pinRequest(name)).json()).data, null)
    assert.equal(new Set(users.values()).size, users.size)
    for (const [id, value] of users) {
      assert.ok(id in aliases ? /^\d{8}$/.test(value) : value.length >= 16, id + ' credential type')
      assert.ok(!JSON.stringify(profile).includes(value))
      if (id in aliases) assert.equal(profile.demoLogins[id], aliases[id])
    }
  } else {
    assert.equal((await pinRequest(aliases.demo01)).status, 403)
    assert.equal(Object.keys(profile.demoLogins ?? {}).length, 0)
    assert.ok([...users.values()].every(value => value.length >= 16))
  }
  browser = await chromium.launch({channel: process.env.WASTE_BROWSER || 'msedge', headless:true})
  // The host determines the account. Only a signed-in bureau demo session can change grid position.
  const isolated = await browser.newContext()
  try {
    const probe = await isolated.newPage()
    const open = host => probe.goto('http://' + host + ':' + port + '/')
    const quick = () => probe.evaluate(async () => {
      const response = await fetch('/api/v1/account/workspace-login', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({account:'demo00'}),
      })
      return { status: response.status, account: (await response.json()).data?.user?.account }
    })
    for (const retired of ['dispatch', 'grid']) {
      assert.equal((await probe.goto('http://' + retired + '.localhost:' + port + '/')).status(), 403)
    }
    await open('127.0.0.1')
    assert.equal((await quick()).status, 403)
    for (const [host,account] of [['desk4.localhost','demo03'],['driver.localhost','demo04']]) {
      await probe.goto('http://'+host+':'+port+(host === 'driver.localhost' ? '/driver/' : '/'))
      const login = await quick()
      assert.equal(login.status, localDemo ? 200 : 403)
      if (localDemo) {
        assert.equal(login.account, account)
        const result = await probe.evaluate(async () => {
          const state = (await (await fetch('/api/v1/state?d1=true')).json()).data
          const logout = await fetch('/api/v1/account/logout',{
            method:'POST', headers:{'Content-Type':'application/json'}, body:'{}',
          })
          return { plate:state.demoDriverPlate, role:state.current.role, status:logout.status }
        })
        assert.equal(result.status, 200)
        assert.equal(result.role, account==='demo03' ? '调度员' : '驾驶员')
        assert.equal(result.plate, account==='demo03' ? '粤S·T0001' : undefined)
      }
    }
    // Manual sign-in remains available with and without the local demo switch.
    await probe.goto('http://driver.localhost:'+port+'/driver/')
    await probe.getByLabel('司机账号').fill('demo04')
    await probe.getByLabel('登录密码').fill(users.get('demo04'))
    await probe.getByRole('button',{name:'登录并查看派单'}).click()
    await probe.locator('.platform .identity').waitFor()
    assert.equal((await (await probe.request.get('http://driver.localhost:'+port+'/api/v1/account')).json()).data.user.role,'驾驶员')
    await probe.getByRole('button',{name:'退出',exact:true}).click()
    await probe.getByLabel('司机账号').waitFor()
    assert.equal(await probe.getByRole('button',{name:'司机一键登录'}).count(),localDemo ? 1 : 0)
    report.push('调度和司机窗口按主机及演示开关登录，司机手动登录和退出通过')
    await open('desk3.localhost')
    const position = new URL('/api/v1/account/workspace-login',probe.url()).href
    const denied = await probe.request.post(position,{headers:{Origin:new URL(position).origin},data:{position:'grid'}})
    assert.equal(denied.status(),403)
    await open('desk1.localhost')
    const target = new URL('/api/v1/account/', probe.url()).href
    const cross = await probe.request.post(target + 'workspace-login', {headers:{Origin:new URL(home).origin},data:{}})
    assert.equal(cross.status(), 403)
    const first = await quick()
    assert.equal(first.status, localDemo ? 200 : 403)
    if (localDemo) {
      assert.equal(first.account, 'demo01')
      const previous = (await isolated.cookies()).find(cookie => cookie.name === 'WASTE_SESSION')
      assert.ok(previous.httpOnly && previous.domain === 'desk1.localhost')
      assert.equal((await quick()).account, 'demo01')
      assert.ok((await isolated.cookies()).some(cookie => cookie.value === previous.value))
      const login = await probe.request.post(target + 'login', {
        headers:{Origin:new URL(target).origin}, data:{account:'demo02',password:users.get('demo02')},
      })
      assert.equal(login.status(), 200)
      assert.equal((await quick()).status, 409)
      assert.equal((await (await probe.request.get(target.slice(0,-1))).json()).data.user.account,'demo02')
    }
  } finally {
    await isolated.close()
  }
  async function capture(p, name) {
    if (out) await p.screenshot({ path: join(out,name + '.png'), animations:'disabled' })
  }
  async function signedOut(p) {
    await p.waitForURL(url => url.pathname === '/')
    await p.locator('.portal-gallery').waitFor()
    await p.locator('.portal-login[aria-label="登录"]').waitFor()
    assert.equal(await p.locator('.workspace-flow, .workbench, .ds-screen, .moduleNav, .driver-nav').count(), 0)
  }
  async function denied(request, path) {
    const url = endpoints + path
    const response = path === 'action' ? await request.post(url, { data: {} }) : await request.get(url)
    assert.equal(response.status(), 401, path)
    assert.match(response.headers()['cache-control'], /no-store/, path)
    const result = await response.json()
    assert.equal(result.code, 'UNAUTHENTICATED', path)
    assert.equal(result.data, null, path)
  }
  async function anonymousAccess(p) {
    for (const path of ['state','models/forecast','models/dispatch?ids=PC-2612-086','trace?ref=PC-2612-086','file/unknown','action']) {
      await denied(p.request, path)
    }
    for (const path of ['ims', 'ims/', 'ims/index.html', 'app.html']) {
      const response = await p.request.get(home + path, { maxRedirects: 0 })
      assert.equal(response.status(), 302, path)
      assert.equal(new URL(response.headers().location, home).href, home + '#login', path)
    }
    const account = p.locator('.account-dialog input[name=account]')
    for (const path of ['ims/#workbench', 'ims/?v=preview#supervision', 'app.html#trace/PC-2612-086']) {
      await p.goto(home + path)
      await signedOut(p)
      await account.waitFor()
      await p.keyboard.press('Escape')
      await account.waitFor({state:'detached'})
      await signedOut(p)
    }
    await p.goto(home + '#modules/supervision')
    await p.locator('.open-module').press('Enter')
    await account.waitFor()
    await signedOut(p)
    await p.getByRole('button', {name:'企业注册与认领',exact:true}).waitFor()
    await capture(p, '未登录-模块入口')
    await p.keyboard.press('Escape')
    await account.waitFor({state:'detached'})
    await p.locator('.open-module').waitFor()
    report.push('未登录业务接口拒绝访问、工作台和旧链接返回门户、模块入口提示登录、取消后保留门户通过')
    console.log(report.at(-1))
  }
  async function valid(p) {
    await p.locator('.workspace-flow > .fleet-shell:visible .workspace, .ds-screen:visible').first().waitFor()
    assert.equal(await p.locator('.section-bar nav, .deskHome, .wb-shortcuts').count(), 0)
    assert.equal(await p.locator('.module-directory, [aria-label="业务目录"], [aria-label="全部业务入口"]').count(),0)
    assert.equal(await p.locator('#rail:visible, .water-shortcut, [aria-label="业务端口"], [aria-label="四端工作台"]').count(),0)
    assert.equal(await p.locator('.workspace-flow > .fleet-shell:visible .record-deck:not(.archive-deck *)').count(),0)
    assert.doesNotMatch(await p.locator('body').innerText(), /页面加载失败|切换菜单预览/)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false, p.url())
  }
  async function visit(p, path) {
    await p.goto(base + path)
    const page = path.split('/')[0]
    await p.locator(path.startsWith('cockpit/screen') ? '.ds-screen' : '.fleet-shell[data-page="'+page+'"]:visible').first().waitFor()
    await valid(p)
  }
  const primary = (page, end) => page.locator(end === '驾驶员' ? '.driver-nav a' : '.moduleNav .nav-link')
  async function popupItems(page, trigger) {
    await trigger.click()
    const popup = page.locator('.top .nav-popup')
    await popup.waitFor()
    const bounds = await popup.boundingBox()
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width + 1, '弹出菜单不能超出视口')
    const items = await popup.locator('a').evaluateAll(anchors => anchors.map(a => [a.textContent, a.hash.slice(1)]))
    await page.keyboard.press('Escape')
    await popup.waitFor({state:'detached'})
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
    return items
  }
  async function navigation(page, end, names) {
    const links = primary(page, end)
    const headings = names.split(' ')
    assert.deepEqual(await links.allTextContents(), headings)
    const groups = []
    for (const [index, name] of headings.entries()) {
      const link = links.nth(index)
      const href = await link.getAttribute('href')
      const items = href ? [[name, href.slice(1)]] : await popupItems(page, link)
      assert.ok(href || items.length > 1, name + ' 单项应直达')
      groups.push(items)
    }
    const account = await popupItems(page, page.locator('.top .actor'))
    assert.deepEqual(account, end === '处置企业端' ? [['单位信息','companies']]
      : end === '产业中心端' ? [['我的待办','workbench']] : [])
    const bell = page.locator('.top .bell')
    if (end === '驾驶员') {
      assert.equal(await page.locator('.moduleNav,.top .bell').count(), 0)
      assert.deepEqual(groups.flat().map(([, path]) => path), ['workbench','water/pickup','water/manifest','messages'])
    } else {
      assert.equal(await page.locator('.driver-nav').count(), 0)
      assert.deepEqual(await popupItems(page, bell), ['产废企业端','处置企业端'].includes(end)
        ? [['业务通知','messages'],['关联工单','alerts']] : [['风险预警','alerts'],['业务通知','messages']])
    }
    return groups
  }
  // Reuse the same browser session so stale cookies and state from a previous role are observable.
  const desktop = await browser.newContext({ viewport:{width:1440,height:940}, reducedMotion:'reduce', locale:'zh-CN' })
  const p = await desktop.newPage()
  async function checkManualLogin(page) {
    const dialog = page.locator('.account-dialog[open]')
    const account = dialog.locator('input[name=account]')
    const password = dialog.locator('input[name=password]')
    await account.waitFor()
    assert.equal(await account.inputValue(), '')
    assert.equal(await password.getAttribute('type'), 'password')
    assert.ok(!(await password.inputValue()), '普通登录不应自动填写密码')
    assert.equal(await dialog.locator('.account-ends, .account-window-info').count(), 0)
    assert.doesNotMatch(await dialog.innerText(), /选择演示端|产废企业端|处置企业端|环境局端|产业中心端/)
    await dialog.getByRole('button', {name:'多端协作',exact:true}).waitFor()
  }
  p.on('pageerror',e => errors.push(e.message))
  p.on('request',req => {
    if (new URL(req.url()).pathname === '/api/v1/account/demo-pin') errors.push('普通登录不应请求演示密码')
  })
  p.setDefaultTimeout(6500)
  await anonymousAccess(p)
  for (const n of [1,2,3,4]) {
    await p.goto('http://desk'+n+'.localhost:'+port+'/#login')
    await checkManualLogin(p)
  }
  await p.goto(home + '#login')
  await checkManualLogin(p)
  await capture(p,'账号登录')
  if (out) await p.locator('.account-dialog').screenshot({ path:join(out,'登录框.png'),animations:'disabled' })
  await p.getByRole('button', {name:'多端协作',exact:true}).press('Enter')
  const links = p.locator('.account-workspaces a')
  await links.first().waitFor()
  const expected = [1,2,3,4].map(n => 'http://desk'+n+'.localhost:'+port+'/#'+(localDemo ? 'join' : 'login'))
  expected.push('http://driver.localhost:'+port+(localDemo ? '/#join' : '/driver/'))
  assert.deepEqual(await links.evaluateAll(items => items.map(item => item.href)), expected)
  await capture(p,'多端协作')
  await p.keyboard.press('Escape')
  await checkManualLogin(p)
  await p.keyboard.press('Escape')
  for (const [account, end, landing, names] of roles) {
    if (!users.has(account)) {
      assert.ok(['demo10','demo11'].includes(account), '缺少预设岗位 '+account)
      continue
    }
    console.log('Verifying', account, end, landing)
    await p.goto(home)
    await signedOut(p)
    await p.locator('.portal-login').click()
    await checkManualLogin(p)
    await p.locator('form input[name=account]').fill(localDemo && account==='demo04' ? '司机' : account)
    await p.locator('form input[name=password]').fill(users.get(account))
    await p.locator('button.account-primary[type=submit]').click()
    await p.getByRole('button',{name:'进入工作台'}).click()
    await p.waitForURL(at(landing))
    await p.locator('.top[data-end="'+end+'"]').waitFor()
    await valid(p)
    const state = await p.request.get(endpoints + 'state?d1=true')
    assert.equal(state.status(), 200)
    assert.match(state.headers()['cache-control'], /no-store/)
    const data = (await state.json()).data
    assert.equal(data.current.account, account)
    for (const key of ['batches', 'wastes', 'reagents', 'checks'])
      assert.deepEqual(data.data[key], [], 'D-1 应移除旧业务数据 ' + key)
    if (end === '环境局端') {
      assert.ok(data.data.companies.length)
      const city = localDemo && ['demo02', 'demo06', 'demo07'].includes(account)
      const zones = city ? ['东莞市', '东部园区', '西部园区', '北部园区'] : [data.current.zone]
      if (city) {
        assert.equal(data.current.zone, '东莞市')
        assert.equal(data.demoJurisdiction, '东莞市')
        assert.equal(data.data.companies.length, 50)
      } else assert.ok(!data.demoJurisdiction)
      for (const key of ['companies', 'dossiers', 'alerts', 'contracts', 'vehicles'])
        assert.ok(data.data[key].every(row => zones.includes(row.zone)), key + ' 须限定在辖区内')
    }
    if (account==='demo04') {
      assert.ok(data.data.batches.length + data.data.dossiers.length > 0)
      for (const task of [...data.data.batches,...data.data.dossiers]) assert.equal(task.driver,data.current.name)
      assert.equal(data.data.contracts.length,0)
    }
    if (account==='demo03') assert.equal(data.data.users.length,0)
    if (end==='产业中心端') {
      const completeness=data.data.companies.map(row=>{
        assert.ok(Array.isArray(row.archiveMissing))
        if (account!=='demo00') assert.ok(!row.contact && !row.phone && !row.address)
        return [row.id,row.archiveMissing]
      })
      if (snapshots.has('完整率')) assert.deepEqual(completeness,snapshots.get('完整率'))
      else snapshots.set('完整率',completeness)
    }
    const groups = await navigation(p, end, names)
    if (snapshots.has(end)) assert.deepEqual(groups, snapshots.get(end), end+' 同端各级菜单')
    else snapshots.set(end, groups)
    assert.doesNotMatch(await p.locator('header.top').innerText(), /危废|实验室|演练|全市档案/)
    await p.keyboard.press('/')
    await p.locator('#finder').waitFor()
    assert.equal(await p.locator('#matches button').count(), 0)
    await p.locator('#finder').fill('   ')
    assert.equal(await p.locator('#matches button').count(), 0)
    await p.locator('#finder').clear()
    await p.keyboard.press('Escape')
    await p.locator('#finder').waitFor({ state: 'detached' })
    const label = account in aliases ? end : end+'-'+data.current.role+'-'+account
    await capture(p,label)
    await p.reload()
    await p.locator('.top[data-end="'+end+'"]').waitFor()
    assert.ok(at(landing)(new URL(p.url())))
    for (const [index, items] of groups.entries()) {
      const path = items[0][1]
      if(path === landing) continue
      const link = primary(p,end).nth(index)
      await link.click()
      if (items.length > 1) await p.locator('.moduleNav .nav-popup a[href="#'+path+'"]').click()
      await p.waitForURL(at(path))
      await p.locator('.top .nav-popup').waitFor({state:'detached'})
      await p.locator('.moduleNav .nav-link[aria-current], .driver-nav a[aria-current]')
        .filter({hasText:names.split(' ')[index]}).waitFor()
      await valid(p)
    }
    for (const path of ['lab','tasks','batches','anomalies','mobile','checks']) {
      await p.goto(base + path)
      await p.waitForURL(at(landing))
      assert.equal(await p.locator('[data-page="' + path + '"]').count(), 0)
    }
    if (end !== '产业中心端') {
      await p.goto(base+'users')
      await p.waitForURL(at(landing))
      assert.equal(await p.locator('[data-page=users]').count(),0)
    }
    await visit(p,'workbench')
    await p.locator('.workbench').waitFor()
    await p.locator('.workbench [data-water-action=inbox]').waitFor()
    if (end === '产废企业端') await p.locator('.workbench a[href="#water/pickup"]').waitFor()
    await capture(p,label+'-待办')
    await visit(p,end === '处置企业端' ? 'outfall/pickup' : 'water/pickup')
    await p.locator('.ww-desk[data-water-kind=pickup]').waitFor()
    await capture(p,label+'-收水')
    await p.setViewportSize({ width:390,height:844 })
    await valid(p)
    assert.deepEqual(await navigation(p, end, names), groups, end+' 手机与桌面菜单一致')
    await capture(p,label+'-手机')
    if (end === '驾驶员') {
      await p.locator('.driver-nav a[href="#water/manifest"]').click()
      const views = p.locator('.fleet-shell:visible .driver-manifest-views')
      await views.locator('a[href="#traceability"]').click()
      await p.locator('.fleet-shell:visible[data-page=traceability] .tg-root').waitFor()
      await p.locator('.driver-nav a[aria-current][href="#water/manifest"]').waitFor()
      await views.locator('a[href="#water/manifest"]').click()
      await p.waitForURL(at('water/manifest'))
      await valid(p)
    }
    await p.setViewportSize({width:1440,height:940})
    const other = account === 'demo02' ? await desktop.newPage() : null
    if (other) {
      other.setDefaultTimeout(6500)
      other.on('pageerror', e => errors.push(e.message))
      await visit(other, 'supervision')
    }
    await p.locator('.top .actor').click()
    await p.locator('.top .nav-popup').getByRole('button',{name:'个人中心',exact:true}).click()
    if (localDemo && account in aliases) await p.locator('.account-dialog dd').filter({hasText:account}).waitFor()
    await p.locator('.account-dialog').getByRole('button', {name:'退出登录',exact:true}).click()
    await signedOut(p)
    await denied(p.request, 'state')
    if (other) {
      await signedOut(other)
      await other.close()
      report.push('退出后另一标签页的监管总览返回门户通过')
    }
    await p.goBack({waitUntil:'commit'})
    await signedOut(p)
    await p.reload()
    await signedOut(p)
    const line = [label, '#'+landing, names, '门户登录、刷新、一级模块、工作台、收水联单、手机宽度、退出后回退和刷新通过'].join('　')
    console.log(line)
    report.push(line)
  }
  await desktop.close()
  if (localDemo) {
    const p = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',locale:'zh-CN'})
    p.setDefaultTimeout(7500)
    p.on('pageerror',e => errors.push(e.message))
    await p.goto(home + '#modules/dispatch')
    await p.locator('.open-module').tap()
    await signedOut(p)
    await checkManualLogin(p)
    await p.locator('input[name=account]').fill(aliases.demo01)
    assert.ok(!(await p.locator('input[name=password]').inputValue()))
    await capture(p,'门户手机登录')
    await p.locator('input[name=password]').fill(users.get('demo01'))
    await p.locator('button.account-primary[type=submit]').click()
    await p.getByRole('button',{name:'进入工作台'}).click()
    await p.waitForURL(at('workbench'))
    await p.locator('.top[data-end="产废企业端"]').waitFor()
    await p.close()
    // Exercise the existing password-change API in this temporary database only.
    const local = await browser.newContext()
    const submit = (path, data) => local.request.post(api+'/'+path,{data})
    const id = 'demo08', old = users.get(id), updated = randomUUID()
    assert.equal((await submit('login',{account:id,password:old})).status(),200)
    assert.equal((await submit('update',{currentPassword:old,password:updated})).status(),200)
    assert.equal((await submit('logout',{})).status(),200)
    const changed = await pinRequest(aliases[id])
    assert.equal(changed.status, 200)
    assert.match(changed.headers.get('cache-control'), /no-store/)
    assert.equal((await changed.json()).data, null)
    const form = await local.newPage()
    await form.goto(home + '#login')
    await checkManualLogin(form)
    await form.locator('input[name=account]').fill(aliases[id])
    assert.ok(!(await form.locator('input[name=password]').inputValue()))
    await form.close()
    assert.equal((await submit('login',{account:aliases[id],password:old})).status(),401)
    assert.equal((await submit('login',{account:'中心',password:updated})).status(),200)
    assert.ok(!(await readFile(join(dir,file),'utf8')).includes(id+'\t'))
    // A previous preview may already have saved the same public default through the password form.
    const restored = await submit('update',{currentPassword:updated,password:old})
    assert.equal(restored.status(),200)
    assert.equal((await restored.json()).data.user.initial,false)
    assert.equal((await submit('logout',{})).status(),200)
    assert.ok((await (await pinRequest(aliases[id])).json()).data === old)
    const returning = await local.newPage()
    await returning.goto(home + '#login')
    await checkManualLogin(returning)
    await returning.locator('input[name=account]').fill(aliases[id])
    await returning.locator('input[name=password]').fill(old)
    await returning.locator('button.account-primary[type=submit]').click()
    await returning.waitForURL(at('analysis'))
    await returning.locator('.top[data-end="产业中心端"]').waitFor()
    // An operator who set a personal password must not remain available for quick sign-in.
    for (const [host,account] of [['driver.localhost','demo04'],['desk4.localhost','demo03']]) {
      const password = randomUUID()
      assert.equal((await submit('login',{account,password:users.get(account)})).status(),200)
      assert.equal((await submit('update',{currentPassword:users.get(account),password})).status(),200)
      await submit('logout',{})
      const latest = (await (await fetch(api)).json()).data
      assert.ok(!latest.workspaceHosts.includes(host))
      const url = 'http://' + host + ':' + port
      const quick = await local.request.post(url+'/api/v1/account/workspace-login',{headers:{Origin:url},data:{}})
      assert.equal(quick.status(),403)
      assert.equal((await submit('login',{account,password})).status(),200)
      await submit('logout',{})
    }
    await local.close()
    report.push('普通登录、独立多端协作、手机输入、改密失效及恢复固定密码后登录通过')
    console.log(report.at(-1))
  }
  assert.deepEqual(errors,[])
  if(out) await writeFile(join(out,'复验记录.txt'), report.join('\n')+'\n', 'utf8')
} finally {
  await browser?.close()
  if(server.exitCode == null) {
    const end = once(server,'exit')
    server.kill()
    await end
  }
  await rm(dir, {recursive:true, force:true, maxRetries:4})
}
