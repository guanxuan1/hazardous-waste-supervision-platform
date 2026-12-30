// Additional checks on the throw-away Dongguan scenario run by verify-water-chain.mjs --materials.
import assert from 'node:assert/strict'
import { sampleData, sitePng, siteProof } from './registration-materials.mjs'

const ref = file => ({ fileId:file.id, materialVersion:file.materialVersion })
const pass = file => ({ ...ref(file), decision:'核验通过', note:'核对签发编号和现场纸质原件' })
const timeout = file => ({ ...ref(file),status:'检测超时', model:'测试回调 V1',page:1,region:'整页',note:'超过登记时间' })

export async function checkMaterialFlow({act, row, state, client, login, company, enterprise, branch, west, id}) {
  const old = (await act(enterprise, 'upload', id, {purpose:'其他佐证',name:'station.png',dataURL:sitePng})).files.at(-1)
  assert.equal(old.screening.status,'未发现明显痕迹')
  await act(enterprise,'reviewMaterial',id,pass(old),403)
  const tagged=async (name,contents) => (await act(enterprise,'upload',id,{
    purpose:'其他佐证',name:name+'.pdf',dataURL:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4\n'+contents+'\n%%EOF').toString('base64'),
  })).files.at(-1)
  const generated=await tagged('synthetic','/Type /Page /Producer (Stable Diffusion)')
  const illegible=await tagged('blurred','unreadable')
  assert.equal(generated.screening.status,'疑似生成')
  assert.equal(illegible.screening.status,'无法判定')
  await act(enterprise,'submit',id)
  await act(branch,'reviewMaterial',id,pass(generated))
  await act(branch,'reviewMaterial',id,{...ref(illegible),decision:'需补传',replacement:'可引用同用途合格原件',note:'缺少补充证明'})
  const reused=await act(enterprise,'referenceMaterial',id,{...ref(generated),targetId:illegible.id,note:'沿用纸质原件'})
  assert.equal(reused.files.find(f=>f.id===generated.id).verification,'待核验')
  await act(branch,'reviewMaterial',id,pass(generated))
  await act(west,'reviewMaterial',id,pass(old),403)
  const pending = (await act(branch,'screenMaterial',id,timeout(old))).files.find(f=>f.id===old.id)
  assert.equal(pending.verification,'待核验')
  await act(branch,'reviewMaterial',id,{...ref(old),decision:'需补传',note:'请重新拍清右侧印章'})
  await act(enterprise,'referenceMaterial',id,{...ref(generated),targetId:old.id,note:'不允许沿用原件'},409)
  await act(enterprise,'deleteFile',id,{fileId:old.id},409)
  await act(enterprise,'replaceMaterial',id,{...ref(old),name:'station.png',dataURL:sitePng},409)
  const corrected = 'data:image/png;base64,'+siteProof(true).toString('base64')
  await act(enterprise,'replaceMaterial',id,{...ref(old),name:'updated.png',dataURL:corrected,note:'补拍印章'})
  const file = (await row(branch,id)).files.at(-1)
  assert.equal(file.screening.status,'疑似修图')
  assert.match(file.screening.region,/16, 10/)
  const late=await act(branch,'screenMaterial',id,{...timeout(old),status:'未发现明显痕迹'})
  assert.equal(late.files.find(f=>f.id===old.id).screenHistory.at(-1).late,true)
  assert.equal(late.files.at(-1).verification,'待核验')
  await act(branch,'reviewMaterial',id,pass(file))
  await act(branch,'reject',id,{note:'请补充更正说明'})
  await act(enterprise,'referenceMaterial',id,{...ref(file),correction:true,note:'更正补拍'},409)
  await act(enterprise,'referenceMaterial',id,{...ref(file),materialVersion:1,note:'错误版本'},409)
  const referenced = await act(enterprise,'referenceMaterial',id,{...ref(file),note:'同一业务沿用已核实原件'})
  assert.equal(referenced.files.at(-1).verification,'待核验')
  await act(branch,'reviewMaterial',id,pass(file))
  console.log('本机图片检测、局部差异、超时补传、迟到反馈归档、分岗与同业务引用通过')

  const reviewer = client('复核员')
  await login(reviewer,'demo07')
  async function issue(user,action,issueId,fields,expected=200) {
    const {version}=await state(user)
    const response=await user('action',{key:'alerts',id:issueId,action,fields,version},expected)
    return response?.data.alerts.find(r=>r.source===id && r.type==='材料待补证')
  }
  const ticket=(await issue(branch,'save','',{company,source:id,type:'材料待补证',reason:'登记原件复核'})).id
  const inspect={note:'已核实申请材料'}
  const review={basis:'现场核对印章',conclusion:'补交授权材料'}
  assert.equal((await issue(branch,'beginInspection',ticket,{})).status,'核查中')
  await issue(branch,'inspect',ticket,inspect)
  await issue(branch,'close',ticket,review,403)
  await issue(reviewer,'return',ticket,review)
  await issue(enterprise,'explain',ticket,{...ref(file),fileId:'unrelated',note:'错误文件'},403)
  assert.equal((await issue(enterprise,'explain',ticket,{...ref(file),note:'引用清晰版本'})).status,'核查中')
  await issue(branch,'beginInspection',ticket,{},409)
  await issue(branch,'inspect',ticket,inspect,409)
  await act(branch,'reviewMaterial',id,pass(file))
  await issue(branch,'inspect',ticket,inspect)
  await issue(reviewer,'close',ticket,{...review,conclusion:'已核实通过'})
  assert.equal((await issue(enterprise,'appeal',ticket,{name:'new.pdf',dataURL:sampleData('supplement'),note:'补充说明文件'})).status,'核查中')
  const proof=(await row(branch,id)).files.at(-1)
  assert.equal(proof.purpose,'工单补证')
  await act(branch,'reviewMaterial',id,pass(proof))
  await issue(branch,'inspect',ticket,inspect)
  const closed=await issue(reviewer,'close',ticket,{...review,conclusion:'申诉核实无误'})
  assert.equal(closed.reviews.length,3)
  assert.equal(closed.statements.at(-1).kind,'申诉')
  const latest=await row(enterprise,id)
  await act(enterprise,'save',id,{...latest,note:'已补交核实材料'})
  console.log('工单说明、补证引用、原件独立核验、申诉直接续查、保留旧结论通过')
}

export async function checkAgreement({act,enterprise,receiver,row,branch,id}) {
  const sent=await act(enterprise,'submit',id)
  await act(receiver,'reject',id,{note:'请修订年度合同数量'})
  const original=await row(enterprise,id)
  assert.equal(original.status,'退回修改')
  assert.equal(original.files[0].id,sent.files[0].id)
  const updated={...original,items:original.items.map(item=>({...item,contractAmount:79}))}
  await act(enterprise,'save',id,{...updated,reference:'NEW-TEST-02'},400)
  await act(enterprise,'save',id,updated)
  const changed=await act(enterprise,'replaceMaterial',id,{...ref(original.files[0]),
    name:'revised.pdf',dataURL:sampleData('replacement contract'),note:'修改条款'})
  assert.ok(changed.files.at(-1).screening)
  const second=await act(enterprise,'submit',id)
  assert.equal(second.reference,original.reference)
  assert.equal(second.submissions.length,2)
  assert.equal(second.submissions[0].items[0].contractAmount,80)
  assert.equal(second.items[0].contractAmount,79)
  await act(receiver,'approve',id,{},409)
  await act(branch,'reviewMaterial',id,pass(changed.files.at(-1)))
  const signed=await act(receiver,'approve',id)
  assert.equal(signed.status,'合同有效')
  console.log('合同拒签、沿用合同号、旧条款保留、新件重检、重新签约通过')
}

export async function checkResponsibility({act,row,state,branch,client,login,receiver,enterprise,dispatcher,company,pickup}) {
  const reviewer=client('复核员')
  await login(reviewer,'demo07')
  async function issue(user,action,id,fields,expected=200) {
    const {version}=await state(user)
    const result=await user('action',{key:'alerts',version,action,id,fields},expected)
    return result?.data.alerts.find(a=>a.source===pickup && a.type==='材料待补证')
  }
  const id=(await issue(branch,'save','',{company,source:pickup,type:'材料待补证',reason:'待确认授权'})).id
  for (const [role,assigned,other] of [['处置员',receiver,dispatcher],['管理员',dispatcher,receiver]]) {
    await issue(branch,'inspect',id,{note:'核实处理情况'})
    await issue(reviewer,'return',id,{supplementRole:role,basis:'现场调度记录',conclusion:'提供'+role+'签字原件'})
    const proof={name:'supplement.pdf',dataURL:sampleData(role),note:'提交原件'}
    await issue(enterprise,'explain',id,proof,403)
    await issue(other,'explain',id,proof,403)
    assert.equal((await issue(assigned,'explain',id,proof)).status,'核查中')
    const latest=(await row(branch,pickup)).files.at(-1)
    await act(branch,'reviewMaterial',pickup,pass(latest))
  }
  await issue(branch,'inspect',id,{note:'两方原件齐备'})
  await issue(reviewer,'close',id,{basis:'签字原件',conclusion:'通过'})
  console.log('指定处置员和产业中心补证，跨角色拦截、原工单续办通过')
}

export async function checkPermit({act,row,state,branch,receiver,enterprise,destination,waterType,pickup}) {
  const permit = async (permitNumber, validFrom, expiry) => {
    await act(receiver,'publishPermit','',{company:destination,waterType,permitNumber,validFrom,expiry,
      name:permitNumber+'.pdf',dataURL:sampleData(permitNumber)})
    return (await state(branch)).data.dossiers.find(r=>r.kind==='waterPermit' && r.permitNumber===permitNumber)
  }
  const first=await permit('A-001','2026-01-01','2026-12-31')
  const second=await permit('A-002','2026-12-15','2027-12-31')
  assert.equal(second.serial,2)
  assert.ok(!(await row(enterprise,second.id)))
  const fields={destination,scope:waterType,note:'核对接收许可',expiry:first.expiry,permitId:first.id}
  await act(branch,'verifyPermit',pickup,fields,409)
  await act(enterprise,'publishPermit','',{company:destination,permitNumber:'XX',waterType},403)
  console.log('作业日换证匹配、旧证拦截和企业隔离通过')
  return {permitId:second.id,expiry:second.expiry}
}
