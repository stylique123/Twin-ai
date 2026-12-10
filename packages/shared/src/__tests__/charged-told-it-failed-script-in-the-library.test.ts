// THE WORST OF THE THREE OUTCOMES, AND THE ONE-SHOT LOOKUP THAT CAUSED IT.
//
// ⚠️ MEASURED IN PRODUCTION 2026-09-02, from `credit_events` and `generations`:
//
//     13:52:30  charged  -10
//     13:54:46  REFUNDED +10   ← first attempt failed and was refunded correctly
//     13:55:33  charged  -10   ← retry
//     13:58:08  generation 4d9c4c0b written — real script, reference_analysis.mode "real"
//
// The retry SUCCEEDED. The creator was shown "We hit a snag", was charged, and
// the script was sitting in their Library. Worse than a clean failure with a
// refund, and worse than a slow success — they had no reason to go looking for
// a thing they had just been told did not exist.
//
// ⚖️ THE CAUSE IS A RACE, NOT A MISSING FEATURE. The post-failure lookup already
// existed; it fired ONCE, the instant the request died — which is exactly when
// the server is most likely to still be finishing. A fetch dying around 13:57:50
// got its one lookup ~18 seconds before the row existed.
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
    creatorFacingMessage,
    GENERIC_BUILD_FAILURE,
    isAuthoredForCreators,
} from '../creatorFacingError'
import { REFERENCE_UNREAD_TEXT } from '../referenceAnalysis'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '../../../..')

describe('a creator never reads the library\'s own words', () => {
  it('the supabase-js message collapses to a written sentence', () => {
    // The exact string a real creator saw on the build screen.
    const shown = creatorFacingMessage(new Error('Edge Function returned a non-2xx status code'))
    expect(shown).toBe(GENERIC_BUILD_FAILURE)
    expect(shown).not.toMatch(/Edge Function|non-2xx|status code/)
  })

  it('an authored sentence passes through unchanged', () => {
    for (const text of Object.values(REFERENCE_UNREAD_TEXT)) {
      expect(creatorFacingMessage(new Error(text))).toBe(text)
      expect(isAuthoredForCreators(text)).toBe(true)
    }
  })

  it('it is an ALLOWLIST, so an unknown message fails CLOSED', () => {
    // ⚖️ THE DIRECTION IS THE POINT. A denylist of technical phrases is a guess
    // about every library we have not upgraded yet, and the first unrecognised
    // string goes straight to the screen.
    for (const junk of [
      'TypeError: Failed to fetch', 'ECONNRESET', 'FunctionsHttpError',
      'column "x" does not exist', '{"code":500}', 'RESOURCE_EXHAUSTED',
    ]) {
      expect(creatorFacingMessage(new Error(junk))).toBe(GENERIC_BUILD_FAILURE)
    }
  })

  it('a thrown non-Error never becomes the text "undefined"', () => {
    // THE NULL CHECK PRECEDES THE COERCION. All of these are really thrown.
    for (const thrown of [undefined, null, 42, {}, [], '']) {
      const shown = creatorFacingMessage(thrown)
      expect(shown).toBe(GENERIC_BUILD_FAILURE)
      expect(shown).not.toMatch(/undefined|null|\[object/)
    }
  })

  it('the sentence promises only what is known to be true', () => {
    // It does not say "try again" — the same input may fail the same way — and
    // it does not blame the creator's link. It says the thing they care about.
    expect(GENERIC_BUILD_FAILURE).toMatch(/not been charged/i)
    expect(GENERIC_BUILD_FAILURE).not.toMatch(/try again|your link|your video/i)
  })
})
