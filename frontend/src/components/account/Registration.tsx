import { useEffect, useRef, useState, type FormEvent } from 'react'
import { registrationRequest, type Registration as Receipt } from './registrationApi'

export const entries = { register: '企业注册与认领', progress: '申请人登录', recover: '找回密码' }
export type Entry = keyof typeof entries

interface Props {
  mode: Entry
  busy: boolean
  setBusy: (state: boolean) => void
  back: () => void
}

const draftKey = 'd1.registration.draft.v1'
// Keep typing independent of the (potentially multi-MB) manually saved attachments.
const basicKey = draftKey + '.fields'
const basicFields = ['company', 'creditCode', 'contact', 'address', 'zone', 'phone']
const materials = { license: '营业执照', authorization: '经办人授权书' } as const

function basicInfo(form: HTMLFormElement) {
  const values: Record<string, string> = {}
  for (const key of basicFields) {
    const control = form.elements.namedItem(key)
    if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) values[key] = control.value
  }
  return values
}

function readDraft(key: string): Record<string, string> {
  try { return JSON.parse(sessionStorage.getItem(key) || '{}') } catch { return {} }
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (file.size > 1024 * 1024 || !['image/png','image/jpeg','application/pdf'].includes(file.type)) {
      reject(Error('请使用 1 MB 以内的 PDF、PNG 或 JPEG 原件'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('读取附件失败'))
    reader.readAsDataURL(file)
  })
}

async function originals(fields: FormData) {
  const files:Record<string,string> = {}
  for (const key of Object.keys(materials)) {
    const file = fields.get(key)
    if (file instanceof File && file.size) {
      files[key] = await readFile(file)
      files[key+'Name'] = file.name
    }
    fields.delete(key)
  }
  return files
}

interface Verification {
  ticket: string
  code: string
}

export function Registration({ mode, busy, setBusy, back }: Props) {
  const [draft, setDraft] = useState<Record<string,string>>(() =>
    mode === 'register' ? { ...readDraft(draftKey), ...readDraft(basicKey) } : {},
  )
  const [saved, setSaved] = useState('')
  const [autoSaveFailed, setAutoSaveFailed] = useState(false)

  function saveBasicInfo(event: FormEvent<HTMLFormElement>) {
    const input = event.target
    if (!(input instanceof HTMLInputElement || input instanceof HTMLSelectElement)) return
    if (input.type === 'file') setSaved('')
    if (!basicFields.includes(input.name)) return
    try {
      sessionStorage.setItem(basicKey, JSON.stringify(basicInfo(event.currentTarget)))
      setAutoSaveFailed(false)
    } catch {
      setAutoSaveFailed(true)
    }
  }

  async function store(form: HTMLFormElement) {
    const fields = new FormData(form)
    setError('')
    setBusy(true)
    try {
      const next = { ...draft, ...basicInfo(form), ...await originals(fields) }
      sessionStorage.setItem(draftKey, JSON.stringify(next))
      sessionStorage.removeItem(basicKey)
      setAutoSaveFailed(false)
      setDraft(next)
      setSaved('已在本窗口暂存。关闭窗口后清除，密码和验证码不保存。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '暂存失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  const [zones, setZones] = useState<string[]>([])
  const [error, setError] = useState('')
  const [sms, setSms] = useState<Verification>()
  const [receipt, setReceipt] = useState<Receipt>()
  const phone = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const alert = useRef<HTMLParagraphElement>(null)
  const register = mode === 'register'
  const progress = mode === 'progress'
  const edit = receipt?.status === '退回修改'

  useEffect(() => {
    if (!register) return
    const ctrl = new AbortController()
    registrationRequest<string[]>('zones', undefined, ctrl.signal)
      .then(value => { if (!ctrl.signal.aborted) setZones(value) })
      .catch(e => { if (!ctrl.signal.aborted) setError(e.message) })
    return () => ctrl.abort()
  }, [register])
  useEffect(() => {
    if (receipt) result.current?.focus()
  }, [receipt])
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'nearest' })
  }, [error])

  async function send() {
    const mobile = phone.current
    if (!mobile || !mobile.reportValidity() || busy) return
    setBusy(true)
    setError('')
    try {
      setSms(await registrationRequest<Verification>('sms', { purpose: mode, phone: mobile.value }))
    } catch (e) {
      setError(e instanceof Error ? e.message : '暂时无法模拟发送，请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    if (!progress && fields.get('password') !== fields.get('confirm')) {
      setError('两次密码不一致，请重新输入。')
      return
    }
    if (!progress && !sms) {
      setError('请先获取模拟验证码。')
      return
    }
    setBusy(true)
    setError('')
    try {
      const files = {...draft,...await originals(fields)}
      const data = {
        ...files,
        ...Object.fromEntries(fields),
        ...(edit ? { submit: true, revision: receipt.revision, id: receipt.id } : {}),
        ...(sms ? { ticket: sms.ticket, terms: fields.has('terms') } : {}),
      }
      setReceipt(await registrationRequest<Receipt>(mode, data))
      if (register) {
        try {
          sessionStorage.removeItem(basicKey)
          sessionStorage.removeItem(draftKey)
        } catch { /* session storage unavailable */ }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败，请重试。')
    } finally {
      setBusy(false)
      setSms(undefined)
    }
  }

  return (
    <form className="account-enroll" onSubmit={submit} key={receipt?.revision ?? 0}
      onChange={register && !receipt ? saveBasicInfo : undefined}>
      <fieldset disabled={busy}>
        {receipt && (
          <>
            <div className="account-badge" role="status" tabIndex={-1} ref={result}>
              <div>
                <strong>{receipt.kind} · {receipt.status}</strong>
                <span>受理编号　{receipt.id}</span>
              </div>
            </div>
            <dl>
              {receipt.company && <><dt>企业名称</dt><dd>{receipt.company}</dd></>}
              {receipt.companyId && <><dt>企业编号</dt><dd>{receipt.companyId}</dd></>}
              {receipt.zone && <><dt>所属区域</dt><dd>{receipt.zone}</dd></>}
              <dt>提交时间</dt><dd>{receipt.submittedAt}</dd>
              {receipt.reviewer && <><dt>核验人</dt><dd>{receipt.reviewer}</dd></>}
              {receipt.note && <><dt>核验意见</dt><dd>{receipt.note}</dd></>}
            </dl>
            {receipt.status === '审核中' && (
              <p className="account-notice">
                请保存受理编号。在“申请人登录”中输入此编号和本次设置的密码即可查询结果。审核通过后，{receipt.kind === '找回密码' ? '原账号启用新密码。' : '使用信用代码和注册密码进入工作台。'}
              </p>
            )}
            {receipt.status === '通过审核' && <p className="account-notice">已办理完成，请返回登录使用{receipt.kind === '找回密码' ? '原账号与新密码。' : '信用代码和注册密码。'}</p>}
            {receipt.status === '不予通过' && <p>请核对审核意见后重新申请。</p>}
          </>
        )}
        {!receipt && register && (
          <>
            <details className="enroll-terms" open>
              <summary>注册须知 · 服务条款与声明</summary>
              <p>仅用于本机演练，请使用虚构资料。预备企业名称、信用代码、联系人及授权材料。已建档企业自动转入认领，核验前无法查阅业务记录。核验通过后，新企业开通主账号，存量企业新增经办员。</p>
            </details>
            <label>企业全称<input name="company" defaultValue={draft.company} required maxLength={120} autoComplete="organization" /></label>
            <label>统一社会信用代码<input name="creditCode" defaultValue={draft.creditCode} required minLength={18} maxLength={18} autoComplete="off" placeholder="18 位，核验通过后用于登录" /></label>
            <div className="account-pair">
              <label>所属辖区{zones.length === 1
                ? <input name="zone" readOnly value={zones[0]} />
                : <select key={zones.join("|")} name="zone" required defaultValue={draft.zone || ""}><option value="">请选择</option>{zones.map(z => <option key={z}>{z}</option>)}</select>}
              </label>
              <label>联系人<input name="contact" defaultValue={draft.contact} required maxLength={64} autoComplete="off" /></label>
            </div>
            <label>企业地址<input name="address" defaultValue={draft.address} required maxLength={240} /></label>
          </>
        )}
        {((!receipt && register) || (edit && receipt?.license)) && (
          <div>
            <div className="account-pair">
              {(Object.keys(materials) as Array<keyof typeof materials>).map(key => {
                const existing = receipt?.[key]?.name || draft[key+'Name']
                return <label key={key}>{materials[key]}{existing && <small>已存 {existing}</small>}
                  <input type="file" name={key} required={!existing || (edit && (key==='license' ? /营业执照|主体/ : /授权/).test(receipt?.note || ''))}
                    accept=".png,.jpg,.jpeg,.pdf" style={{minWidth:0,width:'100%',padding:'8px'}} />
                </label>
              })}
            </div>
            <small>原件各不超过 1 MB，支持 PDF、PNG、JPEG。请使用虚构演示材料。</small>
            {register && <p role="status">{autoSaveFailed
              ? '浏览器无法自动暂存，请保留当前页面并继续填写。'
              : '基本信息在本标签页自动暂存。要同时保留附件，请点「暂存入驻资料」。密码和验证码不暂存。'}</p>}
          </div>
        )}
        {!receipt && mode === 'recover' && (
          <>
            <p className="account-note">限企业主和员工。属地审批员核实身份后启用新密码，其他会话同时失效。平台岗位请联系管理员。</p>
            <label>登录账号<input name="account" required autoComplete="username" /></label>
          </>
        )}
        {!receipt && !progress && (
          <>
            <div className="verify-line">
              <label>登记手机<input name="phone" defaultValue={draft.phone} type="tel" ref={phone} pattern="1[3-9][0-9]{9}" maxLength={11} required onChange={() => setSms(undefined)} /></label>
              <button className="account-secondary" type="button" onClick={send}>{sms ? '重新获取' : '获取模拟码'}</button>
            </div>
            {sms && <p role="status" className="account-notice">模拟验证码 {sms.code}，5 分钟内一次有效。短信未接入。</p>}
            <label>模拟验证码<input name="code" required inputMode="numeric" maxLength={6} pattern="[0-9]{6}" autoComplete="one-time-code" /></label>
            <div className="account-pair">
              <label>{register ? '注册密码' : '新密码'}<input name="password" required type="password" minLength={8} maxLength={72} autoComplete="new-password" placeholder="8 至 72 位" /></label>
              <label>确认密码<input name="confirm" required type="password" minLength={8} maxLength={72} autoComplete="new-password" /></label>
            </div>
            {register && <label className="terms-confirm"><input name="terms" type="checkbox" required />我已阅读并确认服务条款与声明，仅使用虚构演示资料。</label>}
          </>
        )}
        {progress && !receipt && (
          <>
            <p>只查看本人申请与核验意见。正式业务请在核验通过后使用企业或员工账号登录。</p>
            <label>受理编号<input name="id" required autoComplete="username" placeholder="提交申请时取得的 ZR 编号" /></label>
            <label>申请密码<input name="password" required type="password" autoComplete="current-password" /></label>
          </>
        )}
        {edit && (
          <>
            <label>联系人<input name="contact" required defaultValue={receipt.contact} maxLength={64} /></label>
            <label>企业地址<input name="address" required defaultValue={receipt.address} maxLength={240} /></label>
            <label>申请密码<input name="password" required type="password" autoComplete="current-password" /></label>
          </>
        )}
        {!receipt && register && <>
          <button type="button" className="account-secondary" onClick={e => { if (e.currentTarget.form) void store(e.currentTarget.form) }}>暂存入驻资料</button>
          {saved && <p role="status">{saved}</p>}
        </>}
        {error && <p ref={alert} className="account-error" role="alert">{error}</p>}
        <div className="account-actions">
          <button type="button" className="account-secondary" onClick={back}>返回登录</button>
          {(!receipt || edit) && (
            <button type="submit" className="account-primary">
              {busy ? '处理中…' : edit ? '补正并重新提交' : progress ? '查看申请' : register ? '提交注册与认领' : '提交找回申请'}
            </button>
          )}
        </div>
      </fieldset>
    </form>
  )
}
