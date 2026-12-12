import { describe, expect, it } from 'vitest'
import {
  refuseReference, refusalChip, REFERENCE_MAX_SEC, REFERENCE_REFUSALS, REFERENCE_REFUSAL_TEXT, isReferenceRefusal,
} from '../referenceGate'
import { PICKABLE_SECONDS } from '../durationContract'
import { DEFAULT_REFERENCE_BOUNDS } from '../../editor/referenceCheck'

describe('the reference gate (owner, 12 Dec)', () => {
  it('the limit is Twin\'s longest video, and the old reference bound follows it', () => {
    expect(REFERENCE_MAX_SEC).toBe(Math.max(...PICKABLE_SECONDS))
    expect(DEFAULT_REFERENCE_BOUNDS.maxDurationSec).toBe(REFERENCE_MAX_SEC)
  })
  it('a short English talking head passes', () => {
    expect(refuseReference({ durationSec: 45, language: 'en', words: 120, earlyFit: 'fits', primaryMode: 'talking_head' })).toBeNull()
  })
  it('over 90 seconds is refused; exactly 90 passes', () => {
    expect(refuseReference({ durationSec: 91 })).toBe('too_long')
    expect(refuseReference({ durationSec: 90 })).toBeNull()
  })
  it('skits, product shots, screen recordings and b-roll are refused', () => {
    for (const pm of ['pov_skit', 'product_led', 'screen_software', 'other_unsupported', 'podcast_interview']) {
      expect(refuseReference({ primaryMode: pm })).toBe('not_talking_head')
    }
    expect(refuseReference({ requiresScreenRecording: true })).toBe('not_talking_head')
    expect(refuseReference({ earlyFit: 'does_not_fit' })).toBe('not_talking_head')
    expect(refuseReference({ deepRead: 'not_talking_head' })).toBe('not_talking_head')
  })
  it('not English, and almost no talking, are refused', () => {
    expect(refuseReference({ language: 'hi' })).toBe('not_english')
    expect(refuseReference({ deepRead: 'not_english' })).toBe('not_english')
    expect(refuseReference({ language: 'en-US', words: 5, durationSec: 30 })).toBe('no_speech')
    expect(refuseReference({ words: 25, durationSec: 80 })).toBe('no_speech')
  })
  it('an unknown answer never refuses', () => {
    expect(refuseReference({})).toBeNull()
    expect(refuseReference({ durationSec: null, language: null, words: null, earlyFit: 'unsure', primaryMode: null })).toBeNull()
  })
  it('every refusal has a full screen of copy', () => {
    for (const r of REFERENCE_REFUSALS) {
      const t = REFERENCE_REFUSAL_TEXT[r]
      expect(t.title && t.why && t.cta && t.chip).toBeTruthy()
      expect(t.instead.length).toBeGreaterThan(0)
      expect(isReferenceRefusal(r)).toBe(true)
    }
    expect(isReferenceRefusal('nope')).toBe(false)
  })
  it('the too-long chip shows the real length', () => {
    expect(refusalChip('too_long', 134)).toBe('Over 90 seconds · 2:14')
    expect(refusalChip('private', 134)).toBe("Can't open it")
  })
})
