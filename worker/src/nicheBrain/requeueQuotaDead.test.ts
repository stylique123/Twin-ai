import { describe, it, expect } from 'vitest'
import { isQuotaError, nextQuotaPayload, quotaResetPassed, MAX_QUOTA_REQUEUES } from './requeueQuotaDeadParse.js'

describe('requeue quota dead jobs', () => {
  it('reads quota-shaped errors only', () => {
    expect(isQuotaError('Gemini 429: RESOURCE_EXHAUSTED')).toBe(true)
    expect(isQuotaError('project has exceeded its monthly spending cap')).toBe(true)
    expect(isQuotaError('video unavailable')).toBe(false)
    expect(isQuotaError(null)).toBe(false)
  })
  it('counts goes and stops at the cap', () => {
    let p: unknown = { a: 1 }
    for (let i = 0; i < MAX_QUOTA_REQUEUES; i++) {
      const n = nextQuotaPayload(p, 'now')
      expect(n).not.toBeNull()
      p = n
    }
    expect(nextQuotaPayload(p, 'now')).toBeNull()
  })
  it('keeps the original payload', () => {
    expect(nextQuotaPayload({ ref: 'x' }, 't')).toMatchObject({ ref: 'x', quota_requeues: 1 })
  })
  it('waits for the 08:00 UTC reset after the failure', () => {
    expect(quotaResetPassed('2026-12-19T06:30:00Z', new Date('2026-12-19T07:59:00Z'))).toBe(false)
    expect(quotaResetPassed('2026-12-19T06:30:00Z', new Date('2026-12-19T08:01:00Z'))).toBe(true)
    expect(quotaResetPassed('2026-12-19T20:00:00Z', new Date('2026-12-20T02:00:00Z'))).toBe(false)
    expect(quotaResetPassed('2026-12-19T20:00:00Z', new Date('2026-12-20T08:00:01Z'))).toBe(true)
    expect(quotaResetPassed('garbage', new Date())).toBe(false)
  })
})
