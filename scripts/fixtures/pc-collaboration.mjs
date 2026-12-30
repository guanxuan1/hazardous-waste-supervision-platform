import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID, createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

// Full local collaboration test with isolated synthetic staff and a fresh Dongguan database.
const { chromium, request } = createRequire(import.meta.url)('playwright')

// Initialize the original west-facing accounts before enabling one-click login.
// An unmodified new demo database uses the separate eastern water sample instead.
async function seedWest(db,dir,instance) {
  const java=spawn('java',['-jar','backend/waste-bootstrap/target/waste-bootstrap.jar',
    '--server.port=0','--waste.db='+db,'--waste.initial-dir='+dir],
    {windowsHide:true,env:{...process.env,WASTE_SCENARIO:'dongguan'}})
  let log=''
  java.stdout.on('data',b=>{log+=b})
  java.stderr.on('data',b=>{log+=b})
  try {
    for(let i=0;i<300 && !log.includes('Started WasteApplication') && java.exitCode==null;i++) await wait(100)
    assert.ok(log.includes('Started WasteApplication'),'Unable to initialize west fixtures')
    // No simulation commands in an ordinary server, including a client-supplied demo flag.
    const baseURL='http://127.0.0.1:'+log.match(/Tomcat started on port (\d+)/)[1]
    const web=await request.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL}})
    try {
      const password=(await readFile(join(dir,'platform-'+instance+'.txt'),'utf8')).split(/\r?\n/)
        .find(s=>s.startsWith('demo01\t')).split('\t')[1]
      const session=await web.post('/api/v1/account/login',{data:{account:'demo01',password}})
      assert.equal(session.status(),200)
      const state=(await (await web.get('/api/v1/state')).json()).data
      assert.equal(state.demoPc,false)
      for(const action of ['demoDeclare','demoCollect','demoHandover','demoReview','demoReceive','demoDispose','demoConfirm']){
        const data={action,version:state.version,key:'batches',id:'',fields:{demoPc:true,demoBatch:true}}
        const res=await web.post('/api/v1/action',{data})
        assert.equal(res.status(),403,action)
      }
    } finally {await web.dispose()}
  } finally {
    if(java.exitCode==null){const done=once(java,'exit');java.kill();await done}
  }
}

export async function withCollaboration(run,{west=false}={}) {
  const dir = await mkdtemp(join(tmpdir(), 'waste-center-'))
  const db = join(dir,'test.sqlite3')
  const instance = createHash('sha256').update(process.cwd() + '\n' + db).digest('hex').slice(0,12)
  const staff = [
    { account:'dg-west-dispatch', role:'调度员', name:'测试调度', password:randomUUID(), phone:'13000000001' },
    { account:'dg-west-driver', role:'驾驶员', name:'王超', password:randomUUID(), phone:'13000000002' },
  ]
  let browser,server
  try {
    await mkdir(join(dir,'staff'))
    await writeFile(join(dir,'staff','西部测试账号.txt'), staff.map(s => [s.role,s.account,s.password].join('\t')).join('\n'), {mode:0o600})
    await writeFile(join(dir,'workspace-' + instance + '.path'), 'staff/西部测试账号.txt')
    if(west) await seedWest(db,dir,instance)
    server = spawn('java', ['-jar','backend/waste-bootstrap/target/waste-bootstrap.jar',
      '--server.port=0','--waste.db='+db,'--waste.initial-dir='+dir,'--waste.demo-logins=true',
      '--waste.portal='+resolve('frontend/dist'),'--waste.ims='+resolve('ims/dist'),
      '--waste.driver='+resolve('frontend/dist/driver/index.html')],
      {windowsHide:true,env:{...process.env,WASTE_SCENARIO:'dongguan'}})
    let log=''
    server.stdout.on('data',b=>{log+=b})
    server.stderr.on('data',b=>{log+=b})
    for (let i=0; i<220 && !log.includes('Started WasteApplication') && server.exitCode==null; i++) await wait(100)
    const port=log.match(/Tomcat started on port (\d+)/)?.[1]
    assert.ok(port,'Temporary preview failed to start. Build the driver preview first.')
    const origin='http://127.0.0.1:'+port
    const seed=JSON.parse(await readFile('backend/waste-regulation/src/main/resources/demo/dongguan.json','utf8'))
    const org=seed.companies.find(c=>c.type==='处置单位'&&c.zone==='西部园区')
    browser=await chromium.launch({channel:process.env.WASTE_BROWSER||'chrome'})
    const context=await browser.newContext({reducedMotion:'reduce',viewport:{width:1440,height:940}})
    context.setDefaultTimeout(12000)
    const api=async (path, data, status=200, host=origin)=>{
      // Chromium resolves *.localhost even on hosts where Node's system resolver does not.
      if (host !== origin) {
        const page = context.pages().find(p=>p.url().startsWith(host+'/'))
        assert.ok(page, 'Missing local workspace')
        const result = await page.evaluate(async ({path,data})=>{
          const response = await fetch('/api/v1/'+path,{
            method:data?'POST':'GET',headers:{'Content-Type':'application/json'},
            body:data?JSON.stringify(data):undefined,
          })
          return {status:response.status,body:await response.json()}
        },{path,data})
        assert.equal(result.status,status,path+' '+result.body.message)
        return result.body.data
      }
      const res=await context.request.fetch(host+'/api/v1/'+path, {
        method:data?'POST':'GET',headers:{Origin:host},data,
      })
      const json=await res.json()
      assert.equal(res.status(),status,path+' '+json.message)
      return json.data
    }
    await api('account/login',{account:org.name,password:org.phone})
    await api('account/update',{currentPassword:org.phone,password:randomUUID()})
    const initial=randomUUID()
    for (const user of staff) await api('account/employees',{...user,password:initial})
    for (const user of staff) {
      await api('account/login',{account:user.account,password:initial})
      await api('account/update',{currentPassword:initial,password:user.password})
    }
    const admin=(await readFile(join(dir,'platform-'+instance+'.txt'),'utf8')).split(/\r?\n/)
      .find(row=>row.startsWith('demo00\t')).split('\t')[1]
    await api('account/login',{account:'demo00',password:admin})
    await run({api,context,origin,instance,staff,org,dir})
  } finally {
    await browser?.close()
    if(server && server.exitCode==null){const done=once(server,'exit');server.kill();await done}
    await rm(dir,{recursive:true,force:true})
  }
}
