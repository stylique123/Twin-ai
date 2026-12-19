import { describe, it, expect } from 'vitest'
import { isQuotaError, nextQuotaPayload, MAX_QUOTA_REQUEUES } from './requeueQuotaDeadParse.js'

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
})
