import { describe, it, expect, vi } from 'vitest'

vi.mock('../db.js', () => ({ db: { from: vi.fn(), rpc: vi.fn() } }))
vi.mock('../env.js', () => ({ env: { geminiKey: 'fake' } }))
vi.mock('../media.js', () => ({ transcribeFreeOnly: vi.fn(), downloadReference: vi.fn(), scrapeProfile: vi.fn() }))
vi.mock('../frameSample.js', () => ({ sampleFrames: vi.fn() }))
vi.mock('../transcriptCache.js', () => ({ readCachedTranscript: vi.fn() }))

import { briefRoleModels, targetOf, bestPosts, readMatch, finishRead, matchPrompt } from './roleModelsParse.js'
import { syncPlan, nextDue, roleModelReadEnabled, type RoleRow } from './roleModels.js'

const read = (i: number, over: Record<string, unknown> = {}) => ({
  status: 'done', format: 'talking_head', goal: 'teach', opening: 'bold_claim', hook_move: 'bold_claim', hook_sec: 1,
  has_story: true, story_at_sec: 2, proof_at_sec: null, cta_type: 'follow', cta_at_sec: 25, close: 'punchline',
  title_shape: 'statement', beats: [], duration_sec: 30, words_per_min: 180, look: null, cost_usd: 0.003, i, ...over,
})

describe('role model brief and targets', () => {
  it('keeps at most 2 distinct names', () => {
    expect(briefRoleModels({ roleModels: [' @a ', '@A', '', '@b', '@c'] })).toEqual(['@a', '@b'])
    expect(briefRoleModels({})).toEqual([])
  })
  it('a bare handle uses her platform; a link names its own', () => {
    expect(targetOf('@jane', 'instagram')).toEqual({ platform: 'instagram', handle: 'jane' })
    expect(targetOf('https://www.tiktok.com/@jane', 'instagram')).toEqual({ platform: 'tiktok', handle: 'jane' })
    expect(targetOf('https://www.tiktok.com/@jane/video/1', 'tiktok')).toBeNull()
  })
  it('best posts by plays, unread plays last', () => {
    const ps = [{ url: 'a', plays: 5 }, { url: 'b', plays: null }, { url: 'c', plays: 50 }, { url: '', plays: 99 }]
    expect(bestPosts(ps).map((p) => p.url)).toEqual(['c', 'a', 'b'])
  })
  it('an unclear niche answer counts as far', () => {
    expect(readMatch({ niche: 'skincare tips', match: 'same' })).toEqual({ niche: 'skincare tips', match: 'same' })
    expect(readMatch({ match: 'maybe' })).toEqual({ niche: null, match: 'far' })
    expect(matchPrompt('skincare', ['a', '', 'b'])).toContain('2. b')
  })
})

describe('finishing a read', () => {
  it('needs 10 talking-head reads', () => {
    const few = finishRead(Array.from({ length: 9 }, (_, i) => read(i)))
    expect(few).toMatchObject({ status: 'not_enough', videos_read: 9, playbook: null })
    const skip = finishRead([...Array.from({ length: 9 }, (_, i) => read(i)), read(9, { status: 'not_talking_head' })])
    expect(skip.status).toBe('not_enough')
  })
  it('builds a playbook with no words in it', () => {
    const r = finishRead(Array.from({ length: 10 }, (_, i) => read(i, { title: 'SECRET LINE' })))
    expect(r.status).toBe('ready')
    expect(r.videos_read).toBe(10)
    expect(JSON.stringify(r.playbook)).not.toContain('SECRET LINE')
    expect(r.summary).toContain('fast hooks')
  })
})

describe('keeping the table in step with her brief', () => {
  it('adds new names and removes dropped ones', () => {
    const plan = syncPlan(
      [{ id: 'v1', owner_id: 'u1', pre_script_brief: { roleModels: ['@a', '@b'] } }],
      [{ id: 'r1', brand_voice_id: 'v1', raw: '@a' }, { id: 'r2', brand_voice_id: 'v1', raw: '@old' }, { id: 'r3', brand_voice_id: 'v2', raw: '@x' }],
    )
    expect(plan.add).toEqual([{ owner_id: 'u1', brand_voice_id: 'v1', raw: '@b' }])
    expect(plan.remove.sort()).toEqual(['r2', 'r3'])
  })
  it('reads new ones first, re-reads after 30 days, retries failures after a day', () => {
    const now = Date.parse('2026-12-12T00:00:00Z')
    const r = (id: string, status: string, read_at: string | null): RoleRow => ({ id, owner_id: 'u', brand_voice_id: 'v', raw: id, status, read_at })
    expect(nextDue([r('old', 'ready', '2026-11-01T00:00:00Z'), r('new', 'queued', null)], now)?.id).toBe('new')
    expect(nextDue([r('fresh', 'ready', '2026-12-01T00:00:00Z'), r('f', 'failed', '2026-12-11T20:00:00Z')], now)).toBeNull()
    expect(nextDue([r('stale', 'ready', '2026-11-01T00:00:00Z')], now)?.id).toBe('stale')
    expect(nextDue([r('unsup', 'unsupported', '2026-01-01T00:00:00Z')], now)).toBeNull()
  })
  it('is on by default', () => {
    expect(roleModelReadEnabled(undefined)).toBe(true)
    expect(roleModelReadEnabled('false')).toBe(false)
  })
})
