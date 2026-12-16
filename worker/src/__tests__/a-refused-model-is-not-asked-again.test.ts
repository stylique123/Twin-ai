import { describe, it, expect, beforeEach } from 'vitest'
import {
  cooldownMsFor, noteQuotaRefusal, parseGeminiError, quotaCooldownError, resetQuotaCooldowns,
  DAILY_FALLBACK_COOLDOWN_MS, UNKNOWN_COOLDOWN_MS,
} from '../geminiQuota.js'
import { dailyQuotaDelayMs } from '../quotaRequeue.js'

// Shape of Google's 429 body: quotaId names the class, retryDelay the wait.
const body = (quotaId: string | null, retryDelay: string | null) => JSON.stringify({
  error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'quota', details: [
    ...(quotaId ? [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId, quotaMetric: 'm', quotaValue: '20' }] }] : []),
    ...(retryDelay ? [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay }] : []),
  ] },
})
const daily = () => parseGeminiError(429, body('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '69000s'))

describe('a model Google refused is not asked again until the named wait is over', () => {
  beforeEach(() => resetQuotaCooldowns())

  it('daily refusal: later calls fail fast with the remaining wait, not a new request', () => {
    const t0 = 1_000_000
    noteQuotaRefusal('m1', daily(), t0)
    const err = quotaCooldownError('m1', t0 + 60_000)!
    expect(err.message).toMatch(/class=daily/)
    expect(Number(err.message.match(/retryAfterMs=(\d+)/)![1])).toBe(69_000_000 - 60_000)
    expect(dailyQuotaDelayMs(err)).not.toBeNull() // the scan requeue still reads it
  })

  it('is keyed by model: another model is still asked', () => {
    noteQuotaRefusal('m1', daily(), 0)
    expect(quotaCooldownError('m2', 1)).toBeNull()
  })

  it('opens again after the wait', () => {
    noteQuotaRefusal('m1', daily(), 0)
    expect(quotaCooldownError('m1', 69_000_001)).toBeNull()
  })

  it('takes the parser's 24h cap and falls back when none is named', () => {
    expect(cooldownMsFor(parseGeminiError(429, body('XPerDayY', '999999999s')))).toBe(24 * 3600_000)
    expect(cooldownMsFor(parseGeminiError(429, body('XPerDayY', null)))).toBe(DAILY_FALLBACK_COOLDOWN_MS)
  })

  it('unknown class (no named quota) also backs off, for a shorter default', () => {
    expect(cooldownMsFor(parseGeminiError(429, body(null, null)))).toBe(UNKNOWN_COOLDOWN_MS)
    noteQuotaRefusal('m1', parseGeminiError(429, body(null, null)), 0)
    expect(quotaCooldownError('m1', 1)!.message).toMatch(/class=unknown/)
  })

  it('short-window refusals are not remembered (the inline wait handles them)', () => {
    const e = parseGeminiError(429, body('GenerateRequestsPerMinutePerProjectPerModel', '20s'))
    expect(cooldownMsFor(e)).toBe(0)
    noteQuotaRefusal('m1', e, 0)
    expect(quotaCooldownError('m1', 1)).toBeNull()
  })
})
