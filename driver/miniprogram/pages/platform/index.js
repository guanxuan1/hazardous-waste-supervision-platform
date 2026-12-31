const {api} = require('../../lib/platform')

function photo(label) {
  return new Promise((resolve,reject) => {
    const failed = e => reject(new Error(/cancel/.test(e.errMsg || '') ? '已取消选择' : '读取影像失败'))
    wx.chooseMedia({count:1, mediaType:['image'], sourceType:['camera','album'], sizeType:['compressed'],
      fail:failed, success({tempFiles}) {
        const file = tempFiles[0]
        if (!file || file.size > 1048576) return reject(new Error('请选择不超过 1 MiB 的 PNG 或 JPEG 图片'))
        wx.getFileSystemManager().readFile({filePath:file.tempFilePath, encoding:'base64',fail:failed,
          success({data}) {
            const ext = data.startsWith('iVBOR') ? 'png' : data.startsWith('/9j/') ? 'jpeg' : ''
            if (!ext) return reject(new Error('只支持 PNG 或 JPEG 图片'))
            resolve({name:label+'.'+ext,dataURL:'data:image/'+ext+';base64,'+data})
          }})
      }})
  })
}

const {tasks, form, command, manifestIds, supportsScan, proofCommand} = require('../../lib/d1')
const {qualification, identity, documents, demoRecognition, validateDocuments, matchOrder, difference, locationText} = require('../../lib/driver-fields')
const {tabs, desk} = require('../../lib/desk')
const practice = require('../../lib/practice')
const jumpTop = () => wx.pageScrollTo({scrollTop:0, duration:0})
const empty = {edit:null, inputs:[], fields:{}, error:'', stale:false, scanned:'', scanFailed:false,
  position:'', mismatch:false, supplement:false, deviation:null}
const resetView = {filter:'', query:'', expanded:''}
const state = () => api('state?d1=true')
const send = body => api('action?d1=true', body)
const stamp = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0,19).replace('T', ' ')
}

Page({
  data: {
    ...empty, busy:false, ready:false, user:null, quick:false, occupied:'',
    offline:false, browser:!!wx.openTrace, today:'', tabs, view:null, ...resetView,
    manual:false, demoCode:'', credential:null,
    demo:null, practiceOnly:!!wx.practiceOnly, choosing:false, choices:[], resetPrompt:false,
  },
  onShow() {
    clearInterval(this.timer)
    if (this.data.user) this.syncTasks()
    else if (wx.practiceOnly) this.beginPractice('01')
    else this.refresh()
    this.timer = setInterval(() => this.syncTasks(), 5000)
  },
  onHide() { clearInterval(this.timer) },
  onUnload() { this.onHide(); this.images = this.challenge = this.password = null },
  async syncTasks() {
    // Never overwrite a form, or let a late response restore an old session.
    const current = this.snapshot
    const ready = () => current && this.snapshot === current && !this.data.busy
    if (this.polling || !ready() || current.practice || this.data.choosing) return
    this.polling = true
    try {
      const next = await state()
      if (!ready() || this.data.choosing) return
      if (next.current.role !== '驾驶员' || next.current.account !== current.current.account) {
        this.clear()
        return this.refresh()
      }
      if (this.data.edit) return
      if (next.version !== current.version) this.show(next)
      else if (this.data.offline) this.setData({offline:false})
    } catch (e) {
      if (!ready()) return
      if (e.status === 401) this.clear()
      else if (!this.data.offline) this.setData({offline:true})
    } finally { this.polling = false }
  },
  clear() {
    this.snapshot = this.point = this.challenge = this.password = null
    this.images = {}
    this.rows = []
    this.setData({...empty, ...resetView, user:null, occupied:'', view:null, offline:false,
      credential:null,  demoCode:'', manual:false,
      demo:null, choosing:false, choices:[], resetPrompt:false})
  },
  async attempt(fn) {
    if (this.data.busy) return
    this.setData({busy:true, error:''})
    try { await fn() }
    catch (e) {
      if (e.status === 401) this.clear()
      this.setData({error:e.message, stale:!!this.data.edit && e.status === 409})
      jumpTop()
    } finally { this.setData({busy:false, ready:true}) }
  },
  show(snapshot) {
    if (snapshot.current.role !== '驾驶员') {
      this.clear()
      throw new Error('仅驾驶员账号可以查看派单')
    }
    this.snapshot = snapshot
    this.point = null
    this.images = {}
    this.challenge = null
    const demo = snapshot.practice ? {id:snapshot.practice, memoryOnly:!!snapshot.memoryOnly} : null
    const credential = qualification(snapshot)
    this.rows = demo ? practice.describe(snapshot) : tasks(snapshot)
    const user = {name:snapshot.current.name, company:snapshot.current.company}
    const path = this.data.view ? this.data.view.tab.path : wx.driverPath ? wx.driverPath() : ''
    this.updateView(path, {...empty, user, demo, resetPrompt:false, today:snapshot.today, occupied:'', offline:false,
      credential, demoCode:''})
  },
  async load(profile) {
    if (!this.snapshot || !profile.user || profile.user.account !== this.snapshot.current.account ||
        profile.user.role !== '驾驶员') this.clear()
    this.setData({quick:!!wx.driverHost && (profile.workspaceHosts || []).includes('driver.localhost')})
    if (!profile.user) return
    if (profile.user.role !== '驾驶员') {
      this.setData({occupied:profile.user.role})
      return
    }
    this.show(await state())
  },
  refresh() {
    if (this.snapshot && this.snapshot.practice) return this.show(this.snapshot)
    return this.attempt(async () => this.load(await api('account')))
  },
  chooseDriver() {
    if (this.data.busy || this.data.edit) return
    const choices = practice.drivers.map(profile => {
      const snapshot = this.snapshot && this.snapshot.practice === profile.id ? this.snapshot : practice.open(profile.id, wx, stamp())
      return {...profile, ...practice.progress(snapshot.data.dossiers[0])}
    })
    this.setData({choices, choosing:true, resetPrompt:false, error:''})
    jumpTop()
  },
  closeChooser() { this.setData({choosing:false}) },
  selectDriver(e) { this.beginPractice(e.currentTarget.dataset.id) },
  beginPractice(id, reset = false) {
    if (this.data.busy || this.data.edit) return
    const next = !reset && this.snapshot && this.snapshot.practice === id ? this.snapshot : practice.open(id, wx, stamp(), reset)
    this.clear()
    if (wx.setDriverPath) wx.setDriverPath('', true)
    this.show(next)
    this.setData({ready:true})
    jumpTop()
  },
  askReset() { this.setData({resetPrompt:!this.data.resetPrompt}) },
  resetPractice() {
    if (this.data.busy || !this.data.resetPrompt) return
    if (this.data.demo) return this.beginPractice(this.data.demo.id, true)
  },
  leavePractice() {
    if (this.data.busy || !this.data.demo || wx.practiceOnly) return
    this.clear()
    if (wx.setDriverPath) wx.setDriverPath('', true)
    jumpTop()
    return this.refresh()
  },
  applyPractice(row, key, values = {}) {
    const now = stamp()
    const next = practice.submit(this.snapshot, row, key, values, now)
    practice.save(next, wx)
    this.show(next)
    // Receiving the truck moves the task out of the active filter before the receipt is ready.
    if (key === 'partnerReceive' && this.data.filter === 'active') {
      this.updateView(this.data.view.tab.path, {filter:''})
    }
    jumpTop()
  },
  switchLogin() {
    this.challenge = this.password = null
    this.setData({manual:!this.data.manual, fields:{}, demoCode:'', error:''})
  },
  sendCode() {
    return this.attempt(async () => {
      const driver = identity(this.data.fields)
      const sms = await api('account/sms',{purpose:'driver',name:driver.name,company:driver.company,phone:driver.mobile})
      this.challenge = sms.ticket
      this.setData({demoCode:sms.code, fields:{...this.data.fields, code:''}})
    })
  },
  // The simulated SMS step never issues a platform session or chooses an account.
  login() {
    const {fields, manual, quick} = this.data
    const account = (fields.account || '').trim(), password = this.password
    this.password = ''
    return this.attempt(async () => {
      const driver = manual ? null : identity(fields)
      if (driver && (!this.challenge || !fields.code)) throw new Error('请获取并填写验证码')
      const workspace = driver && quick
      if (!workspace && (!account || !password)) throw new Error('请填写司机账号和密码')
      const sms = driver ? {name:driver.name,company:driver.company,phone:driver.mobile,
        code:fields.code,ticket:this.challenge} : {}
      if (driver) {
        this.challenge = null
        this.setData({demoCode:'',fields:{...fields,code:''}})
      }
      const profile = workspace ? await api('account/workspace-login', sms) :
        await api(driver ? 'account/driver-login' : 'account/login', {account,password,...sms})
      await this.load(profile)
    })
  },
  editQualification() {
    if (!this.data.credential.personId || this.data.credential.review?.status === '审核中') return
    const row = {}
    this.images = {}
    this.setData({...empty, edit:{key:'qualification', label:'驾驶员资质核验', row},
      ...this.buildFields(row, 'qualification', {licenseName:this.data.user.name})})
    jumpTop()
  },
  recognize(e) {
    return this.attempt(async () => {
      const values = demoRecognition(e.currentTarget.dataset.doc, this.data.fields, this.images, this.snapshot)
      this.setData(this.buildFields({}, 'qualification', values))
      wx.showToast({title:'已填入模拟数据，请核对', icon:'none'})
    })
  },
  quickLogin() {
    if (!this.data.quick) return
    return this.attempt(async () => {
      if (this.data.occupied) {
        await api('account/logout', {})
        this.clear()
      }
      try { await this.load(await api('account/workspace-login', {})) }
      catch (e) {
        if (e.status === 409) await this.load(await api('account'))
        throw e
      }
    })
  },
  logout() {
    return this.attempt(async () => {
      await api('account/logout', {})
      this.clear()
      if (wx.setDriverPath) wx.setDriverPath('', true)
      jumpTop()
    })
  },
  updateView(path, change) {
    const {filter, query} = {...this.data, ...change}
    const alerts = this.snapshot.data.alerts || []
    const view = desk(this.rows, alerts, path, filter, query)
    this.setData({...change, view})
  },
  selectTab(e) {
    this.navigate(e.currentTarget.dataset.path)
  },
  navigate(path, fromHistory = false, selection = {}) {
    const {view, busy, edit} = this.data
    if (!view || this.data.choosing) return
    if (busy || edit) {
      if (fromHistory) wx.setDriverPath(view.tab.path, true)
      return
    }
    if (path !== view.tab.path) {
      this.updateView(path, {...resetView, resetPrompt:false, ...selection})
      if (!fromHistory && wx.setDriverPath) wx.setDriverPath(this.data.view.tab.path)
    }
    jumpTop()
    this.syncTasks()
  },
  filterRows(e) {
    this.updateView(this.data.view.tab.path, {filter:e.currentTarget.dataset.filter, expanded:''})
  },
  search(e) {
    this.updateView(this.data.view.tab.path, {query:e.detail.value, expanded:''})
  },
  clearSearch() {
    this.updateView(this.data.view.tab.path, {query:'', expanded:''})
  },
  expand(e) {
    const id = e.currentTarget.dataset.id
    this.setData({expanded:this.data.expanded === id ? '' : id})
  },
  showManifest(e) {
    const id = e.currentTarget.dataset.id
    this.navigate('water/manifest', false, {query:id, expanded:id})
  },
  trace(e) {
    const id = e.currentTarget.dataset.id
    if (!this.data.demo && wx.openTrace && !this.rows.some(r => r.id === id && r.local)) wx.openTrace(id)
  },
  markRead(e) {
    const id = e.currentTarget.dataset.id
    const row = this.rows.find(r => r.id === id)
    if (!row || !row.events || !row.events.length) return
    return this.attempt(async () => {
      if (row.local) return this.applyPractice(row, 'readNotice')
      const result = await api('action?d1=true', {
        action:'readNotice', account:this.snapshot.current.account, version:this.snapshot.version,
        key:'dossiers', id, fields:{count:row.events.length},
      })
      this.show(result)
    })
  },
  input(e) {
    const key = e.currentTarget.dataset.key
    if (key === 'password') this.password = e.detail.value
    else {
      const fields = {...this.data.fields, [key]:e.detail.value}
      const edit = this.data.edit
      if (key === 'actual' && edit) this.setData(this.buildFields(edit.row, edit.key, fields))
      else this.setData({fields})
    }
  },
  edit(e) {
    const {id, key} = e.currentTarget.dataset
    if (this.data.busy || this.data.edit) return
    // Another desk can finish a review while this button remains visible.
    // Load the current version before showing the form. Never replay a stale submission.
    return this.attempt(async () => {
      const original = this.rows.find(r => r.id === id)
      if (!original) throw new Error('任务已变化，请核对最新派单。')
      const next = original.local ? this.snapshot : await state()
      const previous = this.snapshot.current.account
      this.show(next)
      const row = this.rows.find(r => r.id === id)
      const action = row && row.actions.find(a => a.key === key)
      if (next.current.account !== previous || !action || !!row.local !== !!original.local)
        throw new Error('任务已变化，请核对最新派单。')
      const manifests = key === 'factoryArrival' ? manifestIds(this.snapshot, row).map(id => this.rows.find(r => r.id === id)) : []
      const locate = key === 'factoryArrival' || key === 'arrivePickup'
      const scan = supportsScan(row, key)
      this.setData({edit:{row, ...action, manifests, locate, scan}, ...this.buildFields(row, key, {})})
      jumpTop()
      if (locate) await this.locate()
    })
  },
  async locate() {
    const {row, key} = this.data.edit
    if (row.local) {
      const position = '模拟定位 · ' + (key === 'factoryArrival' ? row.destination : row.station)
      this.setData({position})
      return
    }
    const point = await new Promise(resolve => {
      if (!wx.getLocation) return resolve('')
      const timeout = setTimeout(() => resolve(''), 10000)
      const finish = value => {clearTimeout(timeout); resolve(value)}
      wx.getLocation({type:'wgs84', success:finish, fail:() => finish(null)})
    })
    const position = locationText(point)
    this.point = position ? {latitude:point.latitude, longitude:point.longitude} : null
    this.setData({position})
  },
  retryLocation() { return this.attempt(() => this.locate()) },
  toggleMismatch() {
    const {row, key} = this.data.edit
    const mismatch = !this.data.mismatch
    this.setData({mismatch, error:'', ...this.buildFields(row, key, {match:mismatch ? '地点不符' : '地点相符'})})
  },
  addSupplement() {
    const {row, key} = this.data.edit
    this.setData({supplement:true, ...this.buildFields(row, key, {...this.data.fields, supplement:true})})
  },
  checkCode(code) {
    const {row, key} = this.data.edit
    const valid = matchOrder(row, code)
    const scanned = valid ? code : ''
    this.setData({scanned, scanFailed:!valid, error:valid ? '' : '二维码与本站订单不一致，请核对后重新扫码',
      ...this.buildFields(row, key, {...this.data.fields, scanned})})
  },
  practiceScan(e) {
    if (!this.data.edit.row.local || !this.data.edit.scan) return
    const {row} = this.data.edit
    const code = e.currentTarget.dataset.code === 'site' ? row.id : '其他站点'
    this.checkCode(code)
  },
  scanOrder() {
    return this.attempt(async () => {
      const scanned = await new Promise((resolve, reject) => wx.scanCode({
        onlyFromCamera:true, scanType:['qrCode'], success:r => resolve(r.result),
        fail:e => reject(new Error(/cancel/.test(e.errMsg || '') ? '已取消扫码' : '无法识别，请重新扫描订单二维码')),
      }))
      this.checkCode(scanned)
    })
  },
  reportMismatch() {
    return this.attempt(async () => {
      const {edit, fields, scanned} = this.data
      if (!matchOrder(edit.row, scanned)) throw new Error('请重新扫描本站订单二维码')
      if (edit.key === 'checkSite') {
        if (edit.row.local) this.applyPractice(edit.row, edit.key, {...fields, scanned})
        else this.show(await send(command(this.snapshot, edit.row, edit.key, {...fields, scanned})))
      }
      const row = this.rows.find(r => r.id === edit.row.id)
      const action = row && row.actions.find(a => a.key === 'reportTransport')
      if (!action) throw new Error('任务已变化，请重新核对')
      const values = {type:'类别不符', location:row.station || row.company,
        note:'申请类别为' + row.waterType + '，现场类别为' + fields.actualType}
      this.setData({...empty, edit:{row, ...action}, ...this.buildFields(row, action.key, values)})
      jumpTop()
    })
  },
  buildFields(row, key, values) {
    const fields = {}
    const schema = key === 'qualification' ? documents(values.longTerm) :
      form(this.snapshot, row, key, {supplement:this.data.supplement, scanned:this.data.scanned, ...values})
    const inputs = schema.map(f => {
      const value = values[f.name] == null ? f.value : values[f.name]
      fields[f.name] = value
      return {...f, selected:f.options ? f.options.indexOf(value) : 0}
    })
    return {inputs, fields, deviation:difference(row.amount, fields.actual)}
  },
  choose(e) {
    const {row, key} = this.data.edit
    const name = e.currentTarget.dataset.key
    const value = this.data.inputs.find(f => f.name === name).options[Number(e.detail.value)]
    const updated = name === 'sourceKind' ? {sourceKind:value} : {...this.data.fields, [name]:value}
    this.setData(this.buildFields(row, key, updated))
  },
  chooseImage(e) {
    const key = e.currentTarget.dataset.key
    const label = this.data.inputs.find(f => f.name === key).label
    return this.attempt(async () => {
      this.images[key] = await photo(key === 'attachment' ? '现场交接' : label)
      this.setData({fields:{...this.data.fields, [key]:this.images[key].name}})
    })
  },
  sampleImage(e) {
    const key = e.currentTarget.dataset.sample
    if (!this.data.edit.row.local || !['proof','attachment'].includes(key)) return
    const name = key === 'proof' ? '示例计量凭证.png' : '示例现场影像.png'
    this.images[key] = {name, sample:true}
    this.setData({fields:{...this.data.fields, [key]:name}, error:''})
  },
  cancel() {
    this.images = {}
    this.point = null
    this.setData(empty)
    this.syncTasks()
  },
  submit() {
    const edit = this.data.edit
    if (!edit || this.data.busy || this.data.stale || this.data.scanFailed) return
    return this.attempt(async () => {
      if (edit.key === 'qualification') {
        validateDocuments(this.data.fields, this.images, this.snapshot)
        const result = await api('driver/qualification', {
          action:'submitDriverQualification',key:'people',id:this.data.credential.personId,
          account:this.snapshot.current.account,version:this.snapshot.version,fields:{...this.data.fields,...this.images},
        })
        this.show(result)
        wx.showToast({title:'已提交审核',icon:'success'})
        jumpTop()
        return
      }
      const {position, scanned, mismatch, supplement} = this.data
      const values = {...this.data.fields, ...this.images, position, point:this.point, scanned, supplement,
        match:mismatch ? '地点不符' : '地点相符'}
      if (edit.row.local) return this.applyPractice(edit.row, edit.key, values)
      let body = command(this.snapshot, edit.row, edit.key, values)
      const upload = proofCommand(body, edit.row, values.proof)
      if (upload) {
        const uploaded = await send(upload)
        if (uploaded.current.account !== this.snapshot.current.account) {
          this.clear()
          throw new Error('登录状态已变化，请重新登录')
        }
        // Keep the returned version and attachment for cancellation, retries and conflicts.
        this.show(uploaded)
        const row = this.rows.find(r => r.id === edit.row.id && r.dispatchId === edit.row.dispatchId)
        if (!row || !row.proof) throw new Error('计量凭证已提交，请刷新并核对本站记录')
        this.setData({edit:{...edit, row}, scanned, supplement, ...this.buildFields(row, edit.key, values)})
        body = command(uploaded, row, edit.key, values)
      }
      const result = await send(body)
      this.show(result)
      jumpTop()
      wx.showToast({title:'已同步至平台',icon:'success'})
    })
  },
})
