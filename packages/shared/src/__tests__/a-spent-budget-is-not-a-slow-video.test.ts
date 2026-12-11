import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isReadCapacityExhausted } from '../referenceAnalysis'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '../../../..')

/** The REAL string on 52 failed assess_reference jobs, 2026-09-01. */
const PROD_DAILY =
  'Gemini 429 class=daily status=RESOURCE_EXHAUSTED quotaId=GenerateRequestsPerDayPerProjectPerModel ' +
  'metric=generativelanguage.googleapis.com/generate_requests_per'

describe('a spent reading budget is not a slow video', () => {
  it('recognises the exact production refusal', () => {
    expect(isReadCapacityExhausted(PROD_DAILY)).toBe(true)
  })

  it('a per-MINUTE 429 is NOT capacity exhaustion — the retry may well work', () => {
    // Calling a transient limit "unavailable" would refuse a build that was
    // about to succeed. `class=daily` is the worker's word for the one that
    // does not clear on a retry.
    expect(isReadCapacityExhausted(
      'Gemini 429 class=minute status=RESOURCE_EXHAUSTED quotaId=GenerateRequestsPerMinutePerProject',
    )).toBe(false)
  })

  it('absent is not exhausted', () => {
    for (const v of [null, undefined, '']) expect(isReadCapacityExhausted(v)).toBe(false)
  })

  it('an unrelated failure is never mistaken for it', () => {
    expect(isReadCapacityExhausted('This video has no captions we can read.')).toBe(false)
    expect(isReadCapacityExhausted('YouTube transcript service error 400')).toBe(false)
  })
})
