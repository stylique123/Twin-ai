// GENERATED FROM packages/shared/src/script/firstPersonFloor.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck


/**
 * AUDIT WAVE 2.1 — A SCRIPT BUILT FROM THE CREATOR'S OWN EXPERIENCE MUST SAY
 * SO IN THEIR VOICE.
 *
 * ⚠️ MEASURED IN PRODUCTION 2026-09-07, across the 33 generations carrying a
 * `witness_score`:
 *
 *     zero first-person beats ......................... 15  (45%)
 *       of those, the creator's knowledge store EMPTY ... 6
 *       of those, the creator had 8 to 50 rows on file .. 9
 *
 * `witnessScore` has counted this since it shipped and NOTHING HAS EVER READ
 * THE NUMBER — its only consumer is the `beat_audit` counter that stores it.
 * A field written and never read is not a feature; this is the reader.
 *
 * ⚖️ THE SIX EMPTY-STORE SCRIPTS ARE NOT FAILURES AND MUST NEVER BE FLAGGED.
 * `witnessScore`'s own header says it: an empty knowledge store cannot
 * manufacture a story that never happened, and a script that does not pretend
 * otherwise is the correct output. So this floor fires ONLY when the creator
 * actually supplied material. Absence of supply is not a defect.
 *
 * ⚠️ AND ALL NINE REAL CASES ARE ONE SHAPE, WHICH IS WHAT MAKES THE REPAIR
 * SAFE. Of the 9, the creator's material reached the script in 9 — 34 of their
 * 46 beats (74%) carry `substance: 'creator_knowledge'` — and the material
 * never reached the script in ZERO. Nothing here has to invent an experience.
 * The creator's own material is already in the beat; it is simply written as
 * general advice instead of as something that happened to them. Restoring the
 * attribution is not manufacturing testimony.
 *
 * ⚖️ A FLOOR, NOT A QUOTA. One beat is enough to clear it. Demanding a
 * proportion would be a threshold nobody measured — the exact shape of "a
 * constraint that has only ever seen the population it was written for".
 */

/** ⚠️ THE SAME MARKER LIST `witnessScore` USES, and it must stay that way: two
 *  spellings of "is this in their voice" would let a beat clear the floor while
 *  still scoring zero on the counter that reported the problem. */
export const FIRST_PERSON_MARKER = /\b(?:i|i'm|i've|i'd|i'll|me|my|mine|we|we're|we've|our|ours)\b/i

export interface FirstPersonFailure {
  index: number
  line: string
  repair: string
}

/**
 * @param script    the declared beats
 * @param suppliedRows how many rows the creator actually supplied. ZERO means
 *   there was nothing to speak from, and this returns no failures.
 */
export function firstPersonFailures(
  script: readonly { section?: unknown; line?: unknown; substance?: unknown }[] | null | undefined,
  suppliedRows: number,
): Array<{ index: number; line: string; repair: string }> {
  const beats = Array.isArray(script) ? script : []
  // ⚠️ THE SUPPLY CHECK PRECEDES EVERYTHING. A creator with an empty store gets
  // no flag, because zero witness is the honest output for them.
  if (!(suppliedRows > 0)) return []
  const lineOf = (b: { line?: unknown }): string => (typeof b?.line === 'string' ? b.line : '')
  // ⚠️⚠️ THE HOOK DOES NOT COUNT. MEASURED 2026-09-07 over the 33 stored
  // production scripts: FIVE have a first-person hook, a second-person middle
  // and text in that middle — the creator says "I" in the first line and never
  // again, and the old whole-script floor was cleared by that one word.
  // A floor cleared by the hook cannot see the body it exists to protect.
  //
  // ⚖️ STILL A FLOOR, NOT A QUOTA: one first-person MIDDLE beat clears it.
  const isOpeningHook = (b: { section?: unknown }): boolean => {
    const sec = String(b?.section ?? '').toLowerCase()
    return sec.includes('hook') && !sec.includes('re-hook')
      && !sec.includes('rehook') && !sec.includes('re hook')
  }
  const middle = beats.filter((b) => {
    const sec = String((b as { section?: unknown })?.section ?? '').toLowerCase()
    return !isOpeningHook(b as { section?: unknown })
      && !sec.includes('call to action') && !sec.includes('cta') && !sec.includes('payoff')
  })
  if (middle.some((b) => FIRST_PERSON_MARKER.test(lineOf(b)))) return []
  // ⚠️ A SCRIPT WITH NO MIDDLE TEXT IS A DIFFERENT DEFECT — ten of the 33 emit
  // a fully-labelled middle in which no beat carries a line. Silent on purpose.
  if (middle.every((b) => lineOf(b).trim() === '')) return []
  // ⚠️ ONLY A `creator_knowledge` BEAT MAY BE REWRITTEN, AND ONLY A MIDDLE ONE.
  // Putting a reference's fact into the creator's mouth would manufacture the
  // testimony this refuses to manufacture; repairing the HOOK would clear a
  // floor that no longer looks at the hook.
  const i = beats.findIndex((b) => b?.substance === 'creator_knowledge'
    && lineOf(b).trim() !== '' && middle.includes(b))
  if (i < 0) return []
  return [{
    index: i,
    line: lineOf(beats[i]),
    repair: 'This line uses something the creator told us about their own experience,'
      + ' but says it as general advice, so nobody speaks as themselves after the hook.'
      + ' Rewrite this one line so they say it happened to them — "I", "we", "my", "our".'
      + ' Change only who is speaking. Do not add a detail, a number, or an event'
      + ' that is not already in the line.',
  }]
}
