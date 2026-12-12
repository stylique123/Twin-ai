// THE QUESTION RENDERED BEFORE THE OBJECTIVE, SO IT COULD NOT BE ABOUT IT.
//
// ⚠️ `assessReadiness` chooses the `claims` wording from `input.objective`:
//
//     if (field !== 'claims') return ASK[field] || null
//     return objectiveQuestion(input.objective, offerFormOf(input.offerEntityType))
//       ?? claimsQuestionFor(input.offer ?? input.offerNameForWording)
//
// V2Building sources that objective from `answersRef.current.video_goal`. The
// effect that does so runs ONLY inside this gate:
//
//     if (!askQuestions && !(intentAnswered && Object.keys(answersRef.current).length))
//
// ⚠️⚠️ SO BOTH ARMS YIELD THE GENERIC WORDING. `intentAnswered` false is the
// only way in, and it means `video_goal` is empty — the objective is absent BY
// THE VERY CONDITION that lets the wording be chosen. When it IS answered the
// block is skipped and no readiness question is computed at all. The ten
// objective-keyed wordings were unreachable on every first build in the
// product door: built correctly, selected by an input nothing could supply.
//
// ⚖️ THE FIX RE-DERIVES AT RENDER, from the chip the creator just tapped. The
// chips render above this question on the same card, so the sentence becomes
// the objective's own in front of her.
//
// ⚖️ EXECUTED, NOT READ. The expression lives inside a React component, so it
// is lifted into a function and RUN against the real shared helpers. A grep
// could not tell "reads the live answer" from "reads the frozen one".
import {
    OBJECTIVE_QUESTIONS,
    assessReadiness,
    objectiveQuestion
} from '@twinai/shared'
import { describe, expect, it } from 'vitest'


// ── PART 1: THE DEFECT, AS BEHAVIOUR ─────────────────────────────────────
//
// These execute the real `assessReadiness`. They prove the objective is what
// selects the wording, so an absent objective is not a cosmetic miss — it is
// the difference between ten questions and one.
describe('the objective is what makes the claims question specific', () => {
  const base = {
    goal: 'SELL', offer: null, angle: 'a', relationship: 'OWN_PRODUCT',
    cta: 'buy', audience: 'makers', promoting: true,
  } as unknown as Parameters<typeof assessReadiness>[0]

  const claimsQuestionOf = (extra: Record<string, unknown>): string | null => {
    const v = assessReadiness({ ...base, ...extra } as typeof base)
    const f = v.fields.find((x) => x.field === 'claims')
    return f?.question ?? null
  }

  it('without an objective it is the generic sentence — the pre-fix state', () => {
    const q = claimsQuestionOf({ objective: null, claims: null })
    // Whatever the generic wording is, it is NOT one of the ten.
    const ten = Object.values(OBJECTIVE_QUESTIONS).map((o) => o?.question)
    expect(q, 'claims was not asked at all; the fixture no longer exercises it').toBeTruthy()
    expect(ten).not.toContain(q)
  })

  it('with an objective it is that objective’s own sentence', () => {
    const goals = Object.keys(OBJECTIVE_QUESTIONS)
    expect(goals.length, 'no objectives to test').toBeGreaterThan(0)
    for (const g of goals) {
      const q = claimsQuestionOf({ objective: g, claims: null })
      expect(q, `objective ${g} did not reach the wording`).toBe(objectiveQuestion(g, null))
    }
  })

  it('the ten sentences are distinct, so the objective actually changes the ask', () => {
    const qs = Object.keys(OBJECTIVE_QUESTIONS).map((g) => objectiveQuestion(g, null))
    expect(new Set(qs).size).toBe(qs.length)
  })
})
