import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiRequest, setUnauthorizedHandler } from './client'

function stubFetch(status: number, body?: unknown) {
  const fetchMock = vi.fn(async () =>
    body === undefined
      ? new Response(null, { status })
      : new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('apiRequest', () => {
  afterEach(() => {
    setUnauthorizedHandler(null)
  })

  it('sends json with same-origin credentials and returns the body', async () => {
    const fetchMock = stubFetch(200, { username: 'ana', next: 'enroll' })

    const result = await apiRequest('/api/login', {
      method: 'POST',
      body: { username: 'ana', password: 'secret123' },
    })

    expect(result).toEqual({ username: 'ana', next: 'enroll' })
    expect(fetchMock).toHaveBeenCalledWith('/api/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ana', password: 'secret123' }),
    })
  })

  it('throws ApiError with detail on 401', async () => {
    stubFetch(401, { detail: 'Wrong username or password' })

    const error = await apiRequest('/api/me').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 401, detail: 'Wrong username or password' })
  })

  it('uses a readable detail for a validation error array', async () => {
    stubFetch(422, { detail: [{ loc: ['body', 'username'], msg: 'bad' }] })

    await expect(apiRequest('/api/register', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 422,
      detail: 'Request failed',
    })
  })

  it('uses a readable detail for a non-json body', async () => {
    stubFetch(502, 'Bad gateway')

    await expect(apiRequest('/api/session')).rejects.toMatchObject({
      status: 502,
      detail: 'Request failed',
    })
  })

  it('returns undefined for 204', async () => {
    stubFetch(204)

    await expect(apiRequest('/api/logout', { method: 'POST' })).resolves.toBeUndefined()
  })

  it('calls the unauthorized handler on 401 and still throws', async () => {
    stubFetch(401, { detail: 'Not signed in' })
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)

    await expect(apiRequest('/api/me')).rejects.toBeInstanceOf(ApiError)
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it('does not call the unauthorized handler for a failed login', async () => {
    stubFetch(401, { detail: 'Wrong username or password' })
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)

    await expect(apiRequest('/api/login', { method: 'POST', body: {} })).rejects.toBeInstanceOf(
      ApiError,
    )
    expect(onUnauthorized).not.toHaveBeenCalled()
  })
})
