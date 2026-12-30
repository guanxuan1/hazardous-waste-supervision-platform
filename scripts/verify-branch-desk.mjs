import { registrationProofs, sitePng, sampleData } from './fixtures/registration-materials.mjs'
// Use ordinary jurisdiction controls on a disposable database, without the local city demo shortcut.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const { chromium } = createRequire(import.meta.url)('playwright')
const seed = JSON.parse(await readFile('backend/waste-regulation/src/main/resources/demo/dongguan.json', 'utf8'))
const zone = '东部园区'
const sample = seed.dossiers.find(r => r.id === 'YW-2612-007')
const destination = sample.destination
const dir = await mkdtemp(join(tmpdir(), 'waste-branch-desk-'))
const server = spawn('java', [
  '-jar', process.env.WASTE_TEST_JAR || 'backend/waste-bootstrap/target/waste-bootstrap.jar',
  '--server.address=127.0.0.1', '--server.port=0', '--waste.demo-logins=false',
  '--waste.portal=' + join(process.cwd(), 'frontend/dist'), '--waste.ims=' + join(process.cwd(), 'ims/dist'),
  '--waste.initial-dir=' + dir, '--waste.db=' + join(dir, 'desk.sqlite3'),
], { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'dongguan' } })
let logs = '', browser
for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs += chunk })

try {
  for (let i = 0; i < 350 && !logs.includes('Started WasteApplication') && server.exitCode == null; i++)
    await wait(100)
  const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port && server.exitCode == null, '请先构建后端或设置 WASTE_TEST_JAR')
  const origin = 'http://127.0.0.1:' + port
  const base = origin + '/api/v1/'
  const file = (await readdir(dir)).find(name => /^platform-.*\.txt$/.test(name))
  const accounts = new Map((await readFile(join(dir, file), 'utf8')).trim().split(/\r?\n/).slice(4).map(s => s.split('\t')))
  browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'msedge', headless: true })
  const errors = []
  async function actor() {
    const page = await browser.newPage({ viewport: { width: 1440, height: 930 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(12000)
    page.on('pageerror', err => errors.push(err.message))
    const api = async (path, body, expected = 200) => {
      const response = await page.request.fetch(base + path + (['state', 'action'].includes(path) ? '?d1=true' : ''), {
        method: body ? 'POST' : 'GET', data: body, headers: { Origin: origin }, maxRedirects: 0,
      })
      const result = await response.json()
      assert.equal(response.status(), expected, [path, body?.action, result.message].filter(Boolean).join(' · '))
      if (response.ok()) assert.equal(result.code, '0')
      return result.data
    }
    const login = (account, password = accounts.get(account)) => api('account/login', { account, password })
    return { page, api, login }
  }
  const branch = await actor(), producer = await actor(), receiver = await actor(), west = await actor()
  const sampleOwner = await actor(), industry = await actor()
  const { page } = branch
  const desk = page.locator('[data-page="supervision"] .branch-desk')
  const hub = page.locator('dialog.water-hub[open][data-source="supervision"]')
  const button = (area, name) => area.getByRole('button', { name, exact: true })

  async function submit(path, target) {
    const [response] = await Promise.all([
      target.page().waitForResponse(r => r.url().split('?')[0] === base + path && r.request().method() === 'POST'),
      target.press('Enter'),
    ])
    const result = await response.json()
    assert.equal(response.status(), 200, path + ' · ' + result.message)
    assert.equal(result.code, '0')
    return result.data
  }

  const company = '演示清源电子制造有限公司', creditCode = '91441900123456789X'
  const contact = '演示经办', address = '演示镇街 1 号', phone = '13000000001', password = randomUUID()
  const sms = await producer.api('account/sms', { phone, purpose: 'register' })
  assert.equal(sms.simulated, true)
  const entry = await producer.api('account/register', {
    ...registrationProofs(),
    company, creditCode, zone, contact, address, phone, password, confirm: password,
    terms: true, ticket: sms.ticket, code: sms.code,
  })
  assert.equal(entry.status, '审核中')
  await west.login('demo10')
  assert.ok(!(await west.api('account/registrations')).some(row => row.id === entry.id))
  await west.api('account/review', {
    id: entry.id, revision: entry.revision, decision: '通过审核', note: '异地审核应被拒绝', checked: true,
  }, 403)
  const phoneOf = company => seed.companies.find(row => row.name === company).phone
  const { user: owner } = await sampleOwner.login(sample.company, phoneOf(sample.company))
  const { user: center } = await receiver.login(destination, phoneOf(destination))
  const { user } = await branch.login('demo02')
  await industry.login('demo03')
  await page.goto(origin + '/ims/#supervision')
  assert.deepEqual([user.role, user.zone, owner.company, center.company], ['审批员', zone, sample.company, destination])
  for (const who of [sampleOwner, receiver, branch, industry]) {
    const { data } = await who.api('state')
    const record = data.dossiers.find(r => r.id === 'YW-2612-004')
    assert.deepEqual([record.company, record.destination, record.zone], [owner.company, center.company, zone])
    assert.equal(data.dossiers.some(r => r.id === sample.id), who === sampleOwner)
    if (who !== branch) assert.equal(await who.page.locator('.branch-desk').count(), 0)
  }
  await desk.waitFor()
  const d1 = await branch.api('state?d1=true')
  assert.ok(!d1.data.alerts.some(a=>a.type==='收水联单量差' && a.source==='YW-2612-004'))
  assert.equal(new URL(page.url()).hash, '#supervision')
  assert.match(await desk.innerText(), /零散废水监管/)
  assert.ok(await desk.locator('.sv-water-registration').isEnabled())

  async function select(id, refresh = true) {
    if (refresh) await page.reload()
    const search = desk.getByLabel('搜索企业或单号', { exact: true })
    await search.fill(id)
    const row = desk.locator('.br-row[data-id="' + id + '"]')
    await row.press('Enter')
    const detail = desk.locator('.br-detail[data-id="' + id + '"]')
    await detail.waitFor()
    assert.equal(await row.getAttribute('aria-pressed'), 'true')
    assert.equal(await row.locator('code').innerText(), id)
    assert.equal(await detail.locator('.br-chain li[data-state]').count(), 16)
    assert.ok((await detail.locator('h3').innerText()).includes(company))
    return detail
  }
  async function progress(id, label) {
    const detail = await select(id)
    const current = detail.locator('.br-chain li[data-state="current"]')
    assert.equal(await current.count(), 1)
    assert.ok((await current.innerText()).includes(label), '进度应停在' + label)
    return detail
  }
  async function open(id, refresh) {
    const detail = await select(id, refresh)
    await detail.locator('.br-handle').press('Enter')
    await hub.waitFor()
  }
  async function close() {
    await button(hub, '关闭废水业务').click()
    await hub.waitFor({ state: 'hidden' })
    await desk.waitFor()
    assert.equal(new URL(page.url()).hash, '#supervision')
  }

  await open(entry.id, false)
  const form = hub.locator('.entry-review details[open]').filter({ hasText: entry.id })
  await form.getByLabel('核验结果').selectOption('通过审核')
  await form.getByLabel('核验依据或退回原因').fill('已核对模拟营业执照和授权')
  const review = button(form, '提交核验结果')
  await review.press('Enter')
  await hub.getByRole('alert').filter({ hasText: '请确认已线下核实' }).waitFor()
  await form.locator('[name=checked]').check()
  const accepted = await submit('account/review', review)
  assert.equal(accepted.id, entry.id)
  assert.equal(accepted.status, '通过审核')
  await close()
  const login = await producer.login(creditCode, password)
  assert.equal(login.user.companyId, accepted.companyId)
  const registered = data => data.companies.find(r => r.id === accepted.companyId)
  const receipt = registered((await branch.api('state')).data).registration
  assert.equal(receipt.id, entry.id)
  assert.deepEqual(Object.keys(receipt).sort(),
    ['company', 'companyId', 'id', 'kind', 'reviewedAt', 'status', 'submittedAt', 'zone'])
  assert.equal(registered((await producer.api('state')).data).registration, undefined)
  assert.equal(registered((await west.api('state')).data), undefined)

  async function act(who, action, id, fields = {}, expected = 200) {
    const { version } = await who.api('state')
    const updated = await who.api('action', { key: 'dossiers', version, action, id, fields }, expected)
    if (expected !== 200) {
      assert.equal((await branch.api('state')).version, version, '被拒绝的操作不能更新业务快照')
      return
    }
    assert.equal(updated.version, version + 1)
    return updated.data.dossiers.find(r => id ? r.id === id : r.company === company && r.kind === fields.kind)
  }
  const upload = (who, id, purpose) => act(who, 'upload', id, {
    purpose, name: purpose + '.pdf',
    dataURL: sampleData(purpose),
  })
  async function create(fields, attachments = []) {
    const { id } = await act(producer, 'save', '', { company, ...fields })
    for (const purpose of attachments) await upload(producer, id, purpose)
    await act(producer, fields.kind === 'pickup' ? 'requestCheck' : 'submit', id)
    return id
  }

  async function handle(id, title, fields = {}) {
    const before = await branch.api('state')
    assert.ok(before.data.dossiers.find(r => r.id === id)?.mine, id + ' 应进入本岗待办')
    await open(id)
    assert.ok((await hub.locator('.wh-back').innerText()).includes(id))
    const item = hub.locator('[data-water-row="' + id + '"]')
    await button(item, title).press('Enter')
    const editor = page.locator('dialog[open] #editor')
    await editor.waitFor()
    const note = editor.locator('[name=note]')
    if (await note.count()) await note.fill('环境局核对演示资料和适用范围')
    for (const [name, value] of Object.entries(fields)) await editor.locator('[name="' + name + '"]').fill(value)
    const updated = await submit('action', editor.locator('[type=submit]'))
    assert.equal(updated.version, before.version + 1)
    await editor.waitFor({ state: 'hidden' })
    await close()
    return updated.data.dossiers.find(r => r.id === id)
  }

  const waterType = '清洗废水'
  const filing = await create({
    kind: 'filing', creditCode, permit: '模拟环评字001', procedures: ['有环评批复与明确转移水量的'],
    waterTypes: [{ waterType, limit: 100 }],
  }, ['营业执照', '环评批复'])
  assert.equal((await west.api('state')).data.dossiers.find(r => r.id === filing), undefined)
  await act(west, 'approve', filing, {}, 403)
  assert.equal((await handle(filing, '审核通过')).status, '通过审核')
  const agreement = await create({
    kind: 'agreement', destination, start: '2026-01-01', expiry: '2026-12-31', items: [{ waterType, contractAmount: 80 }],
  }, ['转移合同'])
  assert.equal((await act(receiver, 'approve', agreement)).status, '合同有效')
  const contract = await select(agreement)
  assert.match(await contract.locator(':scope > header').innerText(), /合同有效/)
  const annual = await create({ kind: 'annual', parent: agreement, year: '2026', planLines: [{ waterType, amount: 70 }] })
  assert.equal((await handle(annual, '审核通过')).status, '通过审核')
  const pickup = await create({
    kind: 'pickup', parent: annual, waterType, day: '2026-12-17', slot: '08:00–12:00', amount: 5, station: address,
  })
  assert.equal((await handle(pickup, '核查定性')).taskLabel, '核验资质')
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal((await handle(pickup, '核验资质', { scope: waterType, expiry: '2027-12-31' })).taskRole, '企业经办人')
  const order = await act(producer, 'submit', pickup)
  assert.deepEqual([order.profileId, order.agreementId, order.parent], [filing, agreement, annual])
  assert.equal(order.status, '处理中心确认')
  const submitted = await progress(pickup, '受理与派车')
  assert.equal(await submitted.locator('.br-chain li[data-state="done"]').count(), 6)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))

  // Follow the same pickup after the disposal center and driver take over.
  const driver = await actor()
  await driver.login('demo04')
  assert.equal((await act(receiver, 'approve', pickup)).status, '待调度')
  const assignment = { plate: '粤S·T0001' }
  await act(receiver, 'dispatchPickup', pickup, assignment, 403)
  await act(industry, 'dispatchPickup', pickup, assignment)
  await progress(pickup, '司机接单')
  await act(driver, 'acceptPickup', pickup)
  await act(driver, 'arrivePickup', pickup)
  await progress(pickup, '核验废水类别与水量')
  const scaleId='现场地磅A'
  await act(driver,'checkSite',pickup,{actualType:waterType,scaleId})
  await act(driver,'preWeigh',pickup,{...assignment,scaleId,weight:8,calibration:'2027-01-01',sourceLabel:'模拟前称-01'})
  await act(driver,'startPumping',pickup)
  const onsite = { ...assignment, scaleId, afterWeight:12.8, driverOpinion:'认可本站实测量', actualDay: '2026-12-17', actual: 4.8, actualType: waterType, sourceLabel: '模拟现场磅单-01', note: '本站实测比申请量少 0.2 吨' }
  await act(receiver, 'verifyPickup', pickup, onsite, 403)
  await act(driver, 'verifyPickup', pickup, onsite)
  await act(producer, 'confirmHandover', pickup)
  const verified = await progress(pickup, '上传现场影像')
  const checked = verified.locator('.br-chain li[data-state=done]').filter({ hasText: '核验废水类别与水量' })
  await checked.locator('button').press('Enter')
  assert.match(await verified.locator('.br-step-info').innerText(), /清洗废水.*4\.8/)
  await button(verified, '跟随进度').press('Enter')
  assert.match(await verified.locator('.br-step-info').innerText(), /上传现场影像/)

  await act(driver, 'collect', pickup, {}, 409)
  await act(driver, 'upload', pickup, {
    purpose: '现场影像', name: 'site.png',
    dataURL: sitePng,
  })
  await act(driver, 'collect', pickup, { ...onsite, actual: 4.7 }, 409)
  const shipment = await act(driver, 'collect', pickup)
  assert.deepEqual([shipment.status, shipment.collectType, shipment.collected], ['转移中', waterType, 4.8])
  await page.setViewportSize({ width: 1680, height: 1280 })
  await act(driver,'departPickup',pickup)
  await act(driver,'factoryArrival',pickup)
  await progress(pickup, '整车接收')
  const weighing = { actualDay: '2026-12-17', actual: 4.5, sourceLabel: '模拟中心磅单-02' }
  await act(driver, 'receive', pickup, weighing, 403)
  await act(branch, 'receive', pickup, weighing, 403)
  const received = await act(receiver, 'receive', pickup, weighing)
  assert.deepEqual([received.status, received.receiveType, received.received], ['已接收', waterType, 4.5])
  await progress(pickup, '处理登记')
  const proof = { disposed: 4.1, disposeDay: '2026-12-17', discharge: '未排放', destinationAfter: '回用' }
  await act(receiver,'startProcessing',pickup)
  await act(receiver, 'waterReceipt', pickup, proof)
  await progress(pickup, '处置凭证与回执')
  await act(receiver, 'reconcile', pickup, { note: '缺少凭证' }, 409)
  const issued = await upload(receiver, pickup, '处置凭证')
  assert.ok(issued.receipt)
  await act(receiver, 'reconcile', pickup, { note: '复核中心磅单及处理量' })
  await progress(pickup, '企业确认对账')
  const confirmation = { note: '核对联单、现场与中心磅单、处置回执' }
  await act(receiver, 'settle', pickup, confirmation, 403)
  await act(sampleOwner, 'settle', pickup, confirmation, 403)
  await act(producer, 'settle', pickup, confirmation)
  const completed = (await branch.api('state')).data.dossiers.find(r => r.id === pickup)
  assert.deepEqual([completed.amount, completed.verifiedAmount, completed.collected, completed.received, completed.disposed],
    [5, 4.8, 4.8, 4.5, 4.1])
  assert.equal(completed.billingAmount, 4.8)
  assert.deepEqual([completed.verifiedSource, completed.collectSource, completed.receiveSource],
    [onsite.sourceLabel, onsite.sourceLabel, weighing.sourceLabel])
  assert.deepEqual([completed.billing, completed.receipt, completed.evidence.closed], ['已确认', issued.receipt, true])
  const final = await select(pickup)
  assert.equal(await final.locator('.br-chain li[data-state=done]').count(), 16)
  assert.match(await final.locator('.br-journey header').innerText(), /已完成\s*16\s*\/\s*16/)
  assert.match(await final.locator('.br-step-info').innerText(), /企业确认对账[\s\S]*已确认/)
  assert.ok((await final.locator('.br-step-info').innerText()).includes(issued.receipt))
  if (process.env.WASTE_BRANCH_SHOT) {
    await page.bringToFront()
    await desk.screenshot({ path: process.env.WASTE_BRANCH_SHOT, animations: 'disabled' })
  }
  await desk.locator('.br-risk').press('Enter')
  await page.locator('[data-page="supervision"] .sv-insights').waitFor()
  assert.equal(await page.locator('.vf-flow').count(), 0)
  await button(page, '返回零散废水监管').press('Enter')
  await desk.waitFor()
  const outside = (await west.api('state')).data
  assert.ok(outside.companies.length > 0 && outside.companies.every(row => row.zone === '西部园区'))
  assert.ok(outside.dossiers.every(r => r.zone === '西部园区'))
  assert.ok(!outside.dossiers.some(r => [filing, agreement, annual, pickup].includes(r.id)))
  for (const route of ['cross', 'variance']) {
    await page.goto(origin + '/ims/#' + route)
    const panel = page.locator('[data-page="' + route + '"] .gridcard')
    await panel.locator('input[type=search]').fill(pickup)
    await panel.getByText(pickup, { exact: true }).first().waitFor()
    assert.ok((await panel.innerText()).includes('4.8'))
    if (route === 'variance') {
      assert.ok((await panel.innerText()).includes('-0.2'))
      const [download] = await Promise.all([page.waitForEvent('download'), button(panel, '导出').click()])
      const csv = await readFile(await download.path(), 'utf8')
      assert.ok(csv.includes(pickup) && csv.includes('-0.2'))
      assert.ok(!outside.dossiers.some(r => csv.includes(r.id)))
    }
  }

  const inspector = await actor(), reviewer = await actor()
  const { user: agent } = await inspector.login('demo06')
  await reviewer.login('demo07')
  for (const who of [branch, inspector, reviewer]) {
    const { data } = await who.api('state')
    for (const key of ['companies', 'alerts', 'dossiers', 'vehicles', 'contracts'])
      assert.ok(data[key].every(row => row.zone === zone), key + ' 只能包含本辖区数据')
  }
  async function alert(who, action, id, fields, expected = 200) {
    const { version } = await who.api('state')
    const updated = await who.api('action', { key: 'alerts', version, action, id, fields }, expected)
    if (expected === 200) return updated.data.alerts.find(r => r.source === pickup && r.type === '计量待核实')
  }
  const source = { company, type: '计量待核实', level: '中风险', source: pickup, reason: '复查本站实测量' }
  await alert(branch, 'save', '', source, 403)
  await alert(inspector, 'save', '', { ...source, zone: '西部园区' }, 403)
  await inspector.page.goto(origin + '/ims/#alerts')
  await button(inspector.page, '登记预警').click()
  const registration = inspector.page.locator('dialog[open] #editor')
  assert.equal(await registration.locator('[name=company],[name=zone],[name=owner]').count(), 0)
  await registration.locator('[name=source]').selectOption(pickup)
  await registration.locator('[name=type]').selectOption(source.type)
  await registration.locator('[name=reason]').fill(source.reason)
  const issuedAlert = await submit('action', registration.locator('[type=submit]'))
  const issue = issuedAlert.data.alerts.find(row => row.source === pickup && row.type === source.type)
  assert.ok(issue && issue.company === company && issue.zone === zone)
  await alert(inspector, 'save', '', source, 409)
  assert.ok(!(await west.api('state')).data.alerts.some(r => r.id === issue.id))
  const checkedIssue = await alert(inspector, 'inspect', issue.id, { note: '已比对现场记录及企业意见' })
  assert.equal(checkedIssue.owner, agent.name)
  assert.equal(checkedIssue.status, '复核中')
  const outcome = { basis: '本站磅单与企业意见一致', conclusion: '偏差已说明' }
  await alert(inspector, 'close', issue.id, outcome, 403)
  await reviewer.page.goto(origin + '/ims/#review')
  await reviewer.page.locator('[data-page="review"] .gridcard').waitFor()
  assert.equal(await button(reviewer.page, '登记预警').count(), 0)
  assert.equal((await alert(reviewer, 'close', issue.id, outcome)).status, '已办结')
  assert.deepEqual(errors, [])
  console.log('环境局工作台通过 · 属地隔离、入驻审核、报备、合同、年度计划、收运核验、派车、本站计量、整车接收、处理与对账、16/16 完成、移动端键盘办理、辖区导出、核查与复核分岗')
} finally {
  await browser?.close()
  if (server.exitCode == null) {
    const closed = once(server, 'exit')
    server.kill()
    await closed
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 4 })
}
