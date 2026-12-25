import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../Icon'
import { workspaceNumber, workspaces } from './loginWindows'
import { getDemoPin, type AccountAction, type AccountUser } from './api'

const demoEnds = [
  ['产废企业端', 'factory', 'demo01'],
  ['处置企业端', 'recovery', 'demo05'],
  ['环境分局端', 'shield', 'demo02'],
  ['产业中心端', 'center', 'demo08'],
] as const

export function LoginFields({ demoLogins = {} }: { demoLogins?: Record<string, string> }) {
  const id = useId()
  const account = useRef<HTMLInputElement>(null)
  const password = useRef<HTMLInputElement>(null)
  // An already-running local preview may still supply its legacy position names.
  const ends = demoEnds.filter(([, , id]) => demoLogins[id])
  const example = workspaces[workspaceNumber() - 1]?.example
  const [selected, select] = useState('')
  const [hint, setHint] = useState('')
  const pendingPin = useRef<AbortController | null>(null)

  useEffect(() => () => pendingPin.current?.abort(), [])

  function cancelFill() {
    pendingPin.current?.abort()
    pendingPin.current = null
    setHint('')
  }

  async function choose(name: string) {
    if (!account.current || !password.current) return
    cancelFill()
    account.current.value = name
    password.current.value = ''
    select(name)
    if (!name) return account.current.focus()

    // Leave focus on the selected end so switching works by keyboard without opening the phone keyboard.
    const controller = new AbortController()
    pendingPin.current = controller
    setHint('正在填写演示密码…')
    try {
      const pin = await getDemoPin(name, controller.signal)
      if (controller.signal.aborted || account.current?.value !== name || !password.current) return
      if (pin) {
        password.current.value = pin
        setHint('已自动填写演示密码，点击“登录”即可。')
      } else {
        setHint('请输入该账号当前使用的密码。')
      }
    } catch {
      if (!controller.signal.aborted) setHint('自动填写失败，请重试或手动输入密码。')
    }
  }

  return (
    <>
      {ends.length > 0 && (
        <div className="account-ends" role="group" aria-label="选择演示端">
          {ends.map(([name, icon, key]) => (
            <button key={name} type="button" aria-pressed={selected === demoLogins[key]}
              onClick={() => choose(demoLogins[key] === selected ? '' : demoLogins[key])}>
              <Icon name={icon} />
              {name}
            </button>
          ))}
        </div>
      )}
      <p className="account-note" aria-live="polite">
        {hint || (ends.length
          ? example || '选择演示端自动填写账号和密码，也可直接输入个人账号。'
          : '注册核验通过后使用信用代码登录。已建档企业首次登录使用企业全称及认证联系电话。员工和平台岗位使用分配的账号。')}
      </p>
      <div className="account-login-field">
        <label htmlFor={id}>登录账号</label>
        <input id={id} ref={account} name="account" autoComplete="username" placeholder="信用代码、企业全称或登录账号"
          onInput={event => {
            if (selected && selected !== event.currentTarget.value) {
              cancelFill()
              if (password.current) password.current.value = ''
              select('')
            }
          }} required />
      </div>
      <label>
        登录密码
        <input
          type="password"
          name="password"
          ref={password}
          autoComplete={selected ? 'off' : 'current-password'}
          onInput={cancelFill}
          placeholder="请输入密码"
          required
        />
      </label>
    </>
  )
}

function PasswordPair({ initial = false, required = true }) {
  return (
    <>
      <label>
        {initial ? '初始密码' : '新密码'}
        <input
          name="password"
          type="password"
          minLength={8}
          autoComplete="new-password"
          placeholder={required ? '8 至 72 位，不可使用联系电话' : '仅修改账号时可留空'}
          required={required}
        />
      </label>
      <label>
        确认{initial ? '初始密码' : '新密码'}
        <input
          name="confirm"
          type="password"
          minLength={8}
          autoComplete="new-password"
          placeholder="请再次输入密码"
          required={required}
        />
      </label>
    </>
  )
}

export function SecurityFields({ user }: { user: AccountUser }) {
  const company = user.type === 'company'
  return (
    <>
      {company && (
        <p className="account-note">
          修改登录账号不会更改企业档案名称。
          {user.initial ? '首次修改账号时请同时更换初始密码。' : '如需修改密码，请设置 8 至 72 位新密码。'}
        </p>
      )}
      <label>
        登录账号
        <input
          name="account"
          autoComplete="username"
          defaultValue={user.account}
          readOnly={!company}
          required
        />
      </label>
      <label>
        当前密码
        <input
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          placeholder="请输入当前密码"
          required
        />
      </label>
      <PasswordPair required={!company || user.initial} />
    </>
  )
}

export function EmployeeFields({ roles }: { roles: string[] }) {
  const [phone, setPhone] = useState('')
  const [account, setAccount] = useState<string | null>(null)
  return (
    <>
      <p className="account-note">姓名和联系电话必填。员工登录后可在个人中心自行修改密码。</p>
      <div className="account-pair">
        <label>
          姓名
          <input name="name" maxLength={64} autoComplete="off" placeholder="员工姓名" required />
        </label>
        <label>
          联系电话
          <input
            name="phone"
            type="tel"
            maxLength={32}
            autoComplete="off"
            placeholder="联系电话"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
      </div>
      <div className="account-pair">
        <label>
          登录账号
          <input
            name="account"
            autoComplete="off"
            value={account ?? phone.replace(/\D/g, '')}
            onChange={(e) => setAccount(e.target.value)}
            placeholder="默认使用联系电话"
          />
        </label>
        <label>
          员工岗位
          <select name="role" required defaultValue={roles.length === 1 ? roles[0] : ''}>
            {roles.length > 1 && <option value="">请选择岗位</option>}
            {roles.map((role) => (
              <option key={role}>{role}</option>
            ))}
          </select>
        </label>
      </div>
      <PasswordPair initial />
    </>
  )
}

export function readAccountForm(form: HTMLFormElement, user: AccountUser | null): AccountAction {
  const fields = new FormData(form)
  const get = (key: string) => String(fields.get(key) ?? '')
  const account = get('account').trim()
  const password = get('password')
  if (!user) {
    if (!account) throw Error('请填写登录账号。')
    return { action: 'login', account, password }
  }
  if (password !== get('confirm')) throw Error('两次输入的密码不一致，请重新确认。')
  const length = Array.from(password).length
  if (password && (length < 8 || length > 72)) throw Error('密码长度须为 8 至 72 位。')
  if (fields.has('phone')) {
    const name = get('name').trim()
    const phone = get('phone').trim()
    if (!name || !phone) throw Error('请填写员工姓名和联系电话。')
    if (password === phone) throw Error('初始密码不能与员工联系电话相同。')
    return {
      action: 'employees',
      account: account || phone.replace(/\D/g, ''),
      name,
      phone,
      role: get('role'),
      password,
    }
  }
  const currentPassword = get('currentPassword')
  const rename = user.type === 'company' && user.account !== account
  if (rename && !account) throw Error('登录账号不能为空。')
  if (!rename && !password) throw Error('请输入新账号或新密码。')
  if (password && (password === currentPassword || password === user.phone)) {
    throw Error('新密码不能与当前密码或联系电话相同。')
  }
  return {
    action: 'update',
    currentPassword,
    account: rename ? account : undefined,
    password: password || undefined,
  }
}
