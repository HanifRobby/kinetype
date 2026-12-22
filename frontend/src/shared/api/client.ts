const fallbackDetail = 'Request failed'

export class ApiError extends Error {
  readonly status: number
  readonly detail: string

  constructor(status: number, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

type RequestOptions = {
  method?: string
  body?: unknown
}

async function send(path: string, options: RequestOptions = {}): Promise<Response> {
  const method = options.method ?? 'GET'
  const hasBody = options.body !== undefined

  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
    body: hasBody ? JSON.stringify(options.body) : undefined,
  })

  if (response.ok) {
    return response
  }

  const isLoginAttempt = method === 'POST' && path === '/api/login'
  if (response.status === 401 && !isLoginAttempt) {
    unauthorizedHandler?.()
  }

  throw new ApiError(response.status, await readDetail(response))
}

export async function apiRequest<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await send(path, options)
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}

export async function apiDownload(path: string): Promise<{ file: Blob; filename: string }> {
  const response = await send(path)
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'kinetype-data'
  return { file: await response.blob(), filename }
}

async function readDetail(response: Response): Promise<string> {
  try {
    const body = await response.json()
    return typeof body?.detail === 'string' ? body.detail : fallbackDetail
  } catch {
    return fallbackDetail
  }
}
