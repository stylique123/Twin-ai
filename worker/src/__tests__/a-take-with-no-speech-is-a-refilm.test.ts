// 11 Dec 2026 ("Cut"): prod's 30 Sep take was black and silent — its whole
// transcript was one "[silence]" token. Today's compiler would still turn that
// into a ~1.6 s near-empty "finished" video. The directing stage now stops it
// first, before any paid call, with a code the creator can act on.
import { describe, it, expect } from 'vitest'
import { countSpokenWords, MIN_SPOKEN_WORDS } from '../jobs/spokenWords.js'
import { explainFailure } from '../jobs/failureExplain.js'
import { explainFailure as sharedExplain } from '../../../packages/shared/src/editor/failureExplain.js'

const w = (...texts: string[]) => ({ words: texts.map((text) => ({ text })) })

describe('a take with no speech is a re-film, not a 1.6 s video', () => {
  it('the prod 30 Sep transcript counts as zero spoken words', () => {
    expect(countSpokenWords(w('[silence]'))).toBe(0)
  })
  it('placeholders and punctuation do not count; real words and numbers do', () => {
    expect(countSpokenWords(w('(music)', '...', '-', 'Hi', '25mph', 'okay?'))).toBe(3)
  })
  it('a missing or malformed component counts as zero', () => {
    expect(countSpokenWords(null)).toBe(0)
    expect(countSpokenWords({ words: 'nope' })).toBe(0)
  })
  it('a short real sentence clears the bar', () => {
    expect(countSpokenWords(w('I', 'bring', 'these', 'five', 'craft'))).toBeGreaterThanOrEqual(MIN_SPOKEN_WORDS)
  })
  it('both explain copies tell her to film again, and a Director timeout is worth a retry', () => {
    for (const ex of [explainFailure, sharedExplain]) {
      const e = ex('edit_no_speech')
      expect(e.failureClass).toBe('refilm')
      expect(e.message).toMatch(/could not hear you/)
      expect(ex('director_provider_timeout').failureClass).toBe('retry_helps')
    }
  })
})
