import { describe, it, expect } from 'vitest'
import { dailyQuotaDelayMs, quotaRequeueRow, MAX_QUOTA_REQUEUES } from '../quotaRequeue.js'

// The real prod error text from 11 Dec 01:18Z (fictional ids below).
const DAILY = new Error('Gemini 429 class=daily status=RESOURCE_EXHAUSTED quotaId=GenerateRequestsPerDayPerProjectPerModel metric=generativelanguage.googleapis.com/generate_requests_per_model_per_day limit=10000 retryAfterMs=24060000 details=x — daily quota')
const job = { owner_id: '00000000-0000-0000-0000-0000000000a1', type: 'build_voice', max_attempts: 1, payload: { brand_voice_id: 'v1', urls: ['u'] } }

describe('a scan step killed by the DAILY Gemini quota comes back after the reset', () => {
  it('requeues at Google\'s retry time plus a margin, keeping the payload', () => {
    const now = Date.parse('2026-12-11T01:18:59Z')
    const row = quotaRequeueRow(job, DAILY, now)!
    expect(row.type).toBe('build_voice')
    expect(row.status).toBe('queued')
    expect(Date.parse(String(row.run_after)) - now).toBe(24_060_000 + 600_000)
    expect(row.payload).toEqual({ brand_voice_id: 'v1', urls: ['u'], quota_requeues: 1 })
  })
  it('stops after the cap so it can never loop', () => {
    expect(quotaRequeueRow({ ...job, payload: { quota_requeues: MAX_QUOTA_REQUEUES } }, DAILY)).toBeNull()
  })
  it('other failures are not requeued (short-window 429s retry inline; real errors stay failed)', () => {
    expect(quotaRequeueRow(job, new Error('Gemini 429 class=short_window retryAfterMs=30000'))).toBeNull()
    expect(quotaRequeueRow(job, new Error('apify x returned 401'))).toBeNull()
    expect(dailyQuotaDelayMs('Gemini 429 class=daily')).toBe(6 * 3600_000 + 600_000)
  })
})
