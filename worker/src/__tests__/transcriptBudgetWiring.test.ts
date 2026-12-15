// THE BUDGET IS THE CEILING ON THE ONLY INPUT MEASURED TO CHANGE QUALITY.
//
// Production: transcript items are 78% substance against 13% for captions, and
// scripts built on transcript-only stores scored 73% grounded / 8% generic
// against 58% / 23% for the same creators' full stores. So how many videos get
// transcribed decides how much of the good material exists at all — and a
// constant nobody passes to the selector is a constant that does nothing.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { transcriptBudgetFor, TRANSCRIPT_BUDGET, FREE_TRANSCRIPT_BUDGET } from '../generated/transcriptSelection.js'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCAN = readFileSync(join(REPO, 'worker/src/jobs/scrapeDna.ts'), 'utf8')

describe('the scan actually passes it', () => {
  it('hands the platform budget to the selector', () => {
    // ⚠️ WITHOUT THIS ARGUMENT THE SELECTOR USES ITS DEFAULT and the whole
    // change is inert — the tenth write-only field in a repo that has now
    // shipped nine.
    expect(SCAN).toMatch(/selectVideosToTranscribe\([\s\S]{0,200}?transcriptBudgetFor\(platform\)\)/)
  })

  it('imports it rather than hard-coding a number', () => {
    // ⚖️ THE CLAIM IS "IMPORTED, NOT HARD-CODED" — not "these two names in this
    // order". Pinning the exact import list made this fail when `scrapePoolFor`
    // joined it, which is a passing test breaking on a change it has no opinion
    // about. Assert what the name is and where it comes from.
    expect(SCAN).toMatch(/import \{[^}]*\btranscriptBudgetFor\b[^}]*\} from '\.\.\/generated\/transcriptSelection\.js'/)
    expect(SCAN).not.toMatch(/transcriptBudgetFor\s*=\s*\d/)
  })
})

describe('the numbers themselves', () => {
  it('free is larger than paid, or the split achieves nothing', () => {
    expect(FREE_TRANSCRIPT_BUDGET).toBeGreaterThan(TRANSCRIPT_BUDGET)
  })

  it('an unknown platform costs the paid budget', () => {
    expect(transcriptBudgetFor('mastodon')).toBe(TRANSCRIPT_BUDGET)
  })
})
