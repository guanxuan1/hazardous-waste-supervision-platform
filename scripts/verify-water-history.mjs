import { sitePng, sampleData } from './fixtures/registration-materials.mjs'
// Read the bundled demonstration seed in an isolated server. Never attach to an existing database.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const jar = process.env.WASTE_TEST_JAR || 'backend/waste-bootstrap/target/waste-bootstrap.jar'
const dir = await mkdtemp(join(tmpdir(), 'water-history-'))
const server = spawn('java', ['-jar', jar, '--server.address=127.0.0.1', '--server.port=0',
  '--waste.initial-dir=' + dir, '--waste.db=' + join(dir,'history.sqlite3'), '--waste.demo-logins=true'],
  { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'dongguan' } })
let logs = ''
for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs += chunk })
try {
  for (let i = 0; i < 350 && !logs.includes('Started WasteApplication') && server.exitCode == null; i++)
    await wait(100)
  const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port && server.exitCode == null, '临时服务未启动，请先构建后端或指定 WASTE_TEST_JAR')
  const origin = 'http://127.0.0.1:' + port
  const file = (await readdir(dir)).find(name => /^platform-.*\.txt$/.test(name))
  const users = new Map((await readFile(join(dir, file), 'utf8')).trim().split(/\r?\n/).slice(4).map(line => line.split('\t')))
  const sessions = new Map()
  const id = 'YW-2612-004'
  const record = data => data.data.dossiers.find(r => r.id === id)
  async function api(account, path, body, expected = 200) {
    const headers = { Origin: origin, 'Content-Type': 'application/json' }
    if (sessions.has(account)) headers.Cookie = sessions.get(account)
    const response = await fetch(origin + '/api/v1/' + path, {
      headers, method: body ? 'POST' : 'GET', body: JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(15000),
    })
    const result = await response.json()
    assert.equal(response.status, expected, [account, path, body?.action, result.message].join(' · '))
    if (path === 'account/login') sessions.set(account, response.headers.getSetCookie()[0].split(';')[0])
    return result.data
  }
  const state = account => api(account, 'state?d1=true')
  async function act(account, action, fields = {}, expected = 200) {
    const { version } = await state(account)
    const data = await api(account, 'action?d1=true', { version, action, fields, key: 'dossiers', id }, expected)
    if (expected === 200) return record(data)
    assert.equal((await state(account)).version, version)
  }

  const [company, regulator, driver, center, operator] = ['demo01','demo02','demo04','demo05','demo08']
  for (const account of [company, regulator, driver, center, operator])
    await api(account, 'account/login', { account, password: users.get(account) })
  const historical = (await state(regulator)).data.dossiers.filter(r => r.kind === 'pickup' && r.status === '已接收')
  assert.equal(historical.length, 47)
  assert.ok(historical.every(r => r.legacyPickup && r.mine && r.taskLabel === '核查定性'
    && !r.evidence.photo && !r.evidence.permitted && !r.receipt))
  assert.equal(record(await state(driver)).taskLabel, '补传现场影像')
  assert.equal(record(await state(center)).taskLabel, '登记处理结果')
  const source = record(await state(company))
  const approval = await act(regulator, 'classify', {objectClass:'零散工业废水', route:'零散工业废水', note:'测试核对'})
  assert.equal(approval.taskLabel, '核验资质')
  await act(regulator, 'verifyPermit', {
    destination: source.destination, scope: source.waterType, expiry: '2027-01-01', note: '测试核验许可',
  })
  const draft = await act(center, 'waterReceipt', {
    disposed: 1.7, disposeDay: source.receiveDay, discharge: '未排放', destinationAfter: '回用',
  })
  assert.equal(draft.taskLabel, '回传处置凭证')
  const issued = await act(center, 'upload', {purpose:'处置凭证', name:'receipt.pdf',
    dataURL:sampleData('历史凭证')})
  assert.equal(issued.taskLabel, '待补证或复核')
  await act(center, 'reconcile', {}, 409)
  await act(driver, 'upload', {purpose:'现场影像', name:'proof.png',
    dataURL:sitePng})
  const city = record(await state(operator))
  assert.ok(city.evidence.closed && city.evidence.photo && city.evidence.proofAt && !city.files.length)
  assert.equal(record(await state(center)).taskLabel, '发起对账')
  await act(center, 'reconcile')
  await act(company, 'settle')
  for (const account of sessions.keys()) {
    const now = record(await state(account))
    assert.equal(now.collected, source.collected)
    assert.equal(now.received, source.received)
    assert.equal(now.receipt, issued.receipt)
    assert.equal(now.billing, '已确认')
    assert.equal(now.billingAmount, source.collected)
  }
  console.log('历史单五端补证与对账通过', id, source.collected, source.received, issued.disposed, issued.receipt)
} finally {
  if (server.exitCode == null) {
    const closed = once(server, 'exit')
    server.kill()
    await closed
  }
  await rm(dir, { recursive:true, force:true, maxRetries:4 })
}
