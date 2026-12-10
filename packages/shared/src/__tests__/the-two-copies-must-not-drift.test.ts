import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { findComparativeClaims, unsupportedComparatives } from '../comparativeClaim'

// ONE COPY (clean-up, 10 Dec). The comparative vocabulary used to live twice,
// here and as CMP_* regexes inlined in generate-blueprint, held together by this
// test. The edge now imports `unsupportedComparatives` from the generated
// _shared copy, so there is nothing left to drift. This file pins that.
const edge = readFileSync(
  fileURLToPath(new URL('../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url)),
  'utf8',
)

const N1 = 'A thirty-dollar hand-poured candle with a wooden wick lasts six times longer than standard box store alternatives. That makes it half the price per burn hour.'

describe('one copy: the edge runs the shared vocabulary', () => {
  it('the edge imports it from the generated copy and keeps no regexes of its own', () => {
    expect(edge).toContain("import { unsupportedComparatives } from '../_shared/comparativeClaim.ts'")
    expect(edge).not.toMatch(/\bCMP_(?:NUMBER_WORD|MAGNITUDE|COMPARATIVE)\b/)
  })

  // ⚠️⚠️ THE CASE THE WHOLE THING EXISTS FOR.
  it('catches N1', () => {
    expect(findComparativeClaims([{ line: N1 }])).toHaveLength(1)
  })

  const CAUGHT = [
    'lasts six times longer than the alternatives',
    'it lasts 6x longer than store bought',
    'twice as long as a supermarket candle',
    'half the price per burn hour',
    'lasts 40 hours',
    'it burns cleaner than store bought candles',
    'better than anything you will find in a shop',
    'compared to the big brands, this is different',
    'the longest-lasting candle I make',
  ]
  const LEFT_ALONE = [
    'a long burning soy candle poured by hand',
    'I kept pouring until the scent held',
    'these are made in small batches in my kitchen',
    'the scent fills the room and it feels like a sanctuary',
  ]

  for (const line of CAUGHT) {
    it(`catches: ${line}`, () => {
      expect(findComparativeClaims([{ line }])).toHaveLength(1)
    })
  }

  for (const line of LEFT_ALONE) {
    it(`leaves alone: ${line}`, () => {
      expect(findComparativeClaims([{ line }])).toEqual([])
    })
  }
})

describe('the wiring, asserted against the shipped source', () => {
  it('comparative failures are merged into entFails, not run as a parallel mechanism', () => {
    expect(edge).toMatch(/\.\.\.entitlementFailures\(declared, entitlementEvidence\),\s*\n\s*\.\.\.comparativeFailures\(/)
  })

  // ⚠️ A REPAIR NOBODY RE-CHECKED IS THE TRUST WE JUST WITHDREW. The re-check
  // after the repair call must include the comparative pass too, or a rewritten
  // line could reintroduce the claim and ship.
  it('the post-repair re-check includes the comparative pass', () => {
    // ⚠️ THIS USED TO SLICE A FIXED 400 CHARACTERS BACK FROM `entitlement_repair`
    // and broke the moment another check was merged into the same re-check array
    // (`platformCtaFailuresInline` pushed `comparativeFailures(` out of the
    // window). A byte distance was never the property worth holding — being
    // inside the re-check's `entFails = [ ... ]` is.
    //
    // ⚖️ AND THIS ASSERTS MORE, NOT LESS: the block is bounded by its own
    // opening `entFails = [`, so a `comparativeFailures(` sitting anywhere else
    // in the file no longer satisfies it, and nothing between the two can hide
    // the call. Widening the window would have been the weaker fix.
    const at = edge.indexOf('entitlement_repair')
    expect(at).toBeGreaterThan(-1)
    const opened = edge.lastIndexOf('entFails = [', at)
    expect(opened, 'the re-check must build entFails as one array').toBeGreaterThan(-1)
    const reCheck = edge.slice(opened, at)
    expect(reCheck).toContain('comparativeFailures(')
  })

  it('the counter is emitted so zero and absent are distinguishable', () => {
    expect(edge).toContain('comparative_claim_gaps:')
  })

  // ⚖️ IT MUST NOT FIRE WHEN THE PRODUCT RECORD HAS FACTS — that is the figure
  // check's job, and two instruments answering one question is how a guard
  // becomes noise.
  it('only fires on a commercial creator with an empty product record', () => {
    expect(edge).toContain('unsupportedComparatives({ script: beats as Array<{ line?: unknown }>, commercial, productFactCount })')
    const script = [{ line: N1 }]
    expect(unsupportedComparatives({ script, commercial: true, productFactCount: 0 })).toHaveLength(1)
    expect(unsupportedComparatives({ script, commercial: true, productFactCount: 1 })).toEqual([])
    expect(unsupportedComparatives({ script, commercial: false, productFactCount: 0 })).toEqual([])
  })
})
