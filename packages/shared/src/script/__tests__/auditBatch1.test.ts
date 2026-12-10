// Audit 2026-09-29, batch 1: the confirmed-working list stays working, and the
// two leaks closed here stay closed.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { rewriteIsSafe } from '../privacyGuard.js'

const read = (p: string) => readFileSync(new URL(`../../../../../${p}`, import.meta.url), 'utf8')
const AUDIENCE = read('worker/src/nicheBrain/audience.ts')
const RESULT = read('apps/web/src/pages/Result.tsx')
const EDGE = read('supabase/functions/generate-blueprint/index.ts')

describe('#1 a test-viewer rewrite may only say what the checked script said', () => {
  const allowedText = 'I roast every batch by hand. Our house blend sells out on Saturdays.'
  const excludedTexts = ['The police came to the stall.', 'Her cups score above 80.']
  it('keeps a plain rewrite', () => {
    expect(rewriteIsSafe('Every batch is roasted by hand, and Saturdays sell out.', { allowedText, excludedTexts })).toBe(true)
  })
  it('refuses a private term, a private fact, or a new number', () => {
    expect(rewriteIsSafe('Even after the police came, I kept roasting.', { allowedText, excludedTexts })).toBe(false)
    expect(rewriteIsSafe('These cups score above eighty.', { allowedText, excludedTexts })).toBe(false)
    expect(rewriteIsSafe('I roast in two-pound batches.', { allowedText, excludedTexts })).toBe(false)
  })
  it('the viewers no longer write lines: a revision is the writer\'s, through the writer\'s own final check, before anything is written back', () => {
    // Test viewers v2 (owner 10 Dec): the old free rewrite (and its rewriteIsSafe-only guard) is gone.
    const CROWD = read('worker/src/nicheBrain/crowd.ts')
    expect(AUDIENCE).not.toMatch(/const fresh = drafted\.filter\(safe\)/)
    expect(CROWD.indexOf('runFinalChain(raw.script')).toBeGreaterThan(-1)
    expect(CROWD.indexOf('runFinalChain(raw.script')).toBeLessThan(CROWD.indexOf("why: 'kept', votes"))
    // Her own answers to the panel's questions are still held to rewriteIsSafe.
    expect(AUDIENCE).toMatch(/rewriteIsSafe\(drafted\.lines\[i\], \{ allowedText, excludedTexts: privateFacts \}\)/)
  })
})

describe('confirmed working, must not regress', () => {
  it('an unsupported beat is dropped and disclosed, not invented', () => {
    expect(RESULT).toMatch(/dropped-beats-line/)
    expect(EDGE).toMatch(/dropped_beats/)
  })
  it('a short runtime is disclosed rather than padded', () => {
    expect(RESULT).toMatch(/shortfall-line/)
  })
  it('the hooks are rebuilt through the writer\'s gate, never swapped in by the viewers', () => {
    // Test viewers v2 (owner 10 Dec): swapping line 1 for the top-scored hook retold line 2 in 34 of 34 scripts.
    expect(AUDIENCE).not.toMatch(/openingWithHook|defaultHookAfterTest\(ordered/)
    expect(read('worker/src/jobs/inventionRecheck.ts')).toContain('const hooks = buildHooks(fc.plan, fc.items, hooksIn, fc.ckOpts, { opening }) as string[]')
  })
  it('"why it works" shows the real test number', () => {
    expect(RESULT).toMatch(/whyItWorksFromTest\(/)
  })
  it('the privacy guard and line sources still run before the script is stored', () => {
    const insert = EDGE.indexOf(".from('generations')\n      .insert({")
    expect(EDGE.indexOf('guardScript(bp.script')).toBeLessThan(insert)
    expect(EDGE.indexOf('traceLines(bp.script')).toBeLessThan(insert)
  })
})
