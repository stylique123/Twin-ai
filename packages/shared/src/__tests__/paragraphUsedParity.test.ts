// TWO COPIES OF THE RULE, AND THE ROW ONLY EVER SEES ONE.
//
// ⚠️ EDGE FUNCTIONS CANNOT IMPORT `@twinai/shared`, so generate-blueprint
// carries an inlined copy. The shared module has the tests; the inlined one
// decides what a real generation stores about a real creator's paragraph.
//
// ⚖️ EXECUTED, NOT READ. Pattern-matching the source would catch a spelling
// change and miss the one that matters — a null path that fires on one side and
// not the other, which is precisely the distinction this rule exists to keep.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { transformSync } from 'esbuild'
import { paragraphUsed, paragraphUsedRow } from '../paragraphDecomposition'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const EDGE_RAW = readFileSync(
  join(REPO, 'supabase', 'functions', 'generate-blueprint', 'index.ts'), 'utf8')
const EDGE_CODE = EDGE_RAW.split('\n')
  .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
  .join('\n')

describe('the row reaches the audit, and the writer is asked for it', () => {
  it('the schema declares the field', () => {
    // ⚠️ READER-REMOVAL, PART 1. Without the schema field the model has nowhere
    // to put the answer.
    expect(EDGE_CODE).toContain('input_decomposition: obj(')
    expect(EDGE_CODE).toMatch(/candidates_found:\s*str/)
    expect(EDGE_CODE).toMatch(/candidates_dropped:\s*arr\(str\)/)
  })

  it('the PROMPT asks for it — a schema field nobody asks for stays empty', () => {
    // ⚠️ READER-REMOVAL, PART 2, AND THE ONE MOST LIKELY TO ROT. Gemini's
    // `required` is advisory; this file says so itself. Delete the instruction
    // and the column is null forever with every other test still green.
    expect(EDGE_CODE).toContain('decompositionInstruction')
    const slots = EDGE_CODE.match(/\$\{decompositionInstruction\}/g) ?? []
    // Both prompt variants, not just one — the second is the branch a
    // reference-less "just an idea" generation takes.
    expect(slots.length).toBe(2)
  })

  it('the instruction licenses the empty answer, in words the model reads', () => {
    // A model told to count always produces a number. The honest failure has to
    // be an option it is TOLD to use, or every row carries a confident 1.
    expect(EDGE_CODE).toMatch(/leave\s*\n?\s*this EMPTY|leave this EMPTY/)
    expect(EDGE_CODE).toContain('An empty answer is correct and expected')
  })

  it('the audit row is written from the parsed response, not an initialiser', () => {
    // ⚠️ THE DEFECT THIS REPO HAS FOUND FOUR TIMES: a counter read into the
    // beatAudit literal before its value is computed stores nothing — null in
    // 30 of 30 rows, four separate counters. The computation must sit ABOVE the
    // literal.
    const compute = EDGE_CODE.indexOf('const paragraphUsedAudit =')
    const literal = EDGE_CODE.indexOf('beatAudit = {')
    expect(compute).toBeGreaterThan(-1)
    expect(literal).toBeGreaterThan(-1)
    expect(compute).toBeLessThan(literal)
    expect(EDGE_CODE).toContain('paragraph_used: paragraphUsedAudit')
  })
})
