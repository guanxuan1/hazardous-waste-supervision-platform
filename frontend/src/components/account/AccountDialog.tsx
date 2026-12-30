import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { systemLogo, systemName } from '../brand'
import { Icon } from '../Icon'
import { AccountError, changeProfile, getProfile, type AccountProfile, type AccountUser } from './api'
import { EmployeeFields, LoginFields, SecurityFields, readAccountForm } from './AccountForms'
import { entries, Registration, type Entry } from './Registration'
import './account.css'
import { businessEnd, landingFor } from './audience'
import { Workspaces } from './Workspaces'
import { driverWindow, supportsWorkspaces, workspaceNumber, workspaceUrl } from './loginWindows'

type Screen = 'profile' | 'security' | 'team' | 'invite' | 'windows' | Entry
const kinds = { company: '企业账号', employee: '员工账号', platform: '平台账号' }

interface Props {
  close: () => void
  sync: (user: AccountUser | null, changed: boolean) => void | Promise<void>
  blocked?: boolean
  portal?: boolean
  showWindows?: boolean
}

function Profile({ user, edit, demoLogins }: { user: AccountUser; edit: () => void; demoLogins?: AccountProfile['demoLogins'] }) {
  const demo = user.type === 'platform' && !!demoLogins?.[user.account]
  const local = demoLogins?.demo02 === '环境局端'
  const end = businessEnd(user)
  const regulator = end === '环境分局端'
  const jurisdiction = local && !regulator && (demo || user.type !== 'platform') ? '东莞市' : user.zone
  return (
    <>
      <div className="account-badge">
        <i>
          <Icon name="account" />
        </i>
        <div>
          <strong>{user.name}</strong>
          <span>
            {regulator ? '环境局端' : end} · {kinds[user.type]} · {user.role}
          </span>
        </div>
      </div>
      <dl>
        <dt>登录账号</dt>
        <dd>{user.account}</dd>
        {user.company && !(local && regulator && jurisdiction === '东莞市') && (
          <>
            <dt>所属企业</dt>
            <dd>{user.company}</dd>
          </>
        )}
        <dt>联系电话</dt>
        <dd>{user.phone || '未登记'}</dd>
        {jurisdiction && (
          <>
            <dt>所属辖区</dt>
            <dd>{jurisdiction}</dd>
          </>
        )}
      </dl>
      {user.initial && (
        <div className="account-warning">
          <span>{demo ? '本机演示账号使用公开示例密码。自行改密后请手动登录。' : '建议尽快更换初始密码。'}</span>
          <button type="button" onClick={edit}>
            {user.type === 'company' ? '修改密码' : '立即修改'}
          </button>
        </div>
      )}
    </>
  )
}

function Team({ profile, go }: { profile: AccountProfile; go: (screen: Screen) => void }) {
  const { user, employees, roles } = profile
  return (
    <>
      <div className="account-actions">
        <strong>员工账号 · {employees.length}</strong>
        {!user?.initial && roles.length > 0 && (
          <button type="button" className="account-primary" onClick={() => go('invite')}>
            新增员工
          </button>
        )}
      </div>
      {user?.initial ? (
        <div className="account-warning">
          <span>新增员工前，请先修改企业初始密码。</span>
          <button type="button" onClick={() => go('security')}>
            修改密码
          </button>
        </div>
      ) : roles.length === 0 ? (
        <p className="account-note">当前企业暂无可分配岗位。</p>
      ) : null}
      {employees.length ? (
        <ul>
          {employees.map((employee) => (
            <li key={employee.id}>
              <strong>{employee.name}</strong>
              <span>{employee.role}</span>
              <small>账号　{employee.account}</small>
              <small>电话　{employee.phone}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="account-empty">暂未添加员工账号</p>
      )}
    </>
  )
}

export function AccountDialog({ close, sync, blocked, portal, showWindows }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [profile, setProfile] = useState<AccountProfile | null>(null)
  const [screen, setScreen] = useState<Screen>(showWindows && supportsWorkspaces() ? 'windows' : 'profile')
  const [attempt, retry] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const user = profile?.user ?? null
  const company = user?.type === 'company'
  const disabled = pending || blocked

  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getProfile(controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return
        setProfile(next)
        return sync(next.user, false)
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message)
      })
    return () => controller.abort()
  }, [attempt, sync])

  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.scrollTop = 0
    const target =
      dialog.querySelector<HTMLInputElement>('input:not([readonly])') ?? dialog.querySelector('h2')
    target?.focus({ preventScroll: true })
  }, [screen, profile])

  useLayoutEffect(() => {
    if (error) ref.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' })
  }, [error])

  function go(next: Screen, message = '') {
    setError('')
    setNotice(message)
    setScreen(next)
  }

  function enter(actor: AccountUser) {
    close()
    if (portal) window.location.assign('/ims/#' + landingFor(actor))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled) return
    setNotice('')
    setError('')
    try {
      const command =
        user && screen === 'profile'
          ? ({ action: 'logout' } as const)
          : readAccountForm(event.currentTarget, user)
      setPending(true)
      const next = await changeProfile(command)
      await sync(next.user, true)
      if (command.action === 'logout') return close()
      if (command.action === 'login' && next.user && !next.user.initial) return enter(next.user)
      setProfile(next)
      if (command.action === 'employees') go('team', '员工账号已创建。')
      else go('profile', command.action === 'update' ? '账号信息已更新。' : '')
    } catch (err) {
      if (user && err instanceof AccountError && err.status === 401) {
        setProfile(null)
        go('profile')
        retry((n) => n + 1)
      }
      setError(err instanceof Error ? err.message : '账号操作失败，请重试。')
    } finally {
      setPending(false)
    }
  }

  const entry = screen === 'register' || screen === 'progress' || screen === 'recover' ? screen : null
  const windows = screen === 'windows'
  const activeWindow = workspaceNumber()
  const title = windows ? '多端协作' : !profile ? systemName : user ? '个人中心' : entry ? entries[entry] : '登录' + systemName
  const editing = screen === 'invite' || screen === 'security'
  return (
    <dialog
      ref={ref}
      className={'account-dialog' + (entry === 'register' ? ' is-enrollment' : '')}
      aria-labelledby="account-title"
      onKeyDown={(e) => {
        // Go back inside the dialog before the browser requests a native close.
        if (windows && e.key === 'Escape') {
          e.preventDefault()
          go('profile')
        }
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (windows && e.cancelable) go('profile')
        else if (!pending) close()
      }}
      onClick={(e) => {
        // A backdrop click must not unmount an anonymous account form.
        if ((user || windows) && !pending && e.target === e.currentTarget) close()
      }}
    >
      <div className="account-head">
        <img src={systemLogo} width="38" height="38" alt="" />
        <h2 id="account-title" className={!user && !entry && !windows ? 'login-title' : undefined} tabIndex={-1}>
          {title}
        </h2>
        {screen === 'profile' && supportsWorkspaces() && (
          <button className="account-open-windows" type="button" disabled={pending} onClick={() => go('windows')}>
            <Icon name="windows" />多端协作
          </button>
        )}
        <button type="button" aria-label="关闭" disabled={pending} onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <div className="account-content">
        {user && !windows && (
          <nav aria-label="个人中心">
            <button
              type="button"
              aria-current={screen === 'profile'}
              disabled={pending}
              onClick={() => go('profile')}
            >
              个人资料
            </button>
            <button
              type="button"
              aria-current={screen === 'security'}
              disabled={pending}
              onClick={() => go('security')}
            >
              {company ? '账号与密码' : '修改密码'}
            </button>
            {company && (
              <button
                type="button"
                aria-current={screen === 'team' || screen === 'invite'}
                disabled={pending}
                onClick={() => go('team')}
              >
                员工账号
              </button>
            )}
          </nav>
        )}
        {notice && (
          <p className="account-notice" role="status">
            {notice}
          </p>
        )}
        {!profile ? (
          error ? (
            <button
              type="button"
              className="account-secondary"
              onClick={() => {
                setError('')
                retry((n) => n + 1)
              }}
            >
              重新加载
            </button>
          ) : (
            <p role="status">正在读取账号信息…</p>
          )
        ) : windows ? (
          <Workspaces back={() => go('profile')} hosts={profile.workspaceHosts ?? []} signedIn={!!user} />
        ) : !user && entry ? (
          <Registration mode={entry} busy={!!disabled} setBusy={setPending} back={() => go('profile')} />
        ) : user && company && screen === 'team' ? (
          <Team profile={profile} go={go} />
        ) : (
          <form key={user ? screen : 'login'} onSubmit={submit}>
            <fieldset disabled={disabled}>
              {user && !!activeWindow && screen === 'profile' && (
                <div className="account-window-info">
                  <Icon name="windows" />窗口 {activeWindow} · {user.role}
                  <span>{user.company}</span>
                </div>
              )}
              {!user ? (
                <LoginFields />
              ) : screen === 'security' ? (
                <SecurityFields user={user} />
              ) : screen === 'invite' && company ? (
                <EmployeeFields roles={profile.roles} />
              ) : (
                <Profile user={user} demoLogins={profile.demoLogins} edit={() => go('security')} />
              )}
              <div className="account-actions">
                {!user ? (
                  <button type="submit" className="account-primary">
                    {pending ? '登录中…' : '登录'}
                    <Icon name="launch" />
                  </button>
                ) : editing ? (
                  <>
                    <button
                      type="button"
                      className="account-secondary"
                      onClick={() => go(screen === 'invite' ? 'team' : 'profile')}
                    >
                      返回
                    </button>
                    <button type="submit" className="account-primary">
                      {pending ? '保存中…' : screen === 'invite' ? '创建员工账号' : '保存修改'}
                    </button>
                  </>
                ) : (
                  <>
                    <button type="submit" className="account-secondary">
                      {pending ? '退出中…' : '退出登录'}
                    </button>
                    <button type="button" className="account-primary" onClick={() => enter(user)}>
                      {portal ? '进入工作台' : '返回工作台'}
                      <Icon name="launch" />
                    </button>
                  </>
                )}
              </div>
              {!user && (
                <div className="account-entry-links">
                  {portal && supportsWorkspaces() && activeWindow !== driverWindow && (
                    <a href={workspaceUrl(driverWindow, profile.workspaceHosts?.includes('driver.localhost') ?? false)}
                      target="_blank" rel="noopener" referrerPolicy="origin">司机端登录</a>
                  )}
                  {(Object.keys(entries) as Entry[]).map(key => (
                    <button type="button" key={key} onClick={() => go(key)}>{entries[key]}</button>
                  ))}
                </div>
              )}
            </fieldset>
          </form>
        )}
        {error && (
          <p className="account-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  )
}
