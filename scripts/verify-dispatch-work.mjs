// Run after building the backend. Start a private server and exercise only a new temporary database.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { once } from 'node:events'

import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
let browser
const dir = await mkdtemp(join(tmpdir(), 'waste-dispatch-'))
const server = spawn(
  'java',
  [
    '-jar',
    'backend/waste-bootstrap/target/waste-bootstrap.jar',
    '--server.port=0',
    '--waste.portal=' + join(process.cwd(), 'frontend', 'dist'),
    '--waste.ims=' + join(process.cwd(), 'ims', 'dist'),
    '--waste.initial-dir=' + dir,
    '--waste.db=' + join(dir, 'demo.sqlite3'),
  ],
  { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'dongguan' } },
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
      .split('\n')
      .slice(4)
      .map((line) => line.split('\t')),
  )
  browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const account = 'demo00'
  async function login(account) {
    const response = await page.request.post(base + 'account/login', {
      data: { account, password: users.get(account) },
    })
    assert.equal(response.status(), 200)
    return (await response.json()).data.user
  }
  const actor = await login(account)
  assert.equal(actor.role, '演示管理员')
  const url = 'http://127.0.0.1:' + port + '/ims/#cockpit/screen'
  const ui = (s) => page.locator(s)
  const field = (name) => page.getByLabel(name, { exact: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(10000)
  const read = async () => (await (await page.request.get(base + 'state')).json()).data
  const submit = ui('.ds-inline button[type=submit]')
  const spaces = ui('.dw-spaces button')
  async function save() {
    const result = page.waitForResponse(base + 'action')
    await submit.click()
    const response = await result
    const json = await response.json()
    assert.equal(response.status(), 200, json.message)
    await ui('.ds-inline').waitFor({ state: 'detached' })
    return json.data
  }
  async function refresh() {
    const response = page.waitForResponse(base + 'state')
    await field('刷新数据').click()
    assert.equal((await response).status(), 200)
    await ui('.ds-sync button:enabled').waitFor()
  }
  // Prepare genuine admission records in this private database. The UI must not bypass missing records.
  async function register(id,action,fields) {
    const current=await read()
    const res=await page.request.post(base+'action',{data:{account,role:actor.role,version:current.version,
      action,key:'batches',id,fields}})
    const result=await res.json()
    assert.equal(res.status(),200,result.message)
    return result.data
  }
  const candidate=(await read()).data.batches.find(r=>r.status==='待派车')
  await register(candidate.id,'classify',{objectClass:'实验室废液',route:'液态危险废物',note:'试点判定表'})
  await register(candidate.id,'verifyPermit',{scope:candidate.code,destination:candidate.destination,
    expiry:'2028-01-01',note:'核对许可'})
  const valid={calibratedUntil:'2029-01-01',online:true,pumpInterrupted:false,stable:true,postureOk:true,
    uncertaintyT:0.01,uncertaintyBasis:'示例标定'}
  await register(candidate.id,'collect',{...valid,kind:'monitor',at:'2026-01-01T08:00:00',source:'PRE',recordId:'M1',levelPct:50})
  await register(candidate.id,'link',{manifest:'UI-LD-01',manifestStatus:'办理中'})
  await page.goto(url)
  await ui('.dw-stages').waitFor()
  await field('模块设置').click()
  await page.getByRole('switch', { name: '运力与预约' }).click()
  await page.keyboard.press('Escape')
  assert.equal(await ui('.dw-capacity').count(), 0)
  // Searching resets the camera. Capture the adjusted viewport after applying the filter.
  await field('搜索地图').fill('PC-2612')
  await field('放大地图').click()
  await ui('.dg-detail[data-zoom="1.50"]').waitFor()
  await ui('.ds-map').press('ArrowRight')
  const location = await ui('.ds-world').boundingBox()
  await ui('.ds-nav-toggle').click()
  await ui('#rail').getByText('司机任务反馈', { exact: true }).click()
  await field('下一步').selectOption('接单')
  const id = await ui('.ds-jobs article b').first().innerText()
  await ui('.ds-jobs article button').first().click()
  await ui('.ds-work-foot').getByText('接单', { exact: true }).click()
  const note = ui('.ds-inline form textarea')
  await note.fill('临时库验证接单')
  await field('返回总览').click()
  await ui('.moduleNav a[href="#cockpit/screen"]').click()
  await ui('#rail').getByText('收运周计划', { exact: true }).click()
  assert.equal(await field('任务范围').inputValue(), '司机任务反馈')
  await refresh()
  assert.equal(await note.inputValue(), '临时库验证接单')
  // A second tab in the same browser signs in while the previous account's form is still open.
  const initial = await read()
  await login('demo03')
  const rejected = page.waitForResponse(base + 'action')
  await submit.click()
  const denial = await rejected
  assert.equal(denial.status(), 403)
  assert.match((await denial.json()).message, /账号或岗位已变更/)
  assert.equal(await note.inputValue(), '临时库验证接单')
  await login(account)
  assert.equal((await read()).version, initial.version)
  const after = await save()
  async function checkOverview() {
    await ui('.dw-stages').waitFor()
    await ui('.dg-detail[data-zoom="1.50"]').waitFor()
    assert.deepEqual(await ui('.ds-world').boundingBox(), location)
    assert.equal(await field('搜索地图').inputValue(), 'PC-2612')
    assert.equal(await ui('.dw-capacity').count(), 0)
    assert.equal(page.url(), url)
  }
  await checkOverview()
  assert.equal(after.data.batches.find((r) => r.id === id).driverNode, '接单')
  const pending = after.data.batches.filter((r) => r.status === '待派车')
  assert.ok(pending.length > 1)
  const first = pending[0]
  const task = (state) => state.data.batches.find((row) => row.id === first.id)
  await ui('.dw-ticket').filter({ hasText: first.id }).click()
  assert.equal(await ui('.tc-detail h2').innerText(), first.id)
  await ui('.tc-action .tc-primary:enabled').waitFor()
  await ui('.tc-action').getByText('查看方案', { exact: true }).click()
  await ui('.pc-pool').waitFor()
  assert.equal(await ui('.pc-pool input:checked').count(), 1)
  assert.equal(await ui('.pc-pool input:checked').getAttribute('aria-label'), first.id)
  await ui('.pc-pool').getByText('清空', { exact: true }).click()
  assert.equal(await ui('.pc-confirm').isDisabled(), true)
  await ui('.pc-pool input[aria-label="' + first.id + '"]').check()
  // This scenario exercises one complete trip. Shared trips must finish every stop before receipt.
  await ui('.pc-vehicle').filter({ hasText: '粤S·T0001' }).click()
  await ui('.pc-confirm:enabled').waitFor()
  await ui('.pc-plan').nth(2).click()
  await ui('.pc-result').getByText('保存方案', { exact: true }).click()
  assert.equal((await read()).version, after.version)
  await ui('.pc-confirm').click()
  assert.match(await ui('.ds-inline .bp-confirm').innerText(), /1 批/)
  // A concurrent edit makes the frozen preview obsolete, without changing its selected task.
  const concurrent = await page.request.post(base + 'action', {
    data: {
      version: after.version,
      account,
      role: actor.role,
      key: 'batches',
      action: 'setRoute',
      id: pending[1].id,
      fields: { metric: 'mins' },
    },
  })
  assert.equal(concurrent.status(), 200)
  await refresh()
  await ui('.ds-inline .ds-warning').waitFor()
  assert.equal(await submit.isDisabled(), true)
  assert.match(await ui('.ds-inline .bp-confirm').innerText(), new RegExp(first.id))
  await field('关闭办理面板').click()
  await ui('.pc-confirm:enabled').click()
  await ui('.ds-inline textarea[name=note]').fill('对比里程与作业预留后采用综合方案')
  // Hold the actual request while checking the pending state, then continue to the isolated server.
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  await page.route(
    base + 'action',
    async (route) => {
      await gate
      await route.continue()
    },
    { times: 1 },
  )
  const adoption = save()
  try {
    await ui('.dw-spaces button:disabled').first().waitFor()
    assert.equal(await ui('.dw-spaces button:disabled').count(), 4)
    assert.equal(await field('关闭办理面板').isDisabled(), true)
    await page.keyboard.press('Escape')
    assert.equal(await submit.isDisabled(), true)
  } finally {
    release()
  }
  const result = await adoption
  assert.equal(result.version, after.version + 2)
  assert.equal(task(result).dispatchDecision.metric, 'balanced')
  assert.equal(task(result).dispatchDecision.review.reason, '对比里程与作业预留后采用综合方案')
  assert.equal(task(result).dispatchDecision.review.selected.metric, 'balanced')
  assert.ok(task(result).dispatchDecision.review.selected.service >= 10)
  assert.equal(task(result).events.at(-1).action, '派车')
  assert.ok(result.data.logs.some((entry) => entry.action === '派车' && entry.target === first.id))
  assert.equal(await ui('.tc-detail h2').innerText(), first.id)
  for (const [i, batch] of pending.entries()) {
    assert.equal(result.data.batches.find((r) => r.id === batch.id).status, i === 0 ? '已派车' : '待派车')
  }
  const handover = +(first.amount - 0.1).toFixed(3)
  const received = +(first.amount - 0.2).toFixed(3)
  const actions = [
    ['接单', '司机接单', '已派车'],
    ['到达', '司机到达', '已派车'],
    ['现场交接', '现场交接', '在途', 'handover', handover],
    ['离开', '司机离开', '在途'],
    ['到厂签收', '末端签收', '已签收', 'received', received],
  ]
  let state = result
  for (const [button, event, status, key, value] of actions) {
    if(button==='现场交接'){
      state=await register(first.id,'upload',{purpose:'现场影像',name:'test.png',
        dataURL:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='})
      await refresh()
    }
    if(button==='离开'){
      for(const kind of ['scale','level','flow','duration'])state=await register(first.id,'collect',{...valid,
        kind,source:'TARGET-'+kind,recordId:first.id,at:task(state).handoverAt,task:task(state).task,minutes:12,
        value:handover,unit:kind==='scale'?'t':'m3',densityKgM3:1000,basis:'样本密度'})
      await refresh()
    }
    await ui('.tc-action').getByText(button, { exact: true }).click()
    if (key) {
      await ui('.ds-inline select[name=weightSource]').selectOption('过磅单')
      await ui('.ds-inline input[name=' + key + ']').fill(String(value))
    }
    const before = state
    state = await save()
    assert.equal(await ui('.tc-detail h2').innerText(), first.id)
    assert.equal(state.version, before.version + 1)
    assert.equal(task(state).status, status)
    const entry = task(state).events.at(-1)
    assert.equal(entry.action, event)
    assert.equal(entry.beforeStatus, task(before).status)
    assert.equal(entry.afterStatus, status)
    assert.equal(entry.account, account)
    assert.ok(entry.time && typeof entry.abnormal === 'boolean')
    assert.ok(state.data.logs.some((log) => log.target === first.id && log.action === event))
  }
  assert.equal(task(state).amount, first.amount)
  assert.equal(task(state).handover, handover)
  assert.equal(task(state).received, received)
  assert.equal(task(state).events.at(-1).abnormal, true)
  await ui('.tc-tabs button').nth(1).click()
  const audit = await ui('.tc-audit').innerText()
  for (const action of ['派车', ...actions.map(([, name]) => name)]) assert.ok(audit.includes(action))
  assert.match(audit, /待派车 → 已派车/)
  assert.match(audit, /在途 → 已签收/)
  await spaces.first().click()
  await checkOverview()
  assert.equal((await read()).data.batches.filter((r) => r.status === '待派车').length, pending.length - 1)
  assert.equal(Number(await ui('.dw-stages [data-stage="待派车"] b').innerText()), pending.length - 1)
  assert.equal(
    Number(await ui('.dw-stages [data-stage="已签收"] b').innerText()),
    after.data.batches.filter((r) => r.status === '已签收').length + 1,
  )
  assert.equal(await ui('.dw-ticket').filter({ hasText: first.id }).count(), 0)
  // A site reading is a percentage trend. It cannot supply missing transport weights.
  await page.goto(url.split('#')[0] + '#traceability/' + first.id)
  const openEvidence = async (name) => {
    await ui('.tg-ident button').click()
    await page.getByRole('button', { name: '全过程校验', exact: true }).first().click()
    await ui('#dialog').getByRole('button', { name, exact: true }).click()
  }
  const edit = key => ui('#dialog [name="' + key + '"]')
  async function sendEvidence() {
    const pending = page.waitForResponse(base + 'action')
    await ui('#dialog button[type=submit]').click()
    const response = await pending
    const json = await response.json()
    assert.equal(response.status(), 200, json.message)
    await ui('#dialog[open]').waitFor({state:'hidden'})
    return json.data
  }
  const point = saved => saved.forecast.rows.find(p => p.company === first.company && p.site === first.site && p.code === first.code)
  for (const [day, level] of [[15, 70], [16, 75], [17, 80]]) {
    await openEvidence('补录点位液位')
    await edit('source').fill('TEST-LEVEL')
    await edit('recordId').fill('READ-' + day)
    await edit('at').fill('2026-12-' + day + 'T08:00')
    await edit('calibratedUntil').fill('2027-12-31')
    await edit('online').selectOption('是')
    await edit('levelPct').fill(String(level))
    await edit('note').fill('临时库液位趋势验证')
    const snapshot = await sendEvidence()
    assert.equal(point(snapshot).levelTrend.fullDate, day === 17 ? '2026-12-21' : null)
    assert.equal(task(snapshot).received, received)
  }
  await openEvidence('登记库存台账')
  await edit('source').fill('TEST-STOCK')
  await edit('recordId').fill('LEDGER-1')
  await edit('at').fill('2026-12-17T09:00')
  for (const [key,value] of Object.entries({openingT: 1, closingT: 1, treatedT: 0, generatedT: handover}))
    await edit(key).fill(String(value))
  await edit('note').fill('临时库库存平衡核对')
  const inventory = point(await sendEvidence()).inventory
  assert.equal(inventory.generatedT, handover)
  assert.equal(inventory.generatedWeekT, null)
  assert.deepEqual(errors, [])
  console.log(
    'Dispatch operation OK',
    id,
    first.id,
    '预演、版本保护、派车、接单、到达、交接、离开、签收及审计',
  )
} finally {
  await browser?.close()
  if (server.exitCode == null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 3 })
}
