const {api} = require('../../lib/platform')

function photo() {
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
            resolve({purpose:'现场影像',name:'现场交接.'+ext,dataURL:'data:image/'+ext+';base64,'+data})
          }})
      }})
  })
}

const {tasks, form, command, manifestIds} = require('../../lib/d1')
const jumpTop = () => wx.pageScrollTo({scrollTop:0, duration:0})
const empty = {edit:null, inputs:[], fields:{}, error:'', stale:false}
const state = () => api('state?d1=true')

Page({
  data: {
    ...empty, busy:false, ready:false, user:null, rows:[], quick:false, occupied:'',
    offline:false, browser:!!wx.openWorkspace, today:'', pending:0,
  },
  onShow() {
    clearInterval(this.timer)
    if (this.data.user) this.syncTasks()
    else this.refresh()
    this.timer = setInterval(() => this.syncTasks(), 5000)
  },
  onHide() { clearInterval(this.timer) },
  onUnload() { this.onHide() },
  async syncTasks() {
    // Never overwrite a form, or let a late response restore an old session.
    const current = this.snapshot
    const ready = () => current && this.snapshot === current && !this.data.busy
    if (this.polling || !ready()) return
    this.polling = true
    try {
      const next = await state()
      if (!ready()) return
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
    this.snapshot = this.attachment = this.password = null
    this.setData({...empty, user:null, occupied:'', rows:[], offline:false})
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
    this.attachment = null
    const rows = tasks(snapshot)
    const pending = rows.filter(r => r.status === '待转移' || r.status === '转移中').length
    const user = {name:snapshot.current.name, company:snapshot.current.company}
    this.setData({...empty, rows, user, pending, today:snapshot.today, occupied:'', offline:false})
  },
  async load(profile) {
    this.clear()
    this.setData({quick:!!wx.driverHost && (profile.workspaceHosts || []).includes('driver.localhost')})
    if (!profile.user) return
    if (profile.user.role !== '驾驶员') {
      this.setData({occupied:profile.user.role})
      return
    }
    this.show(await state())
  },
  refresh() { return this.attempt(async () => this.load(await api('account'))) },
  login() {
    const account = (this.data.fields.account || '').trim(), password = this.password
    this.password = ''
    return this.attempt(async () => {
      if (!account || !password) throw new Error('请填写司机账号和密码')
      await this.load(await api('account/login', {account,password}))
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
      jumpTop()
    })
  },
  openDesk(e) {
    if (wx.openWorkspace) wx.openWorkspace(e.currentTarget.dataset.path)
  },
  input(e) {
    const key = e.currentTarget.dataset.key
    if (key === 'password') this.password = e.detail.value
    else this.setData({fields:{...this.data.fields, [key]:e.detail.value}})
  },
  edit(e) {
    const {id, key} = e.currentTarget.dataset
    if (this.data.busy || this.data.edit) return
    // Another desk can finish a review while this button remains visible.
    // Load the current version before showing the form. Never replay a stale submission.
    return this.attempt(async () => {
      const next = await state()
      const previous = this.snapshot.current.account
      this.show(next)
      const row = this.data.rows.find(r => r.id === id)
      const action = row && row.actions.find(a => a.key === key)
      if (next.current.account !== previous || !action) throw new Error('任务已变化，请核对最新派单。')
      const manifests = key === 'factoryArrival' ? manifestIds(next, row).join('、') : ''
      this.setData({edit:{row, ...action, manifests}, ...this.buildFields(row, key, {})})
      jumpTop()
    })
  },
  buildFields(row, key, values) {
    const fields = {}
    const inputs = form(this.snapshot, row, key, values).map(f => {
      const value = values[f.name] == null ? f.value : values[f.name]
      fields[f.name] = value
      return {...f, selected:f.options ? f.options.indexOf(value) : 0}
    })
    return {inputs, fields}
  },
  choose(e) {
    const {row, key} = this.data.edit
    const name = e.currentTarget.dataset.key
    const value = this.data.inputs.find(f => f.name === name).options[Number(e.detail.value)]
    const updated = name === 'sourceKind' ? {sourceKind:value} : {...this.data.fields, [name]:value}
    this.setData(this.buildFields(row, key, updated))
  },
  chooseImage() {
    return this.attempt(async () => {
      this.attachment = await photo()
      this.setData({fields:{...this.data.fields, attachment:this.attachment.name}})
    })
  },
  cancel() {
    this.attachment = null
    this.setData(empty)
    this.syncTasks()
  },
  submit() {
    const edit = this.data.edit
    if (!edit || this.data.busy || this.data.stale) return
    return this.attempt(async () => {
      const values = {...this.data.fields, attachment:this.attachment}
      const body = command(this.snapshot, edit.row, edit.key, values)
      this.show(await api('action?d1=true', body))
      jumpTop()
      wx.showToast({title:'已同步至平台',icon:'success'})
    })
  },
})
