// HER CONTENT GOAL SILENTLY ANSWERED A QUESTION ABOUT HER PRODUCT.
//
// ⚠️⚠️ ONE CAUSE, THREE SYMPTOMS, ALL OBSERVED ON LIVE PRODUCT RUNS.
// `intentQuestionsFor` substitutes `PRODUCT_OBJECTIVE_QUESTION` and
// `PRODUCT_OBJECTIVES` onto the SAME `video_goal` field — deliberately, so that
// nothing downstream learns a second vocabulary. The standing prefill in
// V2Building matched on that field name and therefore could not tell the two
// questions apart:
//
//   1. she never saw the ten commercial objectives at all — the question was
//      answered and removed before it rendered;
//   2. the chip then showed the GENERIC goal label ("Sell something") rather
//      than the objective she would have picked ("Launch it");
//   3. and it carried "From what you told us your content is for" — true about
//      where the value came from, FALSE about the question it was presented as
//      answering.
//
// The audit's "she chose neither" was exactly right: she chose neither the
// generic label nor the objective.
//
// ⚖️ THE FIX IS ONE CONDITION, AND IT DOES NOT TAKE THE AFFORDANCE AWAY. A
// standing content goal still answers the GENERIC question, where it answers the
// question actually asked. What it may no longer do is cross from a standing
// preference into a per-video commercial decision.
import {
    CANONICAL_GOAL_LABELS,
    intentQuestionsFor,
    PRODUCT_OBJECTIVE_QUESTION,
    PRODUCT_OBJECTIVES,
} from '@twinai/shared'
import { describe, expect, it } from 'vitest'

describe('the two questions share a field, which is why this was invisible', () => {
  it('the product objective IS the video_goal field', () => {
    // ⚠️ THE PRECONDITION FOR THE WHOLE DEFECT. If these were separate fields
    // the prefill could never have crossed, and the fix would be unnecessary.
    const product = intentQuestionsFor({ hasReference: true, isProductSubject: true })
      .find((q) => q.field === 'video_goal')
    expect(product).toBeTruthy()
    expect(product!.question).toBe(PRODUCT_OBJECTIVE_QUESTION)
    expect(product!.options).toBe(PRODUCT_OBJECTIVES)
  })

  it('and the generic one carries a different question on the same field', () => {
    // Menu redesign (2026-09-27): the generic goal is no longer asked at all
    // outside the product door, so it cannot be answered by the wrong sheet.
    const generic = intentQuestionsFor({ hasReference: true, isProductSubject: false })
      .find((q) => q.field === 'video_goal')
    expect(generic).toBeUndefined()
  })

  it('the objective labels are NOT the canonical goal labels she was shown', () => {
    // ⚠️ SYMPTOM 2, AS DATA. "Launch it" resolves to `sell`, whose canonical
    // label is "Sell something" — so displaying the canonical label renamed her
    // choice into words that appear nowhere on the product sheet.
    const launch = PRODUCT_OBJECTIVES.find((o) => o.value === 'sell')
    expect(launch!.label).toBe('Launch it')
    expect(CANONICAL_GOAL_LABELS.sell).not.toBe(launch!.label)
  })
})
