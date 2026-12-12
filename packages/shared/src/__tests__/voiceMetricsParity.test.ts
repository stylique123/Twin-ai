// THE PACKAGING MEASUREMENT EXISTS IN TWO PLACES AND MUST AGREE.
//
// `voiceMetrics` here and `measurePackaging` in the worker (which computes it at
// scan time, the only place the titles exist). The edge renders what was stored
// with `voiceMetricsPromptLine` itself, imported from the generated _shared copy
// (one copy since the clean-up of 10 Dec; it used to be an inline mirror).
//
// ⚠️ WHAT DRIFT COSTS. If the worker's thresholds diverge from shared's, a
// creator is measured by one rule and instructed by another. If the edge's
// `PACK_NEVER` creeps from 8 to 20, "they NEVER open with a question" starts
// being said about someone who does it a fifth of the time — a fabricated habit,
// which is the same class of error as a fabricated opinion.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { voiceMetrics, voiceMetricsPromptLine } from '../voiceMetrics'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const WORKER = readFileSync(join(REPO, 'worker/src/jobs/scrapeDna.ts'), 'utf8')
const EDGE = readFileSync(join(REPO, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')
const SHARED = readFileSync(join(REPO, 'packages/shared/src/voiceMetrics.ts'), 'utf8')

function lift(src: string, name: string, where: string): string {
  const m = src.match(new RegExp(`const ${name} =\\s*\\n?\\s*(.+)$`, 'm'))
  if (!m) throw new Error(`could not lift ${name} from ${where} — fix the marker, do not inline the text`)
  return m[1].trim()
}

describe('the worker measures what shared defines', () => {
  for (const name of ['QUESTION', 'NUMBER', 'FIRST_PERSON', 'SECOND_PERSON', 'SHOUT', 'IMPERATIVE']) {
    it(`${name} is character-identical`, () => {
      expect(lift(WORKER, name, 'the worker')).toBe(lift(SHARED, name, 'shared'))
    })
  }

  it('both exclude articles from the signature opener', () => {
    // "the" led 3 of 10 real titles and was reported as a style. It is grammar.
    expect(WORKER).toMatch(/ARTICLES = new Set\(\['the', 'a', 'an'\]\)/)
    expect(SHARED).toMatch(/ARTICLES = new Set\(\['the', 'a', 'an'\]\)/)
  })

  it('both use the same noise floor for a signature opener', () => {
    // Two occurrences in fifty is a coincidence, not a habit.
    for (const [src, where] of [[WORKER, 'worker'], [SHARED, 'shared']] as const) {
      expect(src, where).toMatch(/best < Math\.max\(3, n \* 0\.1\)/)
    }
  })
})

describe('the edge instructs with the shared function itself', () => {
  it('imports voiceMetricsPromptLine from the generated copy and keeps no thresholds of its own', () => {
    expect(EDGE).toContain("import { voiceMetricsPromptLine, type VoiceMetrics } from '../_shared/voiceMetrics.ts'")
    expect(EDGE).not.toMatch(/const PACK_(?:NEVER|ALWAYS)\b/)
    expect(EDGE).not.toContain('function packagingPromptLine')
  })

  it('refuses to instruct below the sample floor, and keeps the caveat', () => {
    expect(SHARED).toMatch(/minSample = 20/)
    expect(SHARED).toMatch(/NOT rules about body prose/)
  })

  it('reads the STORED JSON safely: a partial or empty record adds nothing it cannot back', () => {
    expect(voiceMetricsPromptLine(null)).toBe('')
    expect(voiceMetricsPromptLine({ sampled: 30 })).toBe('')
    const line = voiceMetricsPromptLine({ sampled: 30, questionOpenRate: 5 })
    expect(line).toMatch(/almost NEVER package a video as a question \(5% of 30\)/)
    expect(line).not.toMatch(/median packaging length/)
  })
})

describe('the chain is actually connected', () => {
  it('the worker stores what it measured, without clobbering the DNA blob', () => {
    expect(WORKER).toMatch(/const packaging = measurePackaging\(/)
    // ⚖️ MERGED, NOT REPLACED — overwriting `profile` would lose the synthesis.
    // Written as "spread, then packaging somewhere after it" rather than as the
    // exact literal: this assertion pinned the whole expression, so ADDING a
    // second measurement beside packaging failed a test about not clobbering
    // anything, while genuinely clobbering nothing. A guard that fires on
    // correct changes gets relaxed by whoever is in a hurry, which is how it
    // stops guarding the thing it was written for.
    // Learning loops L3 (10 Dec): a monthly re-scan spreads `savedProfile`, which
    // is the synthesis unless `keep_profile` keeps her existing one. Still a
    // spread, still packaging beside it.
    expect(WORKER).toMatch(/profile: \{ \.\.\.(?:\(profile as Record<string, unknown>\)|savedProfile),[^}]*\bpackaging\b/)
    expect(WORKER).toMatch(/let savedProfile: Record<string, unknown> = profile as Record<string, unknown>/)
  })

  it('the edge reads it and puts it in the prompt', () => {
    // A block computed and never interpolated is the defect this whole file
    // exists to prevent, one level down.
    expect(EDGE).toMatch(/const packagingBlock = voiceMetricsPromptLine\(/)
    expect(EDGE).toMatch(/\$\{evidenceBlock\}\$\{packagingBlock\}/)
  })

  it('shared still produces every field its prompt line reads', () => {
    // The contract between the two ends of the chain: field names.
    const m = voiceMetrics(['Is this real?', 'Stop doing this', 'The best phone', 'I bought one'])
    for (const k of ['sampled', 'questionOpenRate', 'medianWords', 'numberRate',
      'firstPersonRate', 'secondPersonRate', 'shoutRate', 'emojiRate',
      'imperativeOpenRate', 'topOpener']) {
      expect(m, `missing ${k}`).toHaveProperty(k)
      expect(SHARED, `the prompt line never reads ${k}`).toMatch(new RegExp(`p\\.${k}`))
    }
  })
})
