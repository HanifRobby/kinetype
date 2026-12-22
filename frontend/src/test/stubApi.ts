import { vi } from 'vitest'

type StubOptions = {
  username?: string
  enrolled?: boolean
  requiresInvite?: boolean
  isPublic?: boolean
  profileStatus?: number
  profileResponses?: Array<Promise<Response>>
  deleteResponse?: Promise<Response>
  exportResponse?: Response
  loginStage?: string
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

export function profileResponse(enrolledAt: string, status = 200) {
  return jsonResponse({ username: 'nadia', enrolled_at: enrolledAt }, status)
}

export function stubApi(
  stage: string,
  {
    username = 'nadia',
    enrolled = true,
    requiresInvite = false,
    isPublic = false,
    profileStatus = 200,
    profileResponses = [],
    deleteResponse = Promise.resolve(new Response(null, { status: 204 })),
    exportResponse,
    loginStage = 'password_ok',
  }: StubOptions = {},
) {
  let currentStage = stage
  let hasProfile = enrolled
  let profileCalls = 0

  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/session') {
      return jsonResponse({
        stage: currentStage,
        username: currentStage === 'anonymous' ? null : username,
        enrolled: hasProfile,
        registration_requires_invite: requiresInvite,
        public: isPublic,
      })
    }

    if (path === '/api/me') {
      const queued = profileResponses[profileCalls]
      profileCalls += 1
      return queued ?? profileResponse('2026-12-08T12:00:00Z', profileStatus)
    }

    if (path === '/api/export.json' && exportResponse) {
      return exportResponse
    }

    if (path === '/api/login' && init?.method === 'POST') {
      currentStage = loginStage
      return jsonResponse({ username, next: enrolled ? 'challenge' : 'enroll' })
    }

    if (path === '/api/enroll' && init?.method === 'DELETE') {
      const response = await deleteResponse
      if (!response.ok) {
        return response
      }

      currentStage = 'password_ok'
      hasProfile = false
    }

    return new Response(null, { status: init?.method && init.method !== 'GET' ? 204 : 500 })
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
