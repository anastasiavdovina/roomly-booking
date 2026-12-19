const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')
const TOKEN_KEY = 'roomly_token'

// ошибка от апи: текст для юзера + ошибки по полям формы
export class ApiError extends Error {
  readonly status: number
  readonly fieldErrors: Record<string, string>

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e
  return new ApiError(0, e instanceof Error ? e.message : 'Something went wrong')
}

let token: string | null = localStorage.getItem(TOKEN_KEY)
let unauthorizedHandler: (() => void) | null = null

export function getToken() {
  return token
}

export function setToken(value: string | null) {
  token = value
  if (value) localStorage.setItem(TOKEN_KEY, value)
  else localStorage.removeItem(TOKEN_KEY)
}

// вызывается когда сервер ответил 401 а токен был (значит протух)
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

type QueryValue = string | number | boolean | null | undefined | (string | number)[]

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Record<string, QueryValue>
}

function buildUrl(path: string, query?: Record<string, QueryValue>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) value.forEach((v) => params.append(key, String(v)))
    else params.append(key, String(value))
  }
  const qs = params.toString()
  return `${API_URL}${path}${qs ? `?${qs}` : ''}`
}

export async function request<T>(path: string, { method = 'GET', body, query }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    // fetch падает только если сервер вообще не ответил
    throw new ApiError(0, "Can't reach the server, check that it is running")
  }

  if (response.status === 204) return undefined as T

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const fieldErrors: Record<string, string> = {}
    if (Array.isArray(data?.errors)) {
      for (const err of data.errors as { field: string | null; message: string }[]) {
        if (err.field && !fieldErrors[err.field]) fieldErrors[err.field] = err.message
      }
    }
    const message = typeof data?.detail === 'string' ? data.detail : `Server error (${response.status})`
    if (response.status === 401 && token) unauthorizedHandler?.()
    throw new ApiError(response.status, message, fieldErrors)
  }
  return data as T
}
