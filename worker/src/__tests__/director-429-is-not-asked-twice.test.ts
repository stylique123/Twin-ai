import { describe, expect, it, vi } from 'vitest'
process.env.SUPABASE_URL ||= 'https://stub.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'stub-service-role-key'
process.env.GEMINI_API_KEY ||= 'stub-gemini-key'
const { callDirectorOnce } = await import('../jobs/directorProvider.js')

const dailyBody = JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'q', details: [
  { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '20' }] },
  { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '69000s' },
] } })

describe('the Director does not ask a model Google refused for the day', () => {
  it('first call reads the 429; the second fails fast without calling Google', async () => {
    const fetchMock = vi.fn(async () => new Response(dailyBody, { status: 429 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(callDirectorOnce('s', 'p', 1000)).rejects.toMatchObject({ code: 'director_provider_http' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const err = await callDirectorOnce('s', 'p', 1000).catch((e) => e)
    expect(err.code).toBe('director_provider_http')
    expect(err.detail).toMatch(/HTTP 429.*class=daily/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
})
