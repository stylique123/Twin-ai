import { describe, it, expect } from 'vitest'

process.env.SUPABASE_URL ||= 'http://localhost'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test'
import { isBackgroundJob } from '../backgroundJob.js'
import { apifyOwnerScope, budgetDecision, prepareApifyRun, ApifyRefusedError, type GuardDeps, type ApifyTier } from '../apifyGuard.js'

const L = { creatorRunMaxUsd: 0.25, batchRunMaxUsd: 1, batchDailyUsd: 1, batchCycleUsd: 15, anomalyX: 3 }
function ledger() {
  const rows: { usd: number; tier: ApifyTier }[] = []
  const sum = (t?: ApifyTier) => rows.filter((r) => !t || r.tier === t).reduce((a, r) => a + r.usd, 0)
  const reserve: GuardDeps['reserve'] = async ({ usd, tier, l }) => {
    const d = budgetDecision({ todayUsd: sum(), avgUsd: 0, batchDayUsd: sum('batch'), batchCycleUsd: sum('batch') }, tier, usd, l)
    if (!d.ok) return { ok: false, reason: d.reason }
    rows.push({ usd, tier }); return { ok: true }
  }
  return { rows, reserve }
}
const deps = (led: ReturnType<typeof ledger>): GuardDeps =>
  ({ token: 't', reserve: led.reserve, fetch: fetch, limits: L, testMode: false, batchPaused: false })
const OWNER = '00000000-0000-0000-0000-0000000000b1'

describe('which jobs are background (12 Dec: $61.75 of creator-tier Apify in a day)', () => {
  it('gallery / corpus reference looks (no owner) are background; a creator\'s own reference is not', () => {
    expect(isBackgroundJob({ type: 'assess_reference', owner_id: null })).toBe(true)
    expect(isBackgroundJob({ type: 'assess_reference', owner_id: OWNER })).toBe(false)
  })
  it('the account re-scan and what it queues are background; onboarding is not', () => {
    expect(isBackgroundJob({ type: 'scrape_dna', owner_id: OWNER, payload: { reason: 'monthly', keep_profile: true } })).toBe(true)
    expect(isBackgroundJob({ type: 'scrape_dna', owner_id: OWNER, payload: { handle: 'h' } })).toBe(false)
    expect(isBackgroundJob({ type: 'build_voice', owner_id: OWNER, payload: { background: true } })).toBe(true)
    expect(isBackgroundJob({ type: 'build_voice', owner_id: OWNER, payload: {} })).toBe(false)
    expect(isBackgroundJob({ type: 'remine_knowledge', owner_id: OWNER })).toBe(true)
  })
})

describe('a creator-tier read inside a background job is held to the batch caps', () => {
  it('reserves on the batch tier at the creator per-run cap, and stops at the daily cap', async () => {
    const led = ledger()
    const run = () => apifyOwnerScope.run({ ownerId: null, testOwner: false, background: true },
      () => prepareApifyRun(deps(led), 'youtube_transcript', 'a', 'creator'))
    for (let i = 0; i < 4; i++) expect(await run()).toMatch(/maxTotalChargeUsd=0\.25/)
    await expect(run()).rejects.toBeInstanceOf(ApifyRefusedError)
    expect(led.rows).toEqual(Array(4).fill({ usd: 0.25, tier: 'batch' }))
  })
  it('a creator waiting on her own read is still never refused', async () => {
    const led = ledger()
    for (let i = 0; i < 10; i++) {
      await apifyOwnerScope.run({ ownerId: OWNER, testOwner: false }, () => prepareApifyRun(deps(led), 'youtube_transcript', 'a', 'creator'))
    }
    expect(led.rows.every((r) => r.tier === 'creator')).toBe(true)
    expect(led.rows).toHaveLength(10)
  })
})

import { pickRemineVoices, remineJob } from '../nicheBrain/remineSweepParse.js'
describe('the re-read sweep moves on (12 Dec: 4 stuck voices re-queued 104 times)', () => {
  const v = (id: string, owner = 'o1') => ({ id, owner_id: owner, handle: 'h', platform: 'tiktok' })
  it('skips voices already tried at this version, so the rest get their turn', () => {
    const voices = [v('stuck1'), v('stuck2'), v('next1'), v('next2'), v('nofiles', 'o2'), v('done')]
    const out = pickRemineVoices(voices, {
      fresh: new Set(['done']), ownersWithTranscripts: new Set(['o1']), recentlyTried: new Set(['stuck1', 'stuck2']), limit: 5,
    })
    expect(out.map((x) => x.id)).toEqual(['next1', 'next2'])
  })
  it('the job carries the version it was queued for', () => {
    expect(remineJob(v('a'), 4)).toEqual({ owner_id: 'o1', type: 'remine_knowledge', payload: { brand_voice_id: 'a', handle: 'h', platform: 'tiktok', below_version: 4 } })
  })
})
