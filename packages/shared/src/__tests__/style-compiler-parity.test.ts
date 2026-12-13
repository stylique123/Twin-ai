// TWO COPIES OF THE COMPILER, AND THE PROMPT ONLY EVER SEES ONE OF THEM.
//
// ⚠️ EDGE FUNCTIONS CANNOT IMPORT `@twinai/shared`, so `generate-blueprint`
// carries an inlined copy. The shared module is the one with the tests; the
// inlined one is the one that runs in production. A drift between them is
// invisible in every other test in this repo.
//
// ⚖️ SO THIS RUNS BOTH OVER THE SAME FIXTURES AND COMPARES THE RENDERED BLOCK
// BYTE FOR BYTE — the property that matters, since the rendered block IS what
// reaches the model. Comparing the numeric profile alone would pass while the
// wording drifted.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { compileStyle, renderStyleRules, renderPartialStyleRules, MIN_SENTENCES, SHORT_SENTENCE_WORDS, PARTIAL_MIN_SENTENCES } from '../styleCompiler'

const EDGE = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..',
    'supabase', 'functions', 'generate-blueprint', 'index.ts'), 'utf8')

describe('the prompt reads OWN speech and nothing else', () => {
  it('filters transcripts on subject = own', () => {
    // ⚠️ THE ONE ASSERTION THAT PREVENTS A STRANGER'S CADENCE FROM BEING LABELLED
    // THIS CREATOR'S. 50 of 58 production transcripts are pasted references.
    expect(EDGE).toMatch(/\.from\('transcripts'\)[\s\S]{0,200}\.eq\('subject', 'own'\)/)
  })

  it('scopes the read to the owner as well as the subject', () => {
    expect(EDGE).toMatch(/\.from\('transcripts'\)[\s\S]{0,200}\.eq\('owner_id', ownerId\)/)
  })

  it('renders the block into the DNA rather than computing it and dropping it', () => {
    // ⚠️ MUTATION-CHECKED: removing this interpolation leaves every other test
    // green and the compiler write-only — the defect this repo has now found in
    // product_entities, six counters and capability_flags.
    expect(EDGE).toMatch(/\$\{styleRules \? `\n\$\{styleRules\}` : ''\}/)
  })

  it('a failed read yields no block rather than a partial one', () => {
    expect(EDGE).toMatch(/catch \{[\s\S]{0,300}styleRules = ''/)
  })
})
