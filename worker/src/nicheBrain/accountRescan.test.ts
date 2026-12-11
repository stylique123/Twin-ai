import { describe, expect, it } from 'vitest'
import { accountRescanEnabled, rescanJob } from './accountRescanParse.js'

describe('account re-scan (learning loops L3)', () => {
  it('is on unless the owner sets ACCOUNT_RESCAN=false', () => {
    expect(accountRescanEnabled(undefined)).toBe(true)
    expect(accountRescanEnabled('true')).toBe(true)
    expect(accountRescanEnabled(' FALSE ')).toBe(false)
  })
  it('queues an ordinary scrape_dna that keeps her profile', () => {
    const j = rescanJob({ brand_voice_id: 'v1', owner_id: 'o1', handle: 'h', platform: 'tiktok', reason: 'monthly' })
    expect(j.type).toBe('scrape_dna')
    expect(j.status).toBe('queued')
    expect(j.priority).toBe(-10)
    expect(j.owner_id).toBe('o1')
    expect(j.payload).toEqual({ brand_voice_id: 'v1', handle: 'h', platform: 'tiktok', owner_id: 'o1', keep_profile: true, reason: 'monthly' })
  })
})
