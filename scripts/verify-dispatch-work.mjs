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
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const account = 'demo00'
  const login = await page.request.post(base + 'account/login', {
    data: { account, password: users.get(account) },
  })
  assert.equal(login.status(), 200)
  const actor = (await login.json()).data.user
  assert.equal(actor.role, '演示管理员')
  const url = 'http://127.0.0.1:' + port + '/ims/#cockpit/screen'
  const ui = (s) => page.locator(s)
  const field = (name) => page.getByLabel(name, { exact: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(7000)
  await page.goto(url)
  await ui('.ds-lanes').waitFor()
  await field('隐藏废水转移').click()
  await field('放大地图').click()
  await ui('.dg-detail[data-zoom="1.50"]').waitFor()
  await ui('.ds-map').press('ArrowRight')
  await field('搜索收运任务').fill('PC-2612')
  const location = await ui('.ds-world').boundingBox()
  await field('任务范围').selectOption('司机任务反馈')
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
  await field('刷新数据').click()
  await ui('.ds-sync button:enabled').waitFor()
  assert.equal(await note.inputValue(), '临时库验证接单')
  await ui('.ds-inline button[type=submit]').click()
  await ui('.ds-lanes').waitFor()
  await ui('.dg-detail[data-zoom="1.50"]').waitFor()
  assert.deepEqual(await ui('.ds-world').boundingBox(), location)
  assert.equal(await field('搜索收运任务').inputValue(), 'PC-2612')
  assert.equal(await ui('.ds-water').count(), 0)
  assert.equal(page.url(), url)
  const after = (await (await page.request.get(base + 'state')).json()).data
  assert.equal(after.data.batches.find((r) => r.id === id).driverNode, '接单')
  const pending = after.data.batches.filter((r) => r.status === '待派车')
  assert.ok(pending.length > 1)
  await field('任务范围').selectOption('园区调度沙盘')
  await ui('.ds-fleet').getByText('清空', { exact: true }).click()
  await field('勾选 ' + pending[0].id).check()
  await ui('.ds-work-foot .ds-run').click()
  assert.match(await ui('.ds-inline .bp-confirm').innerText(), /1 批/)
  await ui('.ds-inline button[type=submit]').click()
  await ui('.ds-lanes').waitFor()
  const result = (await (await page.request.get(base + 'state')).json()).data
  for (const [i, batch] of pending.entries()) {
    assert.equal(result.data.batches.find((r) => r.id === batch.id).status, i === 0 ? '已派车' : '待派车')
  }
  assert.deepEqual(await ui('.ds-world').boundingBox(), location)
  assert.equal(await field('搜索收运任务').inputValue(), 'PC-2612')
  assert.equal(await ui('.ds-water').count(), 0)
  assert.equal(page.url(), url)
  assert.deepEqual(errors, [])
  console.log('Dispatch operation OK', id, '接单，沙盘仅派选中批次，已恢复总览位置、筛选和布局')
} finally {
  await browser?.close()
  if (server.exitCode == null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 3 })
}
