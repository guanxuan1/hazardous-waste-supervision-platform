export interface RegistrationProof {
  id: string
  name: string
  materialNo: string
  materialVersion: number
  screening: { status: string; model: string; reason: string; region: string }
}

export interface Registration {
  license?: RegistrationProof
  authorization?: RegistrationProof
  id: string
  kind: '新企业注册' | '存量认领' | '找回密码'
  company: string
  companyId?: string
  creditCode?: string
  zone: string
  address?: string
  contact: string
  account: string
  phone: string
  submittedAt: string
  status: '审核中' | '通过审核' | '退回修改' | '不予通过'
  revision: number
  note?: string
  reviewer?: string
  reviewedAt?: string
}

export async function registrationRequest<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/v1/account/' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
  })
  const result = await response.json()
  if (!response.ok || result.code !== '0') throw Error(result.message || '账号服务暂时不可用，请重试。')
  return result.data
}
