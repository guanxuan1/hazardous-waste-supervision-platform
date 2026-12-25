// Run from the repository root. Only the private server below receives requests.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const jar = process.env.WASTE_TEST_JAR || 'backend/waste-bootstrap/target/waste-bootstrap.jar'
const seed = JSON.parse(await readFile('backend/waste-regulation/src/main/resources/demo/dongguan.json', 'utf8'))
const zone = '东部园区'
const center = seed.companies.find(row => row.type === '处置单位' && row.zone === zone)
const driver = seed.users.find(row => row.account === 'demo04')
const destination = center.name
assert.equal(driver.company, destination)
const dir = await mkdtemp(join(tmpdir(), 'waste-water-chain-'))
const useBrowser = process.argv.includes('--browser')
let windows
const server = spawn('java', ['-jar', jar, '--server.address=127.0.0.1', '--server.port=0',
  ...(useBrowser ? ['--waste.portal=' + join(process.cwd(), 'frontend/dist'), '--waste.ims=' + join(process.cwd(), 'ims/dist')] : []),
  '--waste.initial-dir=' + dir, '--waste.db=' + join(dir, 'chain.sqlite3'), '--waste.demo-logins=true'],
  { windowsHide:true, env:{...process.env, WASTE_SCENARIO:'dongguan'} })
let logs = ''
server.stdout.on('data', chunk => { logs += chunk })
server.stderr.on('data', chunk => { logs += chunk })
try {
  for (let i = 0; i < 350 && !logs.includes('Started WasteApplication') && server.exitCode == null; i++)
    await wait(100)
  const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port && server.exitCode == null, '临时服务未启动，请先构建后端或指定 WASTE_TEST_JAR')
  const origin = 'http://127.0.0.1:' + port
  if (useBrowser) windows = await (await import('./fixtures/water-windows.mjs')).openWindows(origin)
  const file = (await readdir(dir)).find(name => /^platform-.*\.txt$/.test(name))
  const users = new Map((await readFile(join(dir, file), 'utf8')).trim().split(/\r?\n/).slice(4).map(line => line.split('\t')))

  // Each client keeps its own cookie. Never reuse a privileged session to simulate a different user.
  function client(role) {
    // Simulate driver feedback via the service and check out-of-zone access in an isolated session.
    if (windows && role !== '司机' && role !== '西部分局') return windows.client(role)
    let cookie
    return async (path, body, expected = 200) => {
      const headers = { Origin: origin }
      if (cookie) headers.Cookie = cookie
      if (body) headers['Content-Type'] = 'application/json'
      const response = await fetch(origin + '/api/v1/' + path, {
        method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
        redirect: 'error', signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      assert.equal(response.status, expected, [role, path, body?.action, body?.id, result.message].filter(Boolean).join(' · '))
      if (response.ok) {
        assert.equal(result.code, '0')
        if (path === 'account/login' || path === 'account/update') {
          cookie = response.headers.getSetCookie()[0]?.split(';')[0]
          assert.ok(cookie, role + ' 登录未签发会话')
        }
      }
      return result.data
    }
  }

  const enterprise = client('企业'), branch = client('东部分局'), receiver = client('东部中心')
  const dispatcher = client('东部中心调度员'), truck = client('司机'), west = client('西部分局')
  const login = (api, account, password = users.get(account)) => api('account/login', {account, password})
  const state = api => api('state')
  const row = async (api, id) => (await state(api)).data.dossiers.find(r => r.id === id)
  async function pending(api, id, label) {
    const task = await row(api, id)
    assert.ok(task?.mine, id + ' 应进入对应岗位的待办')
    if (label) assert.equal(task.taskLabel, label)
    return task
  }
  await Promise.all([login(branch, 'demo02'), login(receiver, destination, center.phone),
    login(truck, driver.account), login(west, 'demo10')])
  const owner = await receiver('account/update', {currentPassword:center.phone, password:randomUUID()})
  assert.equal(owner.user.role, '处置员')
  assert.equal(owner.user.initial, false)
  const staff = {account:'east-dispatch', role:'调度员', name:'东部演示调度', phone:'13000000002', password:randomUUID()}
  const team = await receiver('account/employees', staff)
  assert.ok(team.employees.some(employee => employee.account === staff.account && employee.companyId === center.id))
  const dispatchLogin = await login(dispatcher, staff.account, staff.password)
  assert.equal(dispatchLogin.user.type, 'employee')
  assert.equal(dispatchLogin.user.role, staff.role)
  assert.equal(dispatchLogin.user.companyId, center.id)
  console.log('处理中心修改初始密码、开通本单位调度员、独立登录通过')

  const company = '演示清源电子制造有限公司', creditCode = '91441900123456789X'
  const contact = '演示经办', address = '演示镇街 1 号', phone = '13000000001', password = randomUUID()
  const sms = await enterprise('account/sms', {phone, purpose:'register'})
  assert.equal(sms.simulated, true)
  const registration = await enterprise('account/register', {company, creditCode, zone, contact, address,
    phone, password, confirm:password, terms:true, ticket:sms.ticket, code:sms.code})
  const {id, revision} = registration
  assert.equal(registration.kind, '新企业注册')
  assert.equal(registration.status, '审核中')
  await enterprise('account/login', {account:creditCode, password}, 401)
  await enterprise('state', undefined, 401)
  assert.ok((await branch('account/registrations')).some(item => item.id === id))
  assert.ok(!(await west('account/registrations')).some(item => item.id === id))
  const decision = {id, revision, decision:'通过审核', note:'已核对演示企业资料与授权', checked:true}
  await west('account/review', decision, 403)
  await branch('account/review', decision)
  const result = await enterprise('account/progress', {id, password})
  assert.equal(result.status, '通过审核')
  const {user} = await login(enterprise, creditCode, password)
  assert.equal(user.type, 'company')
  assert.equal(user.companyId, result.companyId)
  assert.equal(user.company, company)
  assert.equal(user.role, '企业经办人')
  console.log('新企业注册、属地核验、信用代码登录通过', id, user.companyId)

  // Use the current actor's read model and the service's optimistic version for each hand-off.
  async function act(api, action, id, fields = {}, expected = 200, revision) {
    const {version} = await state(api)
    const updated = await api('action', {key:'dossiers', version:revision ?? version, action, id, fields}, expected)
    if (expected !== 200) {
      assert.equal((await state(api)).version, version)
      return
    }
    assert.equal(updated.version, version + 1)
    return updated.data.dossiers.find(item => id ? item.id === id : item.company === company && item.kind === fields.kind)
  }
  const save = async fields => (await act(enterprise, 'save', '', {company, ...fields})).id
  const upload = (api, id, purpose) => act(api, 'upload', id, {purpose, name:purpose + '.pdf',
    dataURL:'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% ' + purpose + '\n%%EOF').toString('base64')})
  async function approve(api, id, status) {
    await act(enterprise, 'submit', id)
    await pending(api, id)
    await act(api, 'approve', id)
    assert.equal((await row(enterprise, id)).status, status)
  }
  const waterType = '清洗废水', day = '2026-12-17'
  const filing = await save({kind:'filing', legalPerson:'样本法人', creditCode, phone, contact, address,
    street:'演示镇街', process:'清洗', permit:'模拟环评字001', procedures:['有环评批复与明确转移水量的'],
    waterTypes:[{waterType, limit:100}]})
  await upload(enterprise, filing, '营业执照')
  await upload(enterprise, filing, '环评批复')
  await approve(branch, filing, '通过审核')
  assert.equal((await row(enterprise, filing)).companyId, user.companyId)
  assert.ok(!(await row(west, filing)))

  const agreement = await save({kind:'agreement', destination, contractType:'年度合同', reference:'TEST-HT-01',
    signedDay:'2026-01-01', start:'2026-01-01', expiry:'2026-12-31', items:[{waterType, contractAmount:80}]})
  await upload(enterprise, agreement, '转移合同')
  await approve(receiver, agreement, '合同有效')
  const annual = await save({kind:'annual', parent:agreement, year:'2026', waterType, amount:70, pollutants:'COD'})
  await approve(branch, annual, '通过审核')
  console.log('企业报备、中心确认合同、分局审核年度计划通过', filing, agreement, annual)

  const pickup = await save({kind:'pickup', parent:annual, waterType, day, slot:'上午', amount:5, contact, phone,
    precautions:'密闭运输', objectClass:'零散工业废水', certainty:'申请核定', declarationBasis:'核对样本报告'})
  await act(enterprise, 'submit', pickup, {}, 409)
  await act(enterprise, 'requestCheck', pickup)
  await pending(branch, pickup, '核查定性')
  assert.ok(!(await row(receiver, pickup)))
  await act(branch, 'classify', pickup, {objectClass:'零散工业废水', route:'零散工业废水', note:'已核对样本报告'})
  await pending(branch, pickup, '核验资质')
  await act(branch, 'verifyPermit', pickup, {destination, scope:waterType, expiry:'2027-12-31', note:'模拟许可'})
  await pending(enterprise, pickup, '提交拉水申请')
  await act(enterprise, 'submit', pickup)
  const order = await pending(dispatcher, pickup, '回复作业时间')
  assert.equal(order.agreementId, agreement)
  assert.equal(order.parent, annual)
  assert.equal(order.profileId, filing)
  const stale = (await state(dispatcher)).version
  await act(dispatcher, 'reply', pickup, {workDay:day, workSlot:'上午'})
  await pending(dispatcher, pickup, '受理派车')
  const assignment = {carrier:destination, plate:'粤S·T0001', driver:driver.name, licence:'DG-001', note:'模拟派车'}
  await act(dispatcher, 'approve', pickup, assignment, 409, stale)
  await act(dispatcher, 'approve', pickup, assignment)
  const task = await pending(truck, pickup, '确认接单')
  assert.equal(task.manifestNo, 'LS-' + pickup)
  assert.equal(task.plate, assignment.plate)
  console.log('核查定性、资质核验、正式申请、回复排期、派车与司机收单通过', task.manifestNo)

  assert.equal(task.pickupStage, '待接单')
  assert.equal(task.pickupFlowVersion, 2)
  await act(truck, 'arrivePickup', pickup, {}, 409)
  const accepted = await act(truck, 'acceptPickup', pickup)
  assert.ok(accepted.acceptedAt)
  assert.equal(accepted.pickupStage, '已接单')
  await pending(truck, pickup, '确认到达')
  const arrived = await act(truck, 'arrivePickup', pickup)
  assert.ok(arrived.arrivedAt)
  assert.equal(arrived.pickupStage, '已到达')
  const measurement = {actualDay:day, actual:4.8, actualType:waterType, sourceLabel:'演示磅单'}
  await pending(truck, pickup, '核验类别与水量')
  await act(receiver, 'verifyPickup', pickup, measurement, 403)
  await act(truck, 'verifyPickup', pickup, {...measurement, actualType:'漂洗废水'}, 409)
  const verified = await act(truck, 'verifyPickup', pickup, measurement)
  assert.equal(verified.pickupStage, '已核验')
  assert.equal(verified.verifiedType, waterType)
  assert.equal(verified.verifiedAmount, 4.8)
  assert.equal(verified.collected, undefined)
  assert.equal(verified.taskLabel, '上传现场影像')
  await act(truck, 'collect', pickup, measurement, 409)
  await act(truck, 'upload', pickup, {purpose:'现场影像', name:'site.png',
    dataURL:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='})
  await act(truck, 'collect', pickup, {...measurement, actualType:'漂洗废水'}, 409)
  await act(truck, 'collect', pickup, {...measurement, actual:4.7}, 409)
  await act(truck, 'collect', pickup)
  const transfer = await pending(receiver, pickup, '确认接收')
  assert.equal(transfer.status, '转移中')
  assert.equal(transfer.collectType, waterType)
  assert.equal(transfer.collected, 4.8)
  await act(dispatcher, 'receive', pickup, measurement, 403)
  await act(receiver, 'receive', pickup, {...measurement, actualType:'漂洗废水'}, 409)
  await act(receiver, 'receive', pickup, measurement)
  const received = await row(enterprise, pickup)
  assert.equal(received.status, '已接收')
  assert.equal(received.receiveType, waterType)
  assert.equal(received.received, 4.8)
  console.log('司机接单到场、核验类别与水量、上传影像、收运和接收实测通过', pickup, waterType, '4.8 吨')

  const receipt = 'TEST-HZ-01'
  await act(receiver, 'linkRecords', pickup, {receipt, note:'尝试跳过处置流程'}, 409)
  await act(receiver, 'waterReceipt', pickup, {disposed:4.8, receipt, note:'演示处理依据'})
  await act(receiver, 'linkRecords', pickup, {settlementNo:'JS-WATER-01', note:'核对外部结算单'}, 409)
  await act(receiver, 'reconcile', pickup, {note:'缺少处置凭证'}, 409)
  await upload(receiver, pickup, '处置凭证')
  await act(receiver, 'reconcile', pickup, {note:'已核对实收与处理量'})
  const statement = await pending(enterprise, pickup, '确认对账')
  assert.equal(statement.receipt, receipt)
  assert.ok(statement.evidence.closed)
  assert.equal(statement.disposed, 4.8)
  await act(enterprise, 'settle', pickup, {note:'已核对原联单与回执'})
  await act(receiver, 'linkRecords', pickup, {settlementNo:'JS-WATER-01', note:'核对外部结算单'})
  assert.equal((await row(receiver, pickup)).settlementNo, 'JS-WATER-01')
  for (const api of [enterprise, receiver, branch]) {
    const record = await row(api, pickup)
    assert.equal(record.billing, '已确认')
    assert.equal(record.mine, false)
    assert.equal(record.receipt, receipt)
  }
  await enterprise('account/logout', {})
  await enterprise('state', undefined, 401)
  await windows?.checkLogout()
  assert.equal((await truck('account')).user.account, driver.account)
  assert.equal((await dispatcher('account')).user.account, staff.account)
  assert.equal((await receiver('account')).user.company, destination)
  assert.equal((await branch('account')).user.account, 'demo02')
  console.log('中心处理回执、凭证、企业查收与对账、独立会话退出通过', receipt)
} finally {
  await windows?.close()
  if (server.exitCode == null) {
    const closed = once(server, 'exit')
    server.kill()
    await closed
  }
  await rm(dir, {recursive:true, force:true, maxRetries:4})
}
