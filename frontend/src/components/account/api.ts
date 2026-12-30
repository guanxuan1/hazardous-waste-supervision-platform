export interface AccountUser {
  id: string
  type: 'company' | 'employee' | 'platform'
  account: string
  name: string
  phone: string
  role: string
  companyId: string
  company: string
  zone: string
  initial: boolean
}

export interface AccountProfile {
  user: AccountUser | null
  employees: AccountUser[]
  roles: string[]
  workspaceHosts?: string[]
  demoLogins?: Record<string, string>
}

export type AccountAction =
  | { action: 'login'; account: string; password: string }
  | { action: 'logout' }
  | { action: 'update'; currentPassword: string; account?: string; password?: string }
  | { action: 'employees'; name: string; phone: string; account: string; role: string; password: string }

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isAccountUser(value: unknown): value is AccountUser {
  return (
    record(value) &&
    (value.type === 'company' || value.type === 'employee' || value.type === 'platform') &&
    typeof value.initial === 'boolean' &&
    ['id', 'account', 'name', 'phone', 'role', 'companyId', 'company', 'zone'].every(
      (key) => typeof value[key] === 'string',
    )
  )
}

function isProfile(value: unknown): value is AccountProfile {
  return (
    record(value) &&
    (value.user === null || isAccountUser(value.user)) &&
    (value.workspaceHosts === undefined ||
      (Array.isArray(value.workspaceHosts) && value.workspaceHosts.every(host => typeof host === 'string'))) &&
    (value.demoLogins === undefined ||
      (record(value.demoLogins) && Object.values(value.demoLogins).every(name => typeof name === 'string'))) &&
    Array.isArray(value.employees) &&
    value.employees.every(isAccountUser) &&
    Array.isArray(value.roles) &&
    value.roles.every((role) => typeof role === 'string')
  )
}

export class AccountError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

async function request(path: string, body?: object, signal?: AbortSignal): Promise<AccountProfile> {
  let response: Response
  let result: unknown
  try {
    const timeout = AbortSignal.timeout(15000)
    response = await fetch('/api/v1/account' + path, {
      method: body ? 'POST' : 'GET',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    result = await response.json()
  } catch (err) {
    if (signal?.aborted) throw err
    throw Error('无法连接账号服务，请检查网络后重试。')
  }
  if (!record(result)) throw Error('账号服务返回数据有误。')
  if (!response.ok || result.code !== '0') {
    throw new AccountError(
      typeof result.message === 'string' && result.message ? result.message : '账号操作失败，请稍后重试。',
      response.status,
    )
  }
  const profile = result.data
  if (!isProfile(profile)) throw Error('无法识别个人账号信息，请重新加载。')
  return profile
}

export function loginWorkspace() {
  return request('/workspace-login', {})
}

export function getProfile(signal?: AbortSignal) {
  return request('', undefined, signal)
}

export const identityChanged = 'wasteIdentityChanged'

function notifyIdentityChanged() {
  try {
    localStorage.setItem(identityChanged, String(Date.now()))
  } catch {
    // The session remains usable when the browser disallows local storage.
  }
}

export async function switchBureauPosition(position: 'grid' | 'regulator') {
  const profile = await request('/workspace-login', { position })
  if (!profile.user) throw Error('岗位切换失败，请重新登录。')
  notifyIdentityChanged()
}

export async function changeProfile({ action, ...fields }: AccountAction) {
  const profile = await request('/' + action, fields)
  if ((action === 'logout') !== (profile.user === null)) throw Error('登录状态有误，请重新加载。')
  notifyIdentityChanged()
  return profile
}
