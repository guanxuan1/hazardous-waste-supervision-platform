import { registrationProofs, fillRegistrationProofs, samplePdf } from './fixtures/registration-materials.mjs'
// Run after building both frontends and the backend. Start a private server and exercise only a new temporary database.
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, writeFile, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { once } from 'node:events'

import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
let browser
const dir = await mkdtemp(join(tmpdir(), 'waste-registration-'))
const server = spawn(
  'java',
  [
    '-jar',
    'backend/waste-bootstrap/target/waste-bootstrap.jar',
    '--server.address=127.0.0.1',
    '--server.port=0',
    '--waste.portal=' + join(process.cwd(), 'frontend', 'dist'),
    '--waste.ims=' + join(process.cwd(), 'ims', 'dist'),
    '--waste.initial-dir=' + dir,
    '--waste.db=' + join(dir, 'demo.sqlite3'),
  ],
  // The existing company claimed below belongs to the original park dataset.
  { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'park' } },
)
let logs = ''
server.stdout.on('data', (chunk) => {
  logs += chunk
})
server.stderr.on('data', (chunk) => {
  logs += chunk
})
try {
  for (let i = 0; i < 250 && !logs.includes('Started WasteApplication') && server.exitCode == null; i++)
    await wait(100)
  const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port, logs)
  const base = 'http://127.0.0.1:' + port + '/api/v1/'
  const file = (await readdir(dir)).find((n) => n.startsWith('platform-') && n.endsWith('.txt'))
  const users = new Map(
    (await readFile(join(dir, file), 'utf8'))
      .trim()
      .split(/\r?\n/)
      .slice(4)
      .map((line) => line.split('\t')),
  )

  browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
  const output = process.env.WASTE_CHECK_OUTPUT
  if (output) await mkdir(output, { recursive: true })
  const errors = [], results = []
  const opened = () => browser.newPage({ viewport: { width: 1440, height: 920 }, reducedMotion: 'reduce', locale: 'zh-CN' })
  const [page, staff, outsider] = await Promise.all([opened(), opened(), opened()])
  for (const p of [page, staff, outsider]) {
    p.on('pageerror', e => errors.push(e.message))
    p.setDefaultTimeout(10000)
  }
  const snap = async (p, name) => {
    if (!output) return
    await wait(200)
    const mask = name.startsWith('10-') ? [] : [p.locator(
      'input[type=password]:visible,input[name=phone]:visible,input[name=code]:visible,input[name=creditCode]:visible,.verify-line + [role=status],.entry-review form p:first-child'
    )]
    await p.screenshot({ path: join(output, name + '.png'), mask, maskColor: '#24434b' })
  }
  const check = text => { results.push(text); console.log(text) }
  const api = async (p, path, data, status = 200) => {
    const res = data ? await p.request.post(base + path, { data }) : await p.request.get(base + path)
    const json = await res.json()
    assert.equal(res.status(), status, path + ' · ' + json.message)
    return json.data
  }
  const btn = (p, name) => p.getByRole('button', { name, exact: true })
  const field = (p, name) => p.locator('dialog[open] [name="' + name + '"]')
  const home = new URL(base).origin
  const start = async (p, name) => {
    await p.goto(home)
    await p.locator('.portal-login:visible').first().click()
    if (name) await btn(p,name).click()
  }
  const login = async (p, account, password) => {
    await start(p)
    await field(p,'account').fill(account)
    await field(p,'password').fill(password)
    const [response] = await Promise.all([
      p.waitForResponse(base + 'account/login'),
      btn(p.locator('dialog[open]'),'登录').click(),
    ])
    assert.equal(response.status(), 200)
    // A non-initial account can already be navigating away from the login document.
    const {user} = await api(p, 'account')
    if (user.initial) await btn(p,'进入工作台').click()
    const landing = p === staff ? '**/ims/#supervision' : '**/ims/#workbench'
    await p.waitForURL(landing)
  }
  const org = '演示清源电子制造有限公司'
  const creditCode = '91441900123456789X'
  const mobile = '13000000001'
  const password = randomUUID()
  await start(page)
  await field(page,'account').fill(creditCode)
  await field(page,'password').fill(password)
  await page.mouse.click(4, 4)
  assert.equal(await field(page,'account').inputValue(), creditCode)
  assert.equal(await field(page,'password').inputValue(), password)
  await btn(page,'企业注册与认领').click()
  for (const [key,v] of Object.entries({company:org,creditCode, contact:'演示经办',address:'演示镇街 1 号',phone:mobile})) await field(page,key).fill(v)
  await field(page,'zone').selectOption('东部园区')
  await field(page,'password').fill(password)
  await field(page,'code').fill('123456')
  await btn(page.locator('dialog[open]'),'关闭').click()
  await start(page,'企业注册与认领')
  assert.equal(await field(page,'company').inputValue(),org)
  assert.equal(await field(page,'phone').inputValue(),mobile)
  assert.equal(await field(page,'password').inputValue(),'')
  assert.equal(await field(page,'code').inputValue(),'')
  await field(page,'zone').locator('option').filter({hasText:'东部园区'}).waitFor({state:'attached'})
  assert.equal(await field(page,'zone').inputValue(),'东部园区')
  check('登录框点击遮罩保留输入，注册重开自动恢复基本信息，不恢复密码和验证码。')
  await field(page,'password').fill(password)
  await fillRegistrationProofs(key=>field(page,key))
  await page.mouse.click(4, 4)
  assert.equal(await field(page,'password').inputValue(),password)
  for (const name of ['license','authorization']) assert.equal(await field(page,name).evaluate(el=>el.files.length),1)
  await btn(page,'暂存入驻资料').click()
  await page.getByText(/已在本窗口暂存/).waitFor()
  await page.reload()
  await start(page,'企业注册与认领')
  assert.equal(await field(page,'company').inputValue(),org)
  assert.equal(await field(page,'password').inputValue(),'')
  await page.getByText('已存 license.pdf').waitFor()
  await field(page,'zone').locator('option').filter({hasText:'东部园区'}).waitFor({state:'attached'})
  assert.equal(await field(page,'zone').inputValue(),'东部园区')
  check('入驻分段保存与重载，证件可沿用，密码不暂存。')
  await btn(page,'获取模拟码').click()
  const sms = await page.locator('dialog .account-notice').innerText()
  assert.match(sms,/模拟验证码 [0-9]{6}/)
  await field(page,'code').fill(sms.match(/\d{6}/)[0])
  await field(page,'password').fill(password)
  await field(page,'confirm').fill(password)
  await field(page,'terms').check()
  await snap(page,'01-注册与模拟验证')
  await btn(page,'提交注册与认领').click()
  const receipt = await page.locator('dialog .account-badge').innerText()
  assert.match(receipt, /新企业注册 · 审核中/)
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('d1.registration.draft.'))),false)
  const id = receipt.match(/ZR-\d+-\d+/)[0]
  await snap(page, '02-企业入驻回执')
  await api(page, 'account/login', {account:creditCode, password}, 401)
  await api(page, 'account/progress', {id,password:randomUUID()}, 401)
  assert.equal((await api(page,'account')).user,null)
  await api(page, 'state', undefined, 401)
  const apply = async (company, credit, expected) => {
    const simulated = await api(page,'account/sms',{phone:mobile,purpose:'register'})
    return await api(page,'account/register',{...registrationProofs(),company,creditCode:credit,contact:'演示经办',zone:'东部园区',address:'演示地址',phone:mobile,password,confirm:password,terms:true,code:simulated.code,ticket:simulated.ticket},expected)
  }
  await apply(org, creditCode, 409)
  await apply('另一家虚构企业', creditCode, 409)
  await apply(org, '91441900123456780X', 409)
  check('企业入驻、受理回执、重复信用代码拦截、未核验不可进入工作台。')
  await login(staff,'demo02',users.get('demo02'))
  const hub = p => p.locator('dialog.water-hub[open]')
  const desk = p => p.locator('.fleet-shell[data-page=workbench]:visible .workbench')
  const dismiss = async p => {
    await p.keyboard.press('Escape')
    await hub(p).waitFor({state:'hidden'})
  }
  await staff.locator('header.top[data-end="环境局端"]').waitFor()
  await staff.locator('.sv-water-registration').waitFor()
  await snap(staff,'02a-审批员登录直达监管总览')
  await staff.locator('.sv-water-registration').click()
  const originalUrl=base+'account/registration-file/'+id+'/license'
  const proof=await staff.request.get(originalUrl)
  assert.equal(proof.status(),200)
  assert.equal((await proof.body()).subarray(0,5).toString(),'%PDF-')
  assert.equal((await outsider.request.get(originalUrl)).status(),401)
  assert.equal(JSON.stringify(await api(staff,'account/registrations')).includes('data:application/pdf'),false)
  check('仅授权审核岗可下载原件，申请清单不包含附件正文。')
  const review = async (target, decision, note, name) => {
    await btn(staff,'刷新入驻申请').click()
    const row = hub(staff).locator('.entry-review details').filter({hasText:target})
    await row.waitFor()
    if(!await row.evaluate(el=>el.open)) await row.locator('summary').click()
    await row.getByLabel('核验结果').selectOption({ label:decision })
    await row.getByLabel('核验依据或退回原因').fill(note)
    if(decision === '通过审核') await row.locator('[name=checked]').check()
    await row.locator('form').scrollIntoViewIfNeeded()
    if(name) await snap(staff,name)
    await btn(row,'提交核验结果').click()
    await staff.locator('.entry-review [role=status]').filter({hasText:target}).filter({hasText:decision}).waitFor()
    await row.waitFor({state:'detached'})
  }
  await review(id, '退回修改', '授权书信息不符，请重新上传并补充街道和门牌号', '03-属地核验退回')
  await start(page,'申请人登录')
  await field(page,'id').fill(id)
  await field(page,'password').fill(password)
  await btn(page,'查看申请').click()
  await page.getByText('授权书信息不符，请重新上传并补充街道和门牌号',{exact:true}).waitFor()
  await field(page,'address').fill('演示镇街 1 号 101 室')
  await field(page,'password').fill(password)
  assert.ok(await field(page,'authorization').evaluate(input=>input.required))
  await field(page,'authorization').setInputFiles({name:'authorization2.pdf',mimeType:'application/pdf',buffer:samplePdf('amended')})
  await snap(page,'04-申请人补正')
  await btn(page,'补正并重新提交').click()
  await page.locator('dialog .account-badge').filter({hasText:'审核中'}).waitFor()
  const corrected=(await api(staff,'account/registrations')).find(r=>r.id===id)
  assert.equal(corrected.authorization.materialVersion,2)
  assert.equal(corrected.license.materialVersion,1)
  await dismiss(staff)
  await staff.locator('.moduleNav .nav-link').filter({hasText:'业务审批'}).click()
  await staff.locator('.moduleNav .nav-popup a[href="#workbench"]').filter({hasText:'审批待办'}).click()
  await staff.locator('.moduleNav .nav-popup').waitFor({state:'detached'})
  await desk(staff).getByLabel('搜索待办').fill(id)
  const pending = desk(staff).locator('[data-work-id="'+id+'"]')
  await pending.waitFor()
  assert.ok((await pending.innerText()).includes(org))
  await snap(staff,'04a-原编号进入分局待办')
  await pending.locator('button').click()
  await hub(staff).locator('.entry-review details[open]').filter({hasText:id}).waitFor()
  await review(id, '通过审核', '已核对测试主体授权和地址', '05-审核绑定企业')
  await pending.waitFor({state:'detached'})
  await snap(staff,'05b-分局核验通过并移出待办')
  assert.equal(new URL(staff.url()).hash,'#workbench')
  check('审批员登录后在监管总览退回，补正单进入分局待办，点击原单直达核验并在通过后移出待办。')
  const result = await api(page, 'account/progress', {id,password})
  assert.equal(result.status,'通过审核')
  assert.match(result.companyId,/^QY-/)
  await login(page,creditCode,password)
  const me = (await api(page,'account')).user
  assert.equal(me.companyId,result.companyId)
  assert.equal(me.type,'company')
  const scoped = (await api(page,'state')).data
  assert.equal(scoped.companies.filter(r=>r.name===org).length,1)
  const startFiling = desk(page).getByRole('button',{name:/填写基本信息/})
  await startFiling.waitFor()
  assert.equal(await desk(page).getAttribute('data-end'),'产废企业端')
  assert.equal(await desk(page).locator('[data-water-action=registration]').count(),0)
  assert.equal(await page.locator('nav[aria-label="业务端口"],.ports').count(),0)
  await snap(page,'06-开户后直达企业业务总览')
  await startFiling.click()
  await hub(page).locator('[data-water-tab=filing][aria-current=page]').waitFor()
  assert.equal(await hub(page).locator('[data-water-tab=registration]').count(),0)
  assert.equal(new URL(page.url()).hash,'#workbench')
  await snap(page,'06b-企业首页办理基本信息')
  await dismiss(page)
  await page.locator('.moduleNav .nav-link').filter({hasText:'企业档案'}).click()
  await page.locator('.moduleNav .nav-popup a[href="#water/filing"]').filter({hasText:'入驻与报备'}).click()
  await page.locator('.ww-desk[data-water-kind=filing]:visible').waitFor()
  assert.equal(new URL(page.url()).hash,'#water/filing')
  await page.locator('.moduleNav .nav-link[href="#workbench"]').click()
  await startFiling.waitFor()
  check('审批员退回、申请人登录补正、原编号重提、属地批准、唯一企业主档案及企业登录分流。')

  const applicant = await opened()
  await api(outsider, 'account/login', {account:'demo10',password:users.get('demo10')})
  assert.equal((await api(outsider,'account/registrations')).length,0)
  await api(page,'account/registrations',undefined,403)
  const claimCode = '91441900123456781X'
  const claimName = '京源新材料有限公司'
  const claim = await apply(claimName,claimCode,200)
  assert.equal(claim.kind,'存量认领')
  assert.ok(!claim.companyId)
  await api(applicant,'account/login',{account:claimCode,password},401)
  const reviewBody = {id:claim.id, revision:claim.revision,decision:'通过审核',note:'模拟授权已核对',checked:true}
  await api(staff, 'account/review', {...reviewBody,checked:false},400)
  assert.ok(!(await api(outsider,'account/registrations')).some(r=>r.id===claim.id))
  await api(outsider,'account/review',reviewBody,403)
  await review(claim.id,'通过审核','已核对存量企业授权','07-存量企业认领')
  await api(staff,'account/review',reviewBody,409)
  const claimUser = (await api(applicant,'account/login',{account:claimCode,password})).user
  assert.equal(claimUser.type,'employee')
  assert.equal(claimUser.company,claimName)
  const original = (await api(applicant,'state')).data.companies.filter(c => c.name===claimName)
  assert.equal(original.length,1)
  assert.equal(claimUser.companyId,original[0].id)
  check('存量主体先核验后绑定经办员，未核验无访问权。跨区收件隔离、非审批岗限制、重复核验拦截。')
  const recover = await opened()
  await recover.setViewportSize({width:390,height:844})
  await start(recover,'找回密码')
  const replacement = randomUUID()
  await field(recover,'account').fill(creditCode)
  await field(recover,'phone').fill(mobile)
  await btn(recover,'获取模拟码').click()
  const verification = await recover.locator('dialog .account-notice').innerText()
  await field(recover,'code').fill(verification.match(/\d{6}/)[0])
  await field(recover,'password').fill(replacement)
  await field(recover,'confirm').fill(replacement)
  await btn(recover,'提交找回申请').click()
  const request = await recover.locator('dialog .account-badge').innerText()
  assert.match(request,/找回密码 · 审核中/)
  await snap(recover,'08-手机找回受理')
  const resetId = request.match(/ZR-\d+-\d+/)[0]
  await api(recover,'account/login',{account:creditCode,password:replacement},401)
  const before = await api(recover,'account/progress',{id:resetId,password:replacement})
  assert.ok(!('company' in before) && !('phone' in before))
  assert.ok(!(await api(outsider,'account/registrations')).some(r=>r.id===resetId))
  await api(outsider,'account/review',{...reviewBody,id:resetId,revision:before.revision},403)
  await review(resetId,'通过审核','人工核验模拟身份','09-人工核验找回')
  assert.equal((await api(page,'account')).user,null)
  await api(page, 'state', undefined, 401)
  await page.goto(home + '/app.html#workbench')
  await page.waitForURL(url => url.pathname === '/')
  await field(page,'account').waitFor()
  assert.equal(await page.locator('.moduleNav,.workbench').count(),0)
  check('找回获批后原会话无权查看业务，旧收藏返回门户登录框。')
  const nextLogin = await api(recover,'account/login',{account:creditCode,password:replacement})
  assert.equal(nextLogin.user.companyId,me.companyId)
  check('移动端找回申请经属地人工核验后生效，旧会话失效，登录后仍为同一企业。')
  await api(recover,'account/update', {currentPassword:replacement, account:'demo-renamed-business'})
  await apply(org, creditCode, 409)
  check('正式账号改名后仍保留原信用代码的唯一性。')
  const touch = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'})
  await start(touch,'企业注册与认领')
  await touch.locator('.account-enroll').waitFor()
  await field(touch,'company').fill('触屏演示')
  await touch.touchscreen.tap(3, 4)
  assert.equal(await field(touch,'company').inputValue(),'触屏演示')
  await snap(touch,'10-移动注册入口')
  await touch.keyboard.press('Escape')
  await touch.locator('dialog[open]').waitFor({state:'detached'})
  check('390 像素触屏误触遮罩保留输入，减弱动效、Esc 主动关闭注册弹窗。')

  assert.deepEqual(errors,[])
  if (output) await writeFile(join(output, '核验结果.json'), JSON.stringify({test:'企业注册与认领',landing:{enterprise:'#workbench',reviewer:'#supervision'},testedAt:new Date().toISOString(),temporary:true,results,browserErrors:errors}, null, 2))
} finally {
  await browser?.close()
  if (server.exitCode == null) {
    const done = once(server,'exit')
    server.kill()
    await done
  }
  await rm(dir,{ recursive:true,force:true,maxRetries:3 })
}
