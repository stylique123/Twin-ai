import { describe, expect, it } from 'vitest'
import { CTA_MECHANISMS } from '../cta'
import { CTA_TYPE_MECHANISM, MECHANISM_JOB, ctaJobOf, ctaMechanismOf } from '../ctaVocab'

// Kept in step with worker/src/learning/deepReadParse.ts CTA_TYPES.
const CORPUS_CTA_TYPES = ['follow', 'comment', 'link_or_dm', 'buy', 'save_or_share', 'watch_next', 'none']

describe('CTA vocab map (B4)', () => {
  it('maps every corpus cta_type and every mechanism', () => {
    expect(Object.keys(CTA_TYPE_MECHANISM).sort()).toEqual([...CORPUS_CTA_TYPES].sort())
    expect(Object.keys(MECHANISM_JOB).sort()).toEqual([...CTA_MECHANISMS].sort())
  })
  it('reads a playbook cta_type as a mechanism and a writer job', () => {
    expect(ctaMechanismOf('link_or_dm')).toBe('link')
    expect(ctaJobOf('buy')).toBe('shop')
    expect(ctaJobOf('none')).toBeNull()
    expect(ctaJobOf(undefined)).toBeNull()
  })
})
