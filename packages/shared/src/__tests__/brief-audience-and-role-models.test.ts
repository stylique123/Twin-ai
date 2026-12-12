import { describe, it, expect } from 'vitest'
import { sanitizeBriefForWrite, readStoredBrief, cleanRoleModels, BRIEF_STORED_KEYS, BRIEF_ARRAY_KEYS } from '../preScriptBrief'

// Owner, 11 Dec: onboarding asks who her videos are for (Persona §4) and, optionally, up to 2 creators she wants to be like (Idol).
describe('the audience answers and role models reach the brief', () => {
  it('are stored keys, and roleModels is an array key', () => {
    for (const k of ['audienceFace', 'audienceBlocker', 'roleModels']) expect(BRIEF_STORED_KEYS as readonly string[]).toContain(k)
    expect(BRIEF_ARRAY_KEYS as readonly string[]).toContain('roleModels')
  })
  it('a real answer survives the write; an empty one is absent', () => {
    const out = sanitizeBriefForWrite({ audienceFace: 'buyers', audienceBlocker: '  They think it will sting.  ', roleModels: [' @glowgirl ', '', '@GlowGirl', 'https://www.tiktok.com/@other', '@third'] })
    expect(out).toEqual({ audienceFace: 'buyers', audienceBlocker: 'They think it will sting.', roleModels: ['@glowgirl', 'https://www.tiktok.com/@other'] })
    expect(sanitizeBriefForWrite({ audienceBlocker: ' ', roleModels: [' '] })).toEqual({})
  })
  it('an unknown face is never written or read back', () => {
    expect(sanitizeBriefForWrite({ audienceFace: 'everyone' as never })).toEqual({})
    expect(readStoredBrief({ audienceFace: 'everyone' })).toEqual({})
    expect(readStoredBrief({ audienceFace: 'learners', roleModels: ['@a'] })).toEqual({ audienceFace: 'learners', roleModels: ['@a'] })
  })
  it('role models: trimmed, deduped, at most 2, at most 80 characters', () => {
    expect(cleanRoleModels(['x'.repeat(100), 'X'.repeat(100), '@b', '@c'])).toEqual(['x'.repeat(80), '@b'])
    expect(cleanRoleModels('nope')).toEqual([])
  })
})
