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
const aliases = {demo01:'产废企业端', demo05:'处置企业端', demo02:'环境分局端', demo08:'产业中心端'}
const ends = [
  ['产废企业端','workbench','企业档案 产废申报 收运预约 联单追溯 台账报表 消息中心'],
  ['处置企业端','cockpit/screen','基础档案 业务受理 收运调度 处置管理 运营分析 消息中心'],
  ['环境分局端','supervision','辖区档案 业务审批 源头溯源 收运监管 智能校验与监管 统计分析'],
  ['产业中心端','analysis','基础档案 源头溯源 收运调度 智能校验与监管 运营分析 平台管理'],
]
const roles = [['demo01',0],['demo05',1],['demo02',2],['demo08',3],['demo04',1],
  ['demo03',3],['demo06',2],['demo07',2],['demo00',3],['demo09',2],['demo10',2],['demo11',2]]
  .map(([account, end]) => [account,...ends[end]])
const snapshots = new Map()
const choose = (page, id) => page.getByRole('group', {name:'选择演示端'}).getByRole('button', {name:aliases[id],exact:true})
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
    for (const name of ['产业中心-管理员','环境分局-复核','处置企业-司机','司机','产业中心-运维','demo00'])
      assert.equal((await (await pinRequest(name)).json()).data, null)
    assert.equal(new Set(users.values()).size, users.size)
    for (const [id, value] of users) {
      assert.ok(id in aliases ? value === '123456' + id.slice(-2) : value.length >= 16, id + ' credential type')
      assert.ok(!JSON.stringify(profile).includes(value))
      if (id in aliases) assert.equal(profile.demoLogins[id], aliases[id])
    }
  } else {
    assert.equal((await pinRequest(aliases.demo01)).status, 403)
    assert.equal(Object.keys(profile.demoLogins ?? {}).length, 0)
    assert.ok([...users.values()].every(value => value.length >= 16))
  }
  browser = await chromium.launch({channel: process.env.WASTE_BROWSER || 'msedge', headless:true})
  async function capture(p, name) {
    if (out) await p.screenshot({ path: join(out,name + '.png'), animations:'disabled' })
  }
  async function signedOut(p) {
    await p.waitForURL(url => url.pathname === '/')
    await p.locator('.portal-gallery').waitFor()
    await p.locator('.portal-login[aria-label="登录"]').waitFor()
    assert.equal(await p.locator('.workspace-flow, .workbench, .ds-screen, .moduleNav').count(), 0)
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
  // Reuse the same browser session so stale cookies and state from a previous role are observable.
  const desktop = await browser.newContext({ viewport:{width:1440,height:940}, reducedMotion:'reduce', locale:'zh-CN' })
  const p = await desktop.newPage()
  async function checkFilled(page, account) {
    await choose(page,account).click()
    await page.getByText('已自动填写演示密码，点击“登录”即可。', {exact:true}).waitFor()
    const password = page.locator('form input[name=password]')
    assert.equal(await password.getAttribute('type'), 'password')
    assert.equal(await page.locator('form input[name=account]').inputValue(), account)
    assert.ok((await password.inputValue()) === users.get(account), '应填入所选端的固定演示密码')
  }
  p.on('pageerror',e => errors.push(e.message))
  p.setDefaultTimeout(6500)
  await anonymousAccess(p)
  if (localDemo) {
    await p.goto(home + '#login')
    const chooser = p.getByRole('group', {name:'选择演示端'})
    await chooser.waitFor()
    assert.deepEqual(await chooser.locator('button').allTextContents(), Object.values(aliases))
    await capture(p,'四端登录')
    if (out) await p.locator('.account-dialog').screenshot({ path:join(out,'登录框.png'),animations:'disabled' })
    const password = p.locator('form input[name=password]')
    const route = api + '/demo-pin'
    await p.route(route, async request => {
      await wait(240)
      await request.fulfill({json:{ code:'0', data:users.get('demo05') }})
    }, {times:1})
    await Promise.all([p.waitForRequest(route), choose(p,'demo05').press('Enter')])
    await checkFilled(p, 'demo01')
    await wait(280)
    assert.ok((await password.inputValue()) === users.get('demo01'), '迟到的响应不能覆盖新岗位')
    await p.route(route, async request => {
      await wait(240)
      await request.fulfill({json:{code:'0',data:users.get('demo05')}})
    }, {times:1})
    await Promise.all([p.waitForRequest(route), choose(p,'demo05').click()])
    await password.fill('manual')
    await wait(280)
    assert.equal(await password.inputValue(), 'manual', '迟到的响应不能替换手动输入')
    await p.route(route, request => request.abort(), {times:1})
    await choose(p,'demo02').press('Space')
    await p.getByText('自动填写失败，请重试或手动输入密码。', {exact:true}).waitFor()
    assert.ok(!(await password.inputValue()))
    await password.fill('manual')
    await choose(p,'demo02').click()
    assert.ok(!(await password.inputValue()))
    await p.keyboard.press('Escape')
  }
  for (const [account, end, landing, names] of roles) {
    if (!users.has(account)) {
      assert.ok(['demo10','demo11'].includes(account), '缺少预设岗位 '+account)
      continue
    }
    console.log('Verifying', account, end, landing)
    await p.goto(home)
    await signedOut(p)
    await p.locator('.portal-login').click()
    const selector = p.getByRole('group', {name:'选择演示端'})
    const field = p.locator('form input[name=account]')
    await field.waitFor()
    if (localDemo && account in aliases) {
      if (account === 'demo01') {
        await checkFilled(p, 'demo05')
        await field.fill('手动输入')
        assert.equal(await selector.locator('[aria-pressed=true]').count(), 0)
        assert.ok(!(await p.locator('form input[name=password]').inputValue()))
        await checkFilled(p, 'demo02')
      }
      await checkFilled(p, account)
      assert.equal(await field.inputValue(), account)
      assert.equal(await choose(p,account).getAttribute('aria-pressed'), 'true')
      await capture(p, aliases[account]+'-登录')
    } else {
      assert.equal(await selector.count(), Number(localDemo))
      await field.fill(localDemo && account==='demo04' ? '司机' : account)
      await p.locator('form input[name=password]').fill(users.get(account))
    }
    await p.locator('button.account-primary[type=submit]').click()
    await p.getByRole('button',{name:'进入工作台'}).click()
    await p.waitForURL(at(landing))
    await p.locator('.top[data-end="'+end+'"]').waitFor()
    await valid(p)
    const state = await p.request.get(endpoints + 'state')
    assert.equal(state.status(), 200)
    assert.match(state.headers()['cache-control'], /no-store/)
    const data = (await state.json()).data
    assert.equal(data.current.account, account)
    if (end==='环境分局端') assert.ok(data.data.batches.every(b=>b.zone===data.current.zone))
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
    assert.deepEqual(await p.locator('.moduleNav a').allTextContents(), names.split(' '))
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
    const paths = await p.locator('.moduleNav a').evaluateAll(links=>links.map(a=>a.hash.slice(1)))
    for(const path of paths) {
      if(path === landing) continue
      await p.locator('.moduleNav a[href="#'+path+'"]').click()
      await p.waitForURL(at(path))
      await valid(p)
    }
    if (end !== '产业中心端') {
      await p.goto(base+'users')
      await p.waitForURL(at(landing))
      assert.equal(await p.locator('[data-page=users]').count(),0)
    }
    await visit(p,'workbench')
    await p.locator('.workbench[data-end="'+end+'"]').waitFor()
    const links = await p.locator('.workbench .wb-shortcuts :is(a,button), .moduleNav a').evaluateAll(
      nodes=>nodes.map(n=>[n.textContent,n.getAttribute('href')||n.dataset.waterAction]))
    if (snapshots.has(end)) assert.deepEqual(links,snapshots.get(end),end+' 同端菜单和常用业务')
    else snapshots.set(end,links)
    await capture(p,label+'-待办')
    await visit(p,'outfall/pickup')
    await p.locator('.ww-desk[data-water-kind=pickup]').waitFor()
    await capture(p,label+'-收水')
    await p.setViewportSize({ width:390,height:844 })
    await valid(p)
    await capture(p,label+'-手机')
    await p.setViewportSize({width:1440,height:940})
    const other = account === 'demo02' ? await desktop.newPage() : null
    if (other) {
      other.setDefaultTimeout(6500)
      other.on('pageerror', e => errors.push(e.message))
      await visit(other, 'supervision')
    }
    await p.locator('.top .actor').click()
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
    await choose(p,'demo05').tap()
    await p.getByText('已自动填写演示密码，点击“登录”即可。', {exact:true}).waitFor()
    await capture(p,'手机四端')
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
    await checkFilled(form, 'demo05')
    await choose(form,id).click()
    await form.getByText('请输入该账号当前使用的密码。', {exact:true}).waitFor()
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
    await checkFilled(returning,id)
    await returning.locator('button.account-primary[type=submit]').click()
    await returning.waitForURL(at('analysis'))
    await returning.locator('.top[data-end="产业中心端"]').waitFor()
    await local.close()
    report.push('四端固定账号自动填写、同端菜单、切换、失败回退、手机输入、改密失效及恢复固定密码后登录通过')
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
