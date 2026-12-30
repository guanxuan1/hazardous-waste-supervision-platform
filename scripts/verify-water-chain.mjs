import { registrationProofs, sitePng, sampleData } from './fixtures/registration-materials.mjs'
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
const materials = !useBrowser && process.argv.includes('--materials') ? await import('./fixtures/water-material-cases.mjs') : null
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
    if (windows && role !== '司机' && role !== '其他辖区') return windows.client(role)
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

  const enterprise = client('企业'), branch = client('环境局'), receiver = client('接收中心')
  const dispatcher = client('产业中心'), truck = client('司机'), west = client('其他辖区')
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
  const dispatchLogin = await login(dispatcher,'demo03')
  assert.equal(dispatchLogin.user.type,'platform')
  assert.equal(dispatchLogin.user.role,'调度员')
  console.log('处置企业修改初始密码、产业中心调度岗独立登录通过')

  const company = '演示清源电子制造有限公司', creditCode = '91441900123456789X'
  const contact = '演示经办', address = '演示镇街 1 号', phone = '13000000001', password = randomUUID()
  const sms = await enterprise('account/sms', {phone, purpose:'register'})
  assert.equal(sms.simulated, true)
  assert.deepEqual(await enterprise('account/zones'), ['东莞市'])
  const registration = await enterprise('account/register', {...registrationProofs(), company, creditCode, zone:'东莞市', contact, address,
    phone, password, confirm:password, terms:true, ticket:sms.ticket, code:sms.code})
  const {id, revision} = registration
  assert.equal(registration.zone, '东莞市')
  assert.equal(registration.kind, '新企业注册')
  assert.equal(registration.status, '审核中')
  await enterprise('account/login', {account:creditCode, password}, 401)
  await enterprise('state', undefined, 401)
  assert.ok((await branch('account/registrations')).some(item => item.id === id))
  assert.ok(!(await west('account/registrations')).some(item => item.id === id))
  const decision = {id, revision, decision:'通过审核', note:'已核对演示企业资料与授权', checked:true}
  await west('account/review', decision, 403)
  await branch('account/review', decision)
  await branch('account/review', decision, 409)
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
    dataURL:sampleData(purpose)})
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
  assert.ok((await row(enterprise,filing)).files.some(f=>f.purpose==='营业执照' && f.verification==='核验通过'))
  await upload(enterprise, filing, '环评批复')
  if (materials) await materials.checkMaterialFlow({act,row,state,client,login,company,enterprise,branch,west,id:filing})
  await approve(branch, filing, '通过审核')
  assert.equal((await row(enterprise, filing)).companyId, user.companyId)
  assert.ok(!(await row(west, filing)))

  const agreement = await save({kind:'agreement', destination, contractType:'年度合同', reference:'TEST-HT-01',
    signedDay:'2026-01-01', start:'2026-01-01', expiry:'2026-12-31', items:[{waterType, contractAmount:80}]})
  await upload(enterprise, agreement, '转移合同')
  if (materials) await materials.checkAgreement({act,enterprise,receiver,row,branch,id:agreement})
  else await approve(receiver, agreement, '合同有效')
  const annual = await save({kind:'annual', parent:agreement, year:'2026', waterType, amount:70})
  await approve(branch, annual, '通过审核')
  console.log('企业报备、中心确认合同、分局审核年度计划通过', filing, agreement, annual)

  const pickup = await save({kind:'pickup', parent:annual, waterType, day, slot:'08:00–12:00', amount:5})
  await act(enterprise, 'submit', pickup, {}, 409)
  await act(enterprise, 'requestCheck', pickup)
  await pending(branch, pickup, '核查定性')
  assert.ok(!(await row(receiver, pickup)))
  await act(branch, 'classify', pickup, {objectClass:'零散工业废水', route:'零散工业废水', note:'已核对样本报告'})
  await pending(branch, pickup, '核验资质')
  const permit = await materials?.checkPermit({act,row,state,branch,receiver,enterprise,destination,waterType,pickup})
  await act(branch, 'verifyPermit', pickup, {destination, scope:waterType, expiry:'2027-12-31', note:'模拟许可',...permit})
  if (permit) assert.equal((await row(branch,pickup)).permitCheck.serial,2)
  await pending(enterprise, pickup, '提交拉水申请')
  await act(enterprise, 'submit', pickup)
  const order = await pending(receiver, pickup, '受理收运')
  if (materials) await materials.checkResponsibility({act,row,state,branch,client,login,receiver,enterprise,dispatcher,company,pickup})
  assert.equal(order.agreementId, agreement)
  assert.equal(order.parent, annual)
  assert.equal(order.profileId, filing)
  const stale = (await state(dispatcher)).version
  await act(receiver, 'approve', pickup)
  await pending(dispatcher, pickup, '确认派车')
  const assignment = {plate:'粤S·T0001'}
  await act(dispatcher, 'dispatchPickup', pickup, assignment, 409, stale)
  await act(receiver,'dispatchPickup',pickup,assignment,403)
  await act(dispatcher,'dispatchPickup',pickup,assignment)
  const task = await pending(truck, pickup, '确认接单')
  assert.equal(task.manifestNo, pickup)
  assert.equal(task.plate, assignment.plate)
  console.log('核查定性、资质核验、正式申请、处置企业受理、产业中心派车与司机收单通过', task.manifestNo)

  assert.equal(task.pickupStage, '待接单')
  assert.equal(task.pickupFlowVersion, 3)
  await act(truck, 'arrivePickup', pickup, {}, 409)
  const accepted = await act(truck, 'acceptPickup', pickup)
  assert.ok(accepted.acceptedAt)
  assert.equal(accepted.pickupStage, '已接单')
  await pending(truck, pickup, '确认到达')
  const arrived = await act(truck, 'arrivePickup', pickup)
  assert.ok(arrived.arrivedAt)
  assert.equal(arrived.pickupStage, '已到达')
  await pending(truck,pickup,'核验站点与类别')
  await act(truck,'checkSite',pickup,{actualType:waterType,scaleId:'S-01'})
  await act(truck,'preWeigh',pickup,{plate:task.plate,scaleId:'S-01',calibration:'2027-01-01',weight:8,sourceLabel:'前称001'})
  await act(truck,'startPumping',pickup)
  const measurement = {actualDay:day, actual:4.8,plate:task.plate,scaleId:'S-01',afterWeight:12.8,driverOpinion:'认可实测量', actualType:waterType, sourceLabel:'演示磅单',note:'减少一次清洗'}
  await pending(truck, pickup, '登记实测量')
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
    dataURL:sitePng})
  await pending(enterprise,pickup,'认可实测量')
  let objection
  if (windows) await act(enterprise,'confirmHandover',pickup)
  else {
    const disputed = await act(enterprise,'disputeHandover',pickup,{note:'请核实本站实测量'})
    objection = disputed.handoverAlert
    assert.ok(objection)
    const referral = await act(dispatcher,'reviewTransport',pickup,{
      incidentId:objection, decision:'转环境局核查', note:'请核实现场计量依据',
    })
    assert.equal(referral.handoverReview,'待中心办结')
    await act(dispatcher,'reviewTransport',pickup,{incidentId:objection,decision:'核实办结',note:'尚未复核'},409)
  }
  await act(truck, 'collect', pickup, {...measurement, actualType:'漂洗废水'}, 409)
  await act(truck, 'collect', pickup, {...measurement, actual:4.7}, 409)
  await act(truck, 'collect', pickup)
  await act(truck,'departPickup',pickup)
  await act(truck,'factoryArrival',pickup)
  const transfer = await pending(receiver, pickup, '确认整车接收')
  assert.equal(transfer.status, '转移中')
  assert.equal(transfer.collectType, waterType)
  assert.equal(transfer.collected, 4.8)
  await act(dispatcher, 'receive', pickup, measurement, 403)
  await act(receiver, 'receive', pickup, {...measurement, actualType:'漂洗废水'}, 409)
  await act(receiver, 'receive', pickup, {actualDay:day,actual:4.5,sourceLabel:'整车称重凭证'})
  const received = await row(enterprise, pickup)
  assert.equal(received.status, '已接收')
  assert.equal(received.receiveType, waterType)
  assert.equal(received.received, 4.5)
  assert.equal(received.siteDifference,-0.2)
  console.log('司机接单到场、核验类别与水量、上传影像、企业核量、本站收运 4.8 吨、整车接收 4.5 吨验证通过', pickup)

  await act(receiver, 'linkRecords', pickup, {receipt:'TEST-HZ-01', note:'尝试跳过处置流程'}, 409)
  await act(receiver,'startProcessing',pickup)
  const draft=await act(receiver,'waterReceipt',pickup,{disposed:4.3,disposeDay:day,discharge:'未排放',destinationAfter:'厂内回用'})
  assert.equal(draft.receipt,undefined)
  await act(receiver, 'linkRecords', pickup, {settlementNo:'JS-WATER-01', note:'核对外部结算单'}, 409)
  await act(receiver, 'reconcile', pickup, {note:'缺少处置凭证'}, 409)
  const {receipt}=await upload(receiver, pickup, '处置凭证')
  assert.ok(receipt)
  if (objection) {
    const investigate = client('交接核查'), verify = client('交接复核')
    await login(investigate,'demo06')
    await login(verify,'demo07')
    async function handle(api,action,fields) {
      const {version} = await state(api)
      const response = await api('action',{version,key:'alerts',id:objection,action,fields})
      return response.data.alerts.find(a => a.id === objection)
    }
    await act(receiver,'reconcile',pickup,{},409)
    assert.equal((await handle(investigate,'inspect',{note:'已复查现场磅单'})).status,'复核中')
    assert.equal((await handle(verify,'close',{basis:'核对原始数据',conclusion:'实收量属实'})).status,'已办结')
    await act(receiver,'reconcile',pickup,{},409)
    const done = await act(dispatcher,'reviewTransport',pickup,{
      incidentId:objection, decision:'核实办结', note:'已告知双方并核实现场数量',
    })
    assert.equal(done.handoverReview,'已办结')
    console.log('交接异议转环境局、核查复核及产业中心最终办结后才可对账通过')
  }
  await act(receiver, 'reconcile', pickup)
  const statement = await pending(enterprise, pickup, '确认对账')
  assert.equal(statement.receipt, receipt)
  assert.ok(statement.evidence.closed)
  assert.equal(statement.disposed, 4.3)
  assert.equal(statement.billingAmount,4.8)
  await act(enterprise, 'settle', pickup)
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
  assert.equal((await dispatcher('account')).user.account, 'demo03')
  assert.equal((await receiver('account')).user.company, destination)
  assert.equal((await branch('account')).user.account, 'demo02')
  console.log('中心处理回执、凭证、企业查收与对账、独立会话退出通过', receipt)

  if (!windows) {
    // The regulator can review the request, while investigation and closure stay on separate positions.
    const investigator = client('核查员'), reviewer = client('复核员')
    await login(investigator, 'demo06')
    await login(reviewer, 'demo07')
    await investigator('account/registrations', undefined, 403)
    await reviewer('account/registrations', undefined, 403)
    async function alert(api, action, id, fields, expected = 200) {
      const {version} = await state(api)
      const result = await api('action', {version, key:'alerts', action, id, fields}, expected)
      return result?.data.alerts.find(r => r.source === pickup && r.type === '计量待核实')
    }
    const evidence = {company, source:pickup, type:'计量待核实', level:'中风险', reason:'复查本站实测量'}
    await alert(reviewer, 'save', '', evidence, 403)
    const issue = await alert(investigator, 'save', '', evidence)
    assert.equal(issue.zone, '东莞市')
    assert.ok(!(await state(west)).data.alerts.some(r => r.id === issue.id))
    await alert(investigator, 'inspect', issue.id, {note:'已核对现场记录与企业意见'})
    const result = {basis:'本站磅单与企业意见一致', conclusion:'偏差已说明'}
    await alert(investigator, 'close', issue.id, result, 403)
    assert.equal((await alert(reviewer, 'close', issue.id, result)).status, '已办结')
    // A new case suspends an already confirmed bill. Resolution alone must not confirm on the enterprise's behalf.
    assert.equal((await row(receiver, pickup)).billing, '待更正')
    await act(receiver, 'reconcile', pickup)
    await login(enterprise, creditCode, password)
    assert.equal((await act(enterprise, 'settle', pickup)).billing, '已确认')
    console.log('东莞市单据的预警登记、分岗核查、复核办结和再次确认对账通过')

    const request = await save({kind:'closure', note:'测试企业结束经营'})
    await act(enterprise, 'submit', request)
    await act(branch, 'approve', request, {note:'存在有效合同，不能注销'}, 409)
    await act(enterprise, 'cancel', agreement, {note:'结束服务'})
    await act(receiver, 'closeContract', agreement, {note:'已办结'})
    await act(branch, 'approve', request, {note:'已核定无待办事项'})
    assert.equal((await row(branch, request)).status, '已注销')
    assert.equal((await row(branch, pickup)).receipt, receipt)
    assert.equal((await state(branch)).data.companies.find(r => r.id === user.companyId).status, '注销')
    await enterprise('state', undefined, 401)
    await enterprise('account/login', {account:creditCode,password}, 401)
    console.log('有效合同拦截、结清后属地注销、账号停办与历史联单留存通过', request)

    // Claims in the city demo must keep the source ID and historical zone, including on revalidation.
    const source = seed.companies.find(r => r.type === '产废企业' && r.zone === '北部园区' && !r.creditCode)
    const claimant = client('存量企业')
    const claimCode = '91441900123456781X'
    const proof = await claimant('account/sms', {phone, purpose:'register'})
    const claim = await claimant('account/register', {...registrationProofs(), company:source.name, creditCode:claimCode, zone:'东莞市',
      contact, address, phone, password, confirm:password, terms:true, ticket:proof.ticket, code:proof.code})
    assert.deepEqual([claim.kind, claim.zone], ['存量认领', '东莞市'])
    assert.ok((await branch('account/registrations')).some(r => r.id === claim.id))
    assert.ok(!(await west('account/registrations')).some(r => r.id === claim.id))
    await branch('account/review', {...decision, id:claim.id, revision:claim.revision})
    const employee = (await login(claimant, claimCode, password)).user
    assert.deepEqual([employee.type,employee.companyId], ['employee', source.id])
    assert.equal((await state(branch)).data.companies.find(r=>r.id===source.id).zone, source.zone)

    // A personal password disables the shortcut, without changing this original position's jurisdiction.
    const personal = randomUUID()
    await branch('account/update', {currentPassword:users.get('demo02'), password:personal})
    await branch('account/logout', {})
    assert.equal(await branch('account/demo-pin', {account:'环境局端'}), null)
    await branch('account/login', {account:'demo02', password:users.get('demo02')}, 401)
    assert.equal((await login(branch, 'demo02', personal)).user.zone, '东莞市')
    assert.equal((await state(branch)).data.companies.length, seed.companies.length + 1)

    // Other jurisdictions and reassigned accounts must never inherit the demo grant.
    const admin = client('临时库管理')
    await login(admin, 'demo00')
    async function archive(key, id, fields) {
      const {version} = await state(admin)
      return admin('action', {key, id, version, action:'save', fields})
    }
    const external = '辖区外测试样本'
    await archive('companies', '', {name:external, type:'产废企业', phone, zone:'其他辖区', status:'正常'})
    assert.ok(!(await state(branch)).data.companies.some(r => r.name === external))
    const post = seed.users.find(u => u.account === 'demo02')
    await archive('users', post.id, {name:'调岗测试审批员'})
    await branch('state', undefined, 401)
    const profile = await claimant('account')
    assert.ok(!profile.workspaceHosts.includes('desk3.localhost') && !profile.demoLogins.demo02)
    console.log('存量企业认领保留原档案，界外样本隔离，审批岗变更后旧会话及快捷入口失效')
  }
} finally {
  await windows?.close()
  if (server.exitCode == null) {
    const closed = once(server, 'exit')
    server.kill()
    await closed
  }
  await rm(dir, {recursive:true, force:true, maxRetries:4})
}
