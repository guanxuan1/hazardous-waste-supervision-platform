import { sitePng, fillRegistrationProofs, siteProof, samplePdf } from './fixtures/registration-materials.mjs'
// Run from the repository root after building both frontends and the Java service.
// Requires Node 22.16+ and Playwright. --fresh starts with an empty directory and no local staff files.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { link, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'

const { chromium } = createRequire(import.meta.url)('playwright')
const fresh = process.argv.includes('--fresh')
const sample = name => resolve('docs', '上传样件', name)
const source = resolve('data/dongguan.sqlite3')
const local = join(process.env.LOCALAPPDATA || homedir(), 'WasteSupervision')
const marker = db => 'workspace-' + createHash('sha256').update(process.cwd() + '\n' + db).digest('hex').slice(0, 12) + '.path'

async function prepare(dir, db) {
  // Read the path marker only. Let the application validate its own staff credentials.
  const entry = (await readFile(join(local, marker(source)), 'utf8')).trim()
  const staff = resolve(local, entry)
  assert.equal(basename(staff), '西部测试账号.txt')
  assert.equal(dirname(dirname(await realpath(staff))), await realpath(local))
  assert.ok((await lstat(staff)).isFile())
  await mkdir(join(dir, 'staff'))
  const relative = join('staff', basename(staff))
  await link(staff, join(dir, relative))
  await writeFile(join(dir, marker(db)), relative)

  // SQLite's online backup includes committed WAL pages. Only the copy is opened for writes.
  const original = new DatabaseSync(source, { readOnly: true })
  try {
    await backup(original, db)
    const copy = new DatabaseSync(db, { readOnly: true })
    try {
      return copy.prepare("SELECT COUNT(*) AS n FROM records WHERE kind='companies'").get().n
    } finally {
      copy.close()
    }
  } finally {
    original.close()
  }
}

const desks = [
  ['产废企业端', 'desk1', 'demo01'],
  ['处置企业端', 'desk2', 'demo05'],
  ['环境局端', 'desk3', 'demo02'],
  ['产业中心端', 'desk4', fresh ? 'demo03' : 'demo08'],
  ['司机移动端', 'driver', fresh ? 'demo04' : 'dg-west-driver'],
]

async function api(page, path, body, expected = 200) {
  const { status, result } = await page.evaluate(async ({ path, body }) => {
    const response = await fetch('/api/v1/' + path, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    } : {})
    return { status: response.status, result: await response.json() }
  }, { path, body })
  assert.equal(status, expected, [path, result.message].join(' · '))
  if (expected === 200) assert.equal(result.code, '0')
  return result.data
}

async function shot(page, name) {
  if (!process.env.WASTE_SHOTS) return
  await mkdir(process.env.WASTE_SHOTS, { recursive:true })
  await page.screenshot({ path:join(process.env.WASTE_SHOTS,name + '.png'), animations:'disabled' })
}

async function verifyMobileLogin(driver, portal) {
  const direct = new URL('/driver/',driver.url()).href
  const home = driver.locator('.platform .identity')
  const signIn = driver.getByRole('button',{name:'司机一键登录',exact:true})
  await driver.getByRole('button',{name:'退出',exact:true}).click()
  await signIn.waitFor()
  await driver.goto(direct)
  await signIn.waitFor()
  await shot(driver,'driver-login')
  await api(driver,'state?d1=true',undefined,401)
  const profile = await api(driver,'account')
  const password = await api(driver,'account/demo-pin',{account:profile.demoLogins.demo01})
  await api(driver,'account/login',{account:'demo01',password})
  await driver.reload()
  const change = driver.getByRole('button',{name:'退出当前账号并登录司机账号',exact:true})
  await change.waitFor()
  await api(driver,'account/workspace-login',{},409)
  assert.equal((await api(driver,'account')).user.role,'企业经办人')
  assert.equal(await home.count(),0)
  await change.click()
  await home.waitFor()
  assert.equal((await api(driver,'account')).user.role,'驾驶员')
  await driver.reload()
  await home.waitFor()
  await driver.getByRole('button',{name:'退出',exact:true}).click()
  await signIn.click()
  await home.waitFor()
  const tab = label => driver.locator('.desk-tabs').getByRole('button',{name:label,exact:true})
  for (const width of [1440, 390]) {
    await driver.setViewportSize({width, height:844})
    for (const [label, heading] of [['作业','站点作业'],['联单','收水联单'],['通知','作业通知'],['任务','我的派单']]) {
      await tab(label).click()
      await driver.locator('.platform .summary').getByText(heading, {exact:false}).waitFor()
      assert.equal(driver.url().split('#')[0], direct)
      assert.equal(await driver.locator('.desk-tabs [aria-current=page]').innerText(),label)
      assert.equal(await driver.locator('.workspace-flow, .moduleNav, .driver-nav').count(),0)
      const phone = await driver.locator('#phone').boundingBox()
      assert.equal(phone.width,Math.min(width,393))
      assert.ok(await driver.locator('#page').evaluate(el => el.scrollWidth <= el.clientWidth))
      await shot(driver,'driver-'+width+'-'+label)
    }
  }
  if (fresh) {
    await tab('作业').click()
    await driver.getByRole('button',{name:'进行中',exact:true}).click()
    const active = driver.locator('.record').first()
    const id = await active.getAttribute('data-id')
    await active.getByText('上报异常',{exact:true}).click()
    await driver.locator('.editor').getByText('返回',{exact:true}).click()
    await active.getByText('查看收水联单',{exact:false}).click()
    await driver.locator('.record-detail').waitFor()
    assert.equal(await driver.locator('.record').first().getAttribute('data-id'),id)
    await driver.reload()
    await driver.locator('.desk-tabs .here').getByText('联单',{exact:true}).waitFor()
    const search = driver.getByLabel('搜索单据')
    await search.pressSequentially(id)
    assert.equal(await search.inputValue(),id)
    assert.equal(await driver.locator('.record').count(),1)
    await driver.setViewportSize({width:1440,height:900})
    await driver.getByText('联单详情',{exact:false}).click()
    await driver.getByText('在溯源球查看此单',{exact:true}).click()
    await driver.locator('.driver-trace .tg-map canvas').first().waitFor()
    assert.equal(await driver.locator('.top, .moduleNav').count(),0)
    assert.equal((await driver.locator('.driver-trace').boundingBox()).width,393)
    await shot(driver,'mobile-trace')
    await driver.getByText('返回收水联单',{exact:true}).click()
    await tab('通知').click()
    const notice = driver.locator('.notice').first()
    const source = await notice.getAttribute('data-id')
    await notice.getByText('标为已读',{exact:true}).click()
    await notice.getByText('已读',{exact:true}).waitFor()
    await driver.reload()
    await notice.getByText('已读',{exact:true}).waitFor()
    await notice.getByRole('button',{name:source,exact:false}).click()
    await driver.locator('.record-detail').waitFor()
    assert.equal(await driver.locator('.record').first().getAttribute('data-id'),source)
    await driver.setViewportSize({width:390,height:844})
    await tab('任务').click()
  }
  await portal.goto(new URL('/#login',portal.url()).href)
  const link = portal.getByRole('link',{name:'司机端登录',exact:true})
  const [opened] = await Promise.all([portal.context().waitForEvent('page'), link.click()])
  await opened.locator('.platform .identity').waitFor()
  assert.equal(opened.url(),direct)
  await opened.close()
  await portal.goto(new URL('/',portal.url()).href)
  console.log('司机直达、门户登录、冲突账号显式切换、刷新、退出重登、宽窄屏四个移动页签往返通过')
}

async function openDesks(context, origin) {
  const portal = await context.newPage()
  await portal.goto(origin + '/#collaboration')
  const pages = []
  for (const [name, host, account] of desks) {
    const button = portal.getByRole('link', { name: '打开' + name + '窗口' })
    await button.waitFor()
    assert.match(await button.innerText(), /一键登录/, name)
    if (host === 'driver') await shot(portal,'01-collaboration')
    const [page] = await Promise.all([context.waitForEvent('page'), button.click()])
    await page.waitForURL(origin.replace('127.0.0.1', host + '.localhost') + (host === 'driver' ? '/driver/' : '/ims/**'))
    if (host === 'driver') {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.locator('.platform .identity').waitFor()
      assert.deepEqual(await page.locator('.desk-tabs button').allTextContents(), ['任务','作业','联单','通知'])
      assert.equal(await page.getByText('离线派单',{exact:true}).count(),0)
      await shot(page,'driver-home')
      assert.equal(await page.locator('.moduleNav').count(), 0)
    } else {
      await page.locator('.moduleNav .nav-link[aria-current]').waitFor()
      assert.equal(await page.locator('.driver-nav').count(), 0)
    }
    const { user } = await api(page, 'account')
    assert.equal(user?.account, account, name)
    if (host === 'desk3') assert.equal(user.zone, '东莞市')
    pages.push(page)
    console.log(name, user.account, '一键登录通过')
  }
  assert.equal(await portal.getByRole('list', {name:'独立登录窗口'}).getByRole('link').count(),desks.length)
  assert.equal(await portal.getByRole('link',{name:/网格巡查端/}).count(),0)
  return { pages, portal }
}

const state = page => api(page, 'state?d1=true')
const find = (snapshot, id) => snapshot.data.dossiers.find(row => row.id === id)

async function verifyGrid([enterprise,, branch, dispatch]) {
  const initial = await state(branch)
  const before = branch.context().pages().length
  const url = new URL('/ims/#grid',branch.url()).href
  const switchRole = async toGrid => {
    await branch.getByRole('button',{name:toGrid?'切换到网格员':'返回监管员',exact:true}).click()
    await branch.getByRole('button',{name:toGrid?'返回监管员':'切换到网格员',exact:true}).waitFor()
    assert.equal(branch.url(),url)
    assert.equal(branch.context().pages().length,before)
    assert.equal((await api(branch,'account')).user.account,toGrid?'d1-grid':'demo02')
    assert.equal(await branch.locator('.moduleNav').count(),toGrid?0:1)
    assert.equal(await branch.locator('.driver-nav').count(),0)
  }
  await api(enterprise,'account/workspace-login',{position:'grid'},403)
  await api(dispatch,'account/workspace-login',{position:'regulator'},403)
  await api(branch,'account/workspace-login',{position:'invalid'},403)
  await branch.bringToFront()
  await branch.locator('.moduleNav .nav-link').filter({hasText:'智能监管'}).click()
  await branch.locator('.moduleNav .nav-popup a[href="#grid"]').click()
  await branch.waitForURL(url)
  await switchRole(true)
  for (const label of ['我的协查', '我的上报', '全部']) {
    const tab = branch.locator('.di-filters').getByRole('link', { name: label, exact: true })
    await tab.click()
    await branch.locator('.di-filters a[aria-current=page]').filter({hasText: label}).waitFor()
    assert.equal(await branch.locator('.moduleNav,.driver-nav').count(), 0)
  }
  if (process.env.WASTE_SHOTS) {
    await mkdir(process.env.WASTE_SHOTS, { recursive: true })
    await branch.screenshot({path:join(process.env.WASTE_SHOTS, 'bureau-grid-role.png'), animations:'disabled'})
  }
  const patrol = await state(branch)
  const gridId = initial.gridOfficers.find(r => r.name === patrol.current.name)?.id
  assert.ok(gridId)
  assert.equal(patrol.data.companies.length, 0)
  assert.ok(patrol.data.dossiers.every(r=>r.kind==='gridTask'))
  assert.ok(initial.data.devices.every(d=>!String(d.type+d.name).includes('水表')))
  const center = await state(dispatch)
  assert.ok(center.data.sites.every(s=>!('water' in s)))
  assert.ok(center.data.logs.every(l=>!l.target?.startsWith('PC-')))
  const company = initial.data.companies.find(c=>c.type==='产废企业').name
  async function act(page,action,id,fields,expected=200) {
    const {version} = await state(page)
    return api(page,'action?d1=true',{key:'dossiers',action,id,fields,version},expected)
  }
  const place = '临时样本 · 未知主体'
  const report = {day:initial.today,time:'09:09',facts:'现场观察记录',location:place,name:'巡查原图.png',dataURL:sitePng}
  await act(enterprise,'gridReport','',report,403)
  const added = await act(branch,'gridReport','',report)
  const first = added.data.dossiers.find(r=>r.location===place && r.mode==='主动上报')
  assert.equal(first.status,'待研判')
  await act(branch,'gridDecide',first.id,{note:'不能自行研判'},403)
  await switchRole(false)
  await act(branch,'gridReturn',first.id,{note:'补充现场方位'})
  await switchRole(true)
  const corrected = await act(branch,'gridSubmit',first.id,{day:report.day,time:'09:18',facts:'厂门外侧'})
  assert.equal(find(corrected,first.id).submissionsCount,2)
  await switchRole(false)
  const decided = await act(branch,'gridDecide',first.id,{decision:'转核查工单',company,note:'现场情况需进一步核实'})
  const caseId = find(decided,first.id).caseId
  assert.ok(caseId)
  const delegated=await act(branch,'gridAssign','',{assigneeId:gridId,location:place,task:'核实厂名',caseId})
  const task=delegated.data.dossiers.find(r=>r.task==='核实厂名' && r.caseId===caseId)
  assert.equal(task.status,'待执行')
  await switchRole(true)
  await act(branch,'gridSubmit',task.id,report)
  await act(branch,'gridSubmit',task.id,report,409)
  assert.ok(!find(await state(enterprise),task.id))
  const fields = {company,lineNo:'Q-001',day:initial.today,process:'清洗',material:'清洗剂',waterType:'清洗废水',usageKg:1200}
  await act(branch,'saveQuarter','',fields,403)
  await switchRole(false)
  assert.equal((await state(branch)).data.alerts.find(a=>a.id===caseId).gridEvidence.length,1)
  const q0 = await act(branch,'saveQuarter','',fields)
  const line = q0.data.dossiers.find(r=>r.lineNo===fields.lineNo)
  assert.equal(line.status,'待补资料')
  assert.equal(line.minT,undefined)
  await act(branch,'saveQuarter','',fields,409)
  const q1 = await act(branch,'saveQuarter',line.id,{...fields,lower:1,upper:2,validFrom:'2026-01-01',validTo:'2026-12-31',basis:'本机验证系数'})
  const final = find(q1,line.id)
  assert.deepEqual([final.minT,final.maxT,final.versions.length],[1.2,2.4,1])
  assert.ok(!find(await state(enterprise),line.id))
  console.log('环境局原窗口切换岗位、网格上报、原号补充、工单协查回传、防重复、按岗隔离、季度核算和台账去重通过')
}

async function verifyRegistration(portal, branch) {
  assert.deepEqual(await api(portal, 'account/zones'), ['东莞市'])
  const suffix = String(Date.now()).slice(-8)
  const phone = fresh ? '13000000001' : '130' + suffix
  const creditCode = fresh ? '91441900123456789X' : '9144190000' + suffix
  const password = randomUUID()
  const button = (area, name) => area.getByRole('button', {name, exact:true})
  await portal.bringToFront()
  await portal.goto(new URL('/#login', portal.url()).href)
  await button(portal, '企业注册与认领').click()
  const dialog = portal.locator('dialog[open]')
  const field = key => dialog.locator('input[name="'+key+'"]')
  await field('zone').waitFor()
  assert.equal(await field('zone').inputValue(), '东莞市')
  assert.ok(!await field('zone').isEditable())
  const company = fresh ? '演示清源电子制造有限公司' : '联调测试电子制造' + suffix + '有限公司'
  const details = {company, contact:'演示经办', address:'演示镇街 1 号', phone, creditCode}
  for (const [key,value] of Object.entries(details)) await field(key).fill(value)
  await button(dialog, '获取模拟码').click()
  const code = (await dialog.locator('.account-notice').innerText()).match(/模拟验证码 (\d{6})/)
  assert.ok(code)
  await field('code').fill(code[1])
  await field('password').fill(password)
  await field('confirm').fill(password)
  if (fresh) {
    await field('license').setInputFiles(sample('01-营业执照.pdf'))
    await field('authorization').setInputFiles(sample('02-经办人授权书.pdf'))
  } else await fillRegistrationProofs(field)
  await field('terms').check()
  await button(dialog, '提交注册与认领').click()
  const receipt = await dialog.locator('.account-badge').innerText()
  assert.match(receipt, /新企业注册 · 审核中/)
  const id = receipt.match(/ZR-\d+-\d+/)[0]
  await api(portal, 'account/login', { account: creditCode, password }, 401)
  await branch.bringToFront()
  await branch.locator('.moduleNav .nav-link[href="#supervision"]').click()
  const desk = branch.locator('.branch-desk:visible')
  await desk.getByLabel('搜索企业或单号', {exact:true}).fill(id)
  await desk.locator('.br-row[data-id="'+id+'"]').click()
  await desk.locator('.br-detail[data-id="'+id+'"] .br-handle').click()
  const hub = branch.locator('dialog.water-hub[open]')
  const review = hub.locator('.entry-review details[open]').filter({hasText:id})
  await review.getByLabel('核验结果').selectOption('通过审核')
  await review.getByLabel('核验依据或退回原因').fill('已核对演示资料')
  await review.locator('[name=checked]').check()
  const [response] = await Promise.all([
    branch.waitForResponse(r=>new URL(r.url()).pathname === '/api/v1/account/review'),
    button(review, '提交核验结果').click(),
  ])
  assert.equal(response.status(), 200)
  const result = await response.json()
  assert.equal(result.data.id, id)
  assert.equal(result.data.status, '通过审核')
  await button(hub, '关闭废水业务').click()
  const { user } = await api(portal, 'account/login', { account: creditCode, password })
  assert.equal(user.role, '企业经办人')
  assert.equal(user.zone, '东莞市')
  await api(portal, 'account/logout', {})
  console.log('新企业按东莞市注册、审核前禁止登录、环境局审核后登录通过')
  return { credentials: { account: creditCode, password }, companyId: user.companyId }
}

const desk = (page, kind) => page.locator('.ww-desk[data-water-kind="' + kind + '"]:visible')
async function openLedger(page, kind) {
  await page.bringToFront()
  await page.goto(new URL('/ims/#water/' + kind, page.url()).href)
  await page.reload()
  await desk(page, kind).waitFor()
}

// Real sample PDFs can require inspection before approval or reconciliation.
async function reviewSamples(branch, kind, id) {
  const pending = find(await state(branch), id).files.filter(f => !f.supersededBy && f.verification === '待核验')
  for (const file of pending) {
    await openLedger(branch, kind)
    const list = desk(branch, kind)
    await list.locator('input[type=search]').fill(id)
    const row = list.locator('[data-water-row="' + id + '"]')
    await row.getByRole('button', { name:'材料待核实', exact:true }).click()
    const original = branch.locator('.ww-file:visible').filter({ hasText:file.name })
    await original.getByRole('button', { name:'核验原件', exact:true }).click()
    const form = branch.locator('#editor')
    await form.locator('[name=decision]').selectOption('核验通过')
    await form.locator('[name=note]').fill('已核对虚构演示样件的单位、用途和内容')
    const [response] = await Promise.all([
      branch.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/action'),
      form.locator('button[type=submit]').click(),
    ])
    assert.equal(response.status(), 200)
    const verified = await state(branch)
    assert.equal(find(verified, id).files.find(f => f.id === file.id).verification, '核验通过')
    lastDesk = branch
    lastVersion = verified.version
    console.log('环境局核验演示样件通过', file.name)
  }
}

// Continue with the company just admitted, never a pre-approved plan from the seed.
async function verifyAnnualPlan(enterprise, receiver, branch, registration) {
  await enterprise.bringToFront()
  await api(enterprise, 'account/logout', {})
  await enterprise.goto(new URL('/#login', enterprise.url()).href)
  const login = enterprise.locator('dialog[open] form')
  await login.locator('[name=account]').fill(registration.credentials.account)
  await login.locator('[name=password]').fill(registration.credentials.password)
  await login.locator('button[type=submit]').click()
  await enterprise.locator('.moduleNav .nav-link[aria-current]').waitFor()
  const { user } = await api(enterprise, 'account')
  assert.equal(user.companyId, registration.companyId)
  const destination = (await api(receiver, 'account')).user.company
  const waterType = '清洗废水'
  const year = (await state(enterprise)).today.slice(0, 4)
  async function edit(page, kind, id, label, fill) {
    const list = desk(page, kind)
    if (id) await list.locator('input[type=search]').fill(id)
    const row = id ? list.locator('[data-water-row="' + id + '"]') : list
    await row.getByRole('button', { name: label, exact: true }).click()
    const form = page.locator('#editor')
    await form.waitFor()
    if (fill) await fill(form)
    assert.ok(await form.evaluate(el => el.checkValidity()), label + '表单无效')
    const [response] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/action'),
      form.locator('button[type=submit]').click(),
    ])
    const result = await response.json()
    assert.equal(response.status(), 200, label + ' · ' + result.message)
    await form.waitFor({ state: 'hidden' })
    return result.data
  }
  async function approve(kind, title, fill, purpose) {
    await openLedger(enterprise, kind)
    const saved = await edit(enterprise, kind, '', '新增' + title, fill)
    const draft = saved.data.dossiers.find(r => r.kind === kind && r.companyId === user.companyId)
    assert.equal(draft?.status, '草稿', title)
    const { id } = draft
    if (kind === 'filing') assert.ok(draft.files.some(f => f.purpose === '营业执照' && f.verification === '核验通过'))
    if (purpose) await edit(enterprise, kind, id, '上传材料', async form => {
      await form.locator('[name=purpose]').selectOption(purpose)
      await form.locator('[name=attachment]').setInputFiles(fresh ? sample(kind === 'filing' ? '03-环评批复.pdf' : '04-转移合同.pdf') : {
        name: purpose + '.pdf', mimeType: 'application/pdf', buffer: samplePdf(purpose),
      })
    })
    await edit(enterprise, kind, id, '提交')
    if (fresh && purpose) await reviewSamples(branch, kind, id)
    const contract = kind === 'agreement'
    const approver = contract ? receiver : branch
    assert.ok(find(await state(approver), id)?.mine, title + '未进入审批人待办')
    await openLedger(approver, kind)
    await edit(approver, kind, id, contract ? '确认签约' : '审核通过')
    const approved = find(await state(enterprise), id)
    assert.equal(approved.status, contract ? '合同有效' : '通过审核')
    return approved
  }
  const filing = await approve('filing', '报备', async form => {
    await form.locator('[name=permit]').fill('模拟环评字001')
    await form.locator('[data-key=waterType]').fill(waterType)
    await form.locator('[data-key=limit]').fill('100')
  }, '环评批复')
  const contract = await approve('agreement', '转移合同', async form => {
    await form.locator('[name=destination]').selectOption(destination)
    await form.locator('[data-key=waterType]').selectOption(waterType)
    await form.locator('[data-key=contractAmount]').fill('80')
  }, '转移合同')
  const plan = await approve('annual', '年度转移计划', async form => {
    await form.locator('[name=parent]').selectOption(contract.id)
    await form.locator('[data-key=amount]').fill('70')
  })
  assert.equal(contract.profileId, filing.id)
  assert.deepEqual([plan.parent, plan.year, plan.destination], [contract.id, year, destination])
  console.log('同一新企业报备、处置企业确认合同、环境局审批年度计划通过', filing.id, contract.id, plan.id)
  return plan
}

let lastDesk, lastVersion = 0
// Open the same ledger a user sees, then submit its actual form. Use the returned snapshot for assertions.
async function submitMobile(page, id, label, values) {
  await page.bringToFront()
  const task = page.locator('.platform .task[data-id="'+id+'"]')
  const action = task.getByRole('button',{name:label,exact:true})
  await action.waitFor()
  if (label === '确认接单') await shot(page,'driver-assigned')
  if (label === '确认收水') await shot(page,'driver-handover')
  await action.click()
  const editor = page.locator('.platform .editor')
  await editor.waitFor()
  const entries = editor.locator('input,select,textarea')
  if (label === '登记实测量') {
    assert.equal(await entries.count(), 1)
    assert.equal(await entries.getAttribute('data-key'), 'actual')
    assert.equal(await entries.inputValue(), '2')
  } else if (['核验站点与类别', '开始接水', '确认收水', '到厂打卡'].includes(label)) {
    assert.equal(await entries.count(), 0)
  }
  for (const [key,value] of Object.entries(values)) {
    if (key === 'attachment') {
      const [file] = await Promise.all([page.waitForEvent('filechooser'),
        editor.getByRole('button',{name:'拍照或选择图片'}).click()])
      await file.setFiles(value)
      await editor.getByRole('button',{name:/现场交接[.]png/}).waitFor()
    } else {
      const field=editor.locator('[data-key="'+key+'"]')
      if (await field.evaluate(el=>el.tagName==='SELECT')) await field.selectOption({label:value})
      else await field.fill(String(value))
    }
  }
  if (label === '登记实测量') await shot(page,'driver-measure')
  const answer = page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/action')
  await editor.getByRole('button',{name:'确认提交'}).click()
  const response = await Promise.race([answer,page.locator('.platform .error').waitFor().then(async()=>{
    throw new Error(label + ' · ' + await page.locator('.platform .error').innerText())
  })])
  assert.equal(new URL(response.url()).search,'?d1=true')
  assert.equal(response.request().postDataJSON().key,'dossiers')
  const reply = await response.json()
  assert.equal(response.status(),200,label+' · '+reply.message)
  assert.equal(reply.code,'0')
  await editor.waitFor({state:'hidden'})
  lastDesk = page
  lastVersion = reply.data.version
  console.log('司机小程序',label,'通过')
  return reply.data
}

async function submit(page, id, label, values = {}) {
  if (new URL(page.url()).hostname === 'driver.localhost') return submitMobile(page,id,label,values)
  const route = page.url().includes('desk2.localhost') ? 'outfall' : 'water'
  const url = new URL('/ims/#' + route + '/pickup', page.url()).href
  // Some actions remain available across two revisions (e.g. the driver adds a photo after weighing).
  // Wait for the receiving desk to observe the latest version before opening its form.
  const synced = lastDesk === page ? null : page.waitForResponse(async response => {
    if (new URL(response.url()).pathname !== '/api/v1/state' || !response.ok()) return false
    return (await response.json()).data.version >= lastVersion
  })
  await page.bringToFront()
  if (page.url() !== url) {
    const menu = {desk1:'计划与收运',desk2:'业务受理',desk3:'业务审批',desk4:'收运调度'}
    const key = new URL(page.url()).hostname.split('.')[0]
    await page.locator('.moduleNav .nav-link').filter({hasText:menu[key]}).click()
    await page.locator('.moduleNav .nav-popup a[href="#' + route + '/pickup"]').click()
    await page.waitForURL(url)
  }
  await synced
  const desk = page.locator('.ww-desk[data-water-kind="pickup"]:visible')
  if (id) await desk.locator('input[type=search]').fill(id)
  const row = id ? desk.locator('[data-water-row="' + id + '"]') : desk
  await row.getByRole('button', { name: label, exact: true }).click()
  const editor = page.locator('#editor')
  await editor.waitFor()
  if (label === '确认派车') {
    const options = await editor.locator('[name=plate] option').allTextContents()
    assert.ok(options.some(text=>text.includes(values.plate) && text.includes('司机演示窗口')))
    assert.equal(await editor.locator('[name=plate]').inputValue(), values.plate, '应预选司机窗口的可用车辆')
    assert.equal(await editor.locator('.dispatch-routes button[aria-pressed=true]').getAttribute('data-plate'), values.plate)
  }
  for (const [key, value] of Object.entries(values)) {
    if (label === '确认派车' && key === 'plate') continue // Confirm the real default without selecting it in the test.
    const field = editor.locator('[name="' + key + '"]')
    if (key === 'attachment') {
      await field.setInputFiles(value)
    } else if (await field.evaluate(el => el.tagName === 'SELECT')) await field.selectOption(String(value))
    else await field.fill(String(value))
  }
  assert.ok(await editor.evaluate(form => form.checkValidity()), label + ' · 表单未通过校验')
  const captures = {'新增收运申请':'02-enterprise','核验资质':'03-bureau','确认派车':'04-dispatch','确认整车接收':'05-receiver'}
  if (captures[label]) await shot(page,captures[label])
  const [response] = await Promise.all([
    Promise.race([
      page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/action'),
      editor.locator('.errorText:not(:empty)').waitFor().then(async()=>{ throw new Error(label+' · '+await editor.locator('.errorText').innerText()) }),
    ]),
    editor.locator('button[type=submit]').click({timeout:4000}),
  ])
  const result = await response.json()
  assert.equal(response.status(), 200, label + ' · ' + result.message)
  assert.equal(result.code, '0')
  await editor.waitFor({ state: 'hidden' })
  lastDesk = page
  lastVersion = result.data.version
  console.log(new URL(page.url()).hostname, label, '通过')
  return result.data
}

async function verifyPickup([enterprise, receiver, branch, dispatcher, driver], registration) {
  const plan = await verifyAnnualPlan(enterprise, receiver, branch, registration)
  const before = await state(enterprise)
  lastVersion = before.version
  const draft = await submit(enterprise, '', '新增收运申请', {
    parent: plan.id, waterType: plan.waterType, amount: 2, slotStart: '14:00', slotEnd: '17:00',
  })
  const pickup = draft.data.dossiers.find(row => row.parent === plan.id && !find(before, row.id))
  assert.equal(pickup?.status, '草稿')
  const { id, waterType } = pickup
  await submit(enterprise, id, '发起核查')
  assert.equal(find(await state(branch), id)?.taskLabel, '核查定性')
  await submit(branch, id, '核查定性', { note: '演示定性依据' })
  await submit(branch, id, '核验资质', { expiry: '2027-12-31', note: '演示接收许可' })
  await submit(enterprise, id, '确认提交')
  await submit(receiver, id, '受理收运')
  const queue = await state(dispatcher)
  const dispatchTask = find(queue, id)
  assert.equal(dispatchTask.status, '待调度')
  assert.ok(dispatchTask.mine, '产业中心应能派车')
  if (fresh) {
    assert.equal(queue.current.role, '调度员')
    assert.ok(!dispatchTask.canDispatch, '平台调度员使用自身岗位，无需借用其他账号')
  } else assert.ok(dispatchTask.canDispatch, '原库保留专用调度授权')
  const actor = (await api(driver, 'account')).user
  assert.equal(actor.company, plan.destination)
  const vehicle = queue.data.vehicles.find(row => row.driver === actor.name && row.plate === queue.demoDriverPlate)
  assert.ok(vehicle, '没有与已登录驾驶员匹配的授权车辆')
  if (fresh) assert.equal(vehicle.plate, '粤S·T0001')
  else assert.ok(queue.dispatchPlates.includes(vehicle.plate))
  console.log('司机窗口匹配', vehicle.plate)
  await submit(dispatcher, id, '确认派车', { plate: vehicle.plate })
  const assigned = find(await state(driver), id)
  assert.equal(assigned?.manifestNo, id)
  assert.equal(assigned.plate, vehicle.plate)
  assert.equal(assigned.pickupStage, '待接单')
  await submit(driver, id, '确认接单')
  const report = {type:'车辆故障', day:before.today, time:'14:15', location:'演示站点', note:'模拟仪表提示，已停靠检查'}
  const reported = await submit(driver, id, '上报异常', report)
  const incident = reported.data.alerts.find(row => row.source === id && row.type === report.type)
  assert.equal(incident?.handling, '产业中心')
  const unauthorized = {version:reported.version,key:'dossiers',id}
  await api(driver, 'action?d1=true', {...unauthorized,action:'reportTransport',fields:report},409)
  await api(enterprise, 'action?d1=true', {...unauthorized,action:'reportTransport',fields:report},403)
  await api(driver, 'action?d1=true', {...unauthorized,action:'reviewTransport',
    fields:{incidentId:incident.id,decision:'核实办结',note:'无管理权限'}},403)
  await dispatcher.bringToFront()
  await dispatcher.goto(new URL('/ims/#alerts', dispatcher.url()).href)
  const line = dispatcher.locator('[aria-label="异常反馈"] .gov-line').filter({hasText:incident.id})
  await line.getByRole('button',{name:'核实异常'}).click()
  const review = dispatcher.locator('#editor')
  await review.locator('[name=decision]').selectOption('核实办结')
  await review.locator('[name=note]').fill('演示故障已核实、排除')
  const [resolution] = await Promise.all([
    dispatcher.waitForResponse(r=>new URL(r.url()).pathname === '/api/v1/action'),
    review.locator('[type=submit]').click(),
  ])
  assert.equal(resolution.status(),200)
  const resolved = (await resolution.json()).data
  assert.equal(resolved.data.alerts.find(row => row.id === incident.id).status, '已办结')
  lastDesk = dispatcher
  lastVersion = resolved.version
  console.log('驾驶员上报、重复拦截、跨岗限制、产业中心核实办结通过')
  await submit(driver, id, '确认到达')
  await submit(driver, id, '核验站点与类别')
  await submit(driver, id, '开始接水')
  const measured = find(await submit(driver, id, '登记实测量', { actual: 1.9 }), id)
  assert.equal(measured.measurementMode, 'net')
  assert.equal(measured.verifiedAmount, 1.9)
  assert.equal(measured.verifiedType, waterType)
  assert.equal(measured.preWeigh, undefined)
  assert.equal(measured.afterWeight, undefined)
  await submit(driver, id, '上传现场影像', { attachment: fresh ? sample('05-现场影像.png') : {
    name: '现场影像.png', mimeType: 'image/png',
    buffer: siteProof(),
  } })
  await submit(enterprise, id, '认可实测量')
  await submit(driver, id, '确认收水')
  await submit(driver, id, '驶往处置中心')
  await submit(driver, id, '到厂打卡')
  await submit(receiver, id, '确认整车接收', { actual: 1.7, sourceLabel: '演示到厂地磅' })
  await submit(receiver, id, '开始处理')
  await submit(receiver, id, '登记处理结果', { disposed: 1.6, discharge: '未排放', destinationAfter: '厂内回用' })
  const proof = await submit(receiver, id, '回传处置凭证', { attachment: fresh ? sample('06-处置凭证.pdf') : {
    name: '模拟处置凭证.pdf', mimeType: 'application/pdf', buffer: samplePdf('模拟处置凭证'),
  } })
  const receipt = find(proof, id)?.receipt
  assert.ok(receipt)
  if (fresh) await reviewSamples(branch, 'pickup', id)
  const monitored = find(await state(dispatcher), id)
  assert.equal(monitored.files?.length || 0, 0)
  assert.ok(monitored.evidence.photo && monitored.evidence.proofAt && monitored.evidence.closed,
    '产业中心仅查看凭证状态，不能将无附件阅读权误判为未上传')
  if (process.argv.includes('--batch')) {
    for (const page of [receiver,enterprise]) {
      await page.bringToFront()
      await page.locator('.moduleNav .nav-link').filter({hasText:page===receiver?'处置管理':'台账与对账'}).click()
      await page.locator('.moduleNav .nav-popup a[href="#governance/bills"]').click()
      await page.waitForURL('**/ims/#governance/bills')
      await page.reload()
      await page.getByLabel('搜索联单').fill(id)
      if (page===receiver) {
        await page.locator('summary').filter({hasText:'批量发起对账'}).click()
        await page.getByRole('button',{name:'全选可发起'}).click()
      } else {
        await page.getByRole('button',{name:/逐单核对/}).click()
      }
      const [response]=await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname==='/api/v1/action'),
        page.getByRole('button',{name:page===receiver?'发起选中对账':'确认本单',exact:true}).click(),
      ])
      assert.equal(response.status(),200)
      await page.getByRole('status').filter({hasText:page===receiver?'已发起 1 单':id+' 已确认'}).waitFor()
    }
    console.log('浏览器选单、批量发起与逐单核对通过')
  } else {
    await submit(receiver, id, '发起对账')
    await submit(enterprise, id, '确认对账')
  }
  const current=await state(enterprise)
  const record=find(current,id)
  const marked=await api(enterprise,'action?d1=true',{action:'readNotice',key:'dossiers',id,version:current.version,fields:{count:record.events.length}})
  assert.equal(find(marked,id).readCount,record.events.length)
  assert.equal(find(marked,id).events.length,record.events.length)
  assert.ok(!find(await state(branch),id).readCount)
  for (const page of [enterprise, receiver, branch, dispatcher, driver]) {
    const row = find(await state(page), id)
    assert.equal(row.receipt, receipt)
    assert.ok(row.evidence.closed)
    assert.equal(row.billing, '已确认')
    assert.deepEqual([row.amount, row.collected, row.received, row.disposed, row.billingAmount], [2, 1.9, 1.7, 1.6, 1.9])
  }
  await driver.bringToFront()
  const card = driver.locator('.platform .task[data-id="'+id+'"]')
  await card.getByText('已对账',{exact:true}).waitFor()
  assert.ok((await card.innerText()).includes(receipt))
  await shot(driver,'driver-receipt')
  console.log('临时联单', id, '回执', receipt, '申请 2 吨、本站实测及对账 1.9 吨、整车实收 1.7 吨、处理 1.6 吨')
}

async function verifyWindows(context, origin, sourceCompanies) {
  context.setDefaultTimeout(20000)
  const errors = []
  context.on('page', page => page.on('pageerror', error => { console.error(error); errors.push(error.message) }))
  const { pages, portal } = await openDesks(context, origin)
  await verifyMobileLogin(pages[4],portal)
  const city = await state(pages[2])
  assert.equal(city.current.zone, '东莞市')
  assert.ok(sourceCompanies >= 50)
  assert.equal(city.data.companies.length, sourceCompanies)
  console.log('环境局可见', sourceCompanies, '家单位')
  await verifyGrid(pages)
  const registration = await verifyRegistration(portal, pages[2])
  await verifyPickup(pages, registration)
  await api(pages[0], 'account/logout', {})
  await api(pages[0], 'state?d1=true', undefined, 401)
  for (const [index, page] of pages.entries()) {
    if (index) assert.equal((await api(page, 'account')).user?.account, desks[index][2])
  }
  console.log('企业窗口退出，其余四个窗口独立会话均保留')
  assert.deepEqual(errors, [])
}

await verifyCollaboration()

async function verifyCollaboration() {
  const dir = await mkdtemp(join(tmpdir(), 'waste-dongguan-check-'))
  let server, browser
  try {
    const db = join(dir, 'test.sqlite3')
    const sourceCompanies = fresh ? 50 : await prepare(dir, db)
    const jar = process.env.WASTE_TEST_JAR || 'backend/waste-bootstrap/target/waste-bootstrap.jar'
    server = spawn('java', ['-jar', jar, '--server.address=127.0.0.1', '--server.port=0',
      '--waste.initial-dir=' + dir, '--waste.db=' + db, '--waste.demo-logins=true',
      '--waste.portal=' + resolve(process.env.WASTE_TEST_PORTAL || 'frontend/dist'),
      '--waste.ims=' + resolve(process.env.WASTE_TEST_IMS || 'ims/dist')],
    { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'dongguan' } })
    let output = ''
    server.stdout.on('data', chunk => { output += chunk })
    server.stderr.on('data', chunk => { output += chunk })
    for (let i = 0; i < 400 && !output.includes('Started WasteApplication') && server.exitCode == null; i++)
      await wait(100)
    const port = output.match(/Tomcat started on port (\d+)/)?.[1]
    assert.ok(port && server.exitCode == null, '请先构建后端或指定 WASTE_TEST_JAR')
    browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome' })
    const context = await browser.newContext({ viewport: { width: 1440, height: 946 }, reducedMotion: 'reduce' })
    await verifyWindows(context, 'http://127.0.0.1:' + port, sourceCompanies)
  } catch (error) {
    for (const p of browser?.contexts()[0]?.pages() || []) {
      if (p.url().includes('driver.localhost')) await shot(p,'driver-failure').catch(()=>{})
    }
    throw error
  } finally {
    try {
      await browser?.close()
    } finally {
      if (server && server.exitCode == null) {
        const closed = once(server, 'exit')
        server.kill()
        await closed
      }
      await rm(dir, { recursive: true, force: true, maxRetries: 4 })
    }
  }
}
