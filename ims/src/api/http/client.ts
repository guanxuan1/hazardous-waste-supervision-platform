import axios, { type AxiosResponse } from 'axios'
import { apiBaseUrl } from '../config'
import { returnToPortal } from '../session'
import { ApiError } from './api-error'

type QueryValue = string | number | boolean | null | undefined
type DataGuard<T> = (value: unknown) => value is T

export interface RequestOptions {
  params?: Readonly<Record<string, QueryValue | readonly QueryValue[]>>
  signal?: AbortSignal
}

interface DeleteOptions extends RequestOptions {
  body?: unknown
}

interface Envelope {
  code: string
  message: string
  data: unknown
}

const transport = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15_000,
  allowAbsoluteUrls: false,
  withCredentials: false,
  withXSRFToken: false,
  responseType: 'json',
  transformRequest: [(value: unknown) => JSON.stringify(value)],
  paramsSerializer: { indexes: null },
  transitional: { clarifyTimeoutError: true },
  validateStatus: () => true,
})

// Feature paths are relative to the configured API prefix. Query values go through params.
transport.interceptors.request.use((config) => {
  const path = config.url ?? ''
  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    /[\\?#\s\u0000-\u001f]/u.test(path) ||
    !new URL('/scope' + path, 'https://waste.invalid').pathname.startsWith('/scope/')
  ) {
    throw new ApiError('INVALID_PATH', 0, '接口路径无效')
  }
  config.headers.set('Accept', 'application/json')
  config.headers.setContentType(config.data === undefined ? false : 'application/json')
  return config
})

function isEnvelope(value: unknown): value is Envelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string' &&
    'message' in value &&
    typeof value.message === 'string' &&
    'data' in value
  )
}

function unwrapResponse(response: AxiosResponse<unknown>): AxiosResponse<unknown> {
  const { data, headers, status } = response
  if (status === 401 && typeof window !== 'undefined') returnToPortal()
  const mediaType = String(headers['content-type'] ?? '')
    .split(';')[0]
    .trim()
  const json = /^application\/(?:[\w.+-]+\+)?json$/i.test(mediaType)
  const result = json && isEnvelope(data) ? data : undefined
  if (result && result.code !== '0') {
    throw new ApiError(result.code, status, result.message)
  }
  if (status < 200 || status >= 300) {
    throw new ApiError('HTTP_ERROR', status, '服务请求失败')
  }
  if (!result) throw new ApiError('INVALID_RESPONSE', status, '服务响应格式有误')
  return { ...response, data: result.data }
}

function rejectTransportError(error: unknown): never {
  // Request interceptor errors already identify the caller's mistake.
  if (!axios.isAxiosError(error)) throw error
  if (axios.isCancel(error)) {
    const signal = error.config?.signal
    if (signal?.aborted && 'reason' in signal) throw signal.reason
    throw new DOMException('请求已取消', 'AbortError')
  }
  if (error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED') {
    throw new ApiError('TIMEOUT', 0, '请求超时')
  }
  throw new ApiError('NETWORK_ERROR', 0, '无法连接服务')
}

transport.interceptors.response.use(unwrapResponse, rejectTransportError)

async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  isData: DataGuard<T>,
  options: RequestOptions,
  body?: unknown,
): Promise<T> {
  const response = await transport.request<unknown>({
    method,
    url: path,
    data: body,
    params: options.params,
    signal: options.signal,
  })
  if (!isData(response.data)) {
    throw new ApiError('INVALID_RESPONSE', response.status, '服务响应格式有误')
  }
  return response.data
}

export const http = {
  get<T>(path: string, isData: DataGuard<T>, options: RequestOptions = {}) {
    return request('GET', path, isData, options)
  },
  post<T>(path: string, body: unknown, isData: DataGuard<T>, options: RequestOptions = {}) {
    return request('POST', path, isData, options, body)
  },
  put<T>(path: string, body: unknown, isData: DataGuard<T>, options: RequestOptions = {}) {
    return request('PUT', path, isData, options, body)
  },
  patch<T>(path: string, body: unknown, isData: DataGuard<T>, options: RequestOptions = {}) {
    return request('PATCH', path, isData, options, body)
  },
  delete<T>(path: string, isData: DataGuard<T>, options: DeleteOptions = {}) {
    return request('DELETE', path, isData, options, options.body)
  },
}
