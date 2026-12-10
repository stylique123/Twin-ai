// D1: the onboarding "content goals" question is a real DEFAULT for the
// remix screen's per-video goal chip, not a duplicate of it. The server side
// of this precedence (`theStandingAnswersReachTheWriter.test.ts`) already
// pins that the per-video answer wins and the standing one only fills
// silence; this file pins the UX half — that the standing answer is offered
// as a starting point on screen, not thrown away and re-asked from blank.
import { describe, expect, it } from 'vitest'
import {
    BRIEF_GOALS,
    CANONICAL_GOAL_LABELS,
    defaultVideoGoalFromContentGoals,
    INTENT_QUESTIONS,
    VIDEO_GOALS,
} from '../index'

describe('defaultVideoGoalFromContentGoals', () => {

  // ⚖️ THE FIRST IN STORED ORDER, NEVER A BLEND — same rule the server's
  // `standingGoalDirectiveInline` uses for this same stored list, so the
  // suggestion on screen agrees with what would silently back the writer up
  // if the creator left the chip untouched.
  it('takes the first recognised goal, not a blend of two', () => {
    expect(defaultVideoGoalFromContentGoals(['authority', 'sell'])).toBe('authority')
  });

  it('every value in the onboarding vocabulary maps to something offered on screen', () => {
    const offered = new Set(
      INTENT_QUESTIONS.find((q) => q.field === 'video_goal')!.options.map((o) => o.value))
    for (const g of BRIEF_GOALS) {
      const mapped = defaultVideoGoalFromContentGoals([g])
      expect(mapped, g).not.toBeNull()
      expect(VIDEO_GOALS as readonly string[], g).toContain(mapped)
      // ⚠️ REVERSED, AND THE OLD EXPECTATION WAS RECORDING A DOWNGRADE. This
      // used to assert `personal_brand` → `authority`, because `personal_brand`
      // has no top-level chip and pre-SELECTING a chip that does not exist made
      // no sense. But the pre-selected chip is SENT: mapping it onto `authority`
      // rewrote the creator's standing goal on its way to the writer, so they
      // received the authority directive instead of the personal-brand one that
      // the server's `standingGoalDirectiveInline` would have given them had the
      // chip been left blank. Pre-filling a field must not change its value.
      //
      // ⚖️ THE GOAL IS NOW DISPLAYED RATHER THAN PRE-SELECTED, which is what
      // makes the identity mapping possible: a displayed value only has to be
      // NAMEABLE, not tappable. Every standing goal maps to itself.
      expect(mapped).toBe(g)
      // ⚖️ SO THE CHIP LIST IS NO LONGER THE CONSTRAINT — the label set is.
      // `personal_brand` is displayable and is deliberately not offered as a
      // chip; tapping "Change" hands the creator the options that ARE choices.
      expect(CANONICAL_GOAL_LABELS[mapped!], g).toBeTruthy()
      if (g !== 'personal_brand') expect(offered, g).toContain(mapped)
    }
  });

  it('nothing stored suggests nothing', () => {
    expect(defaultVideoGoalFromContentGoals(null)).toBeNull()
    expect(defaultVideoGoalFromContentGoals(undefined)).toBeNull()
    expect(defaultVideoGoalFromContentGoals([])).toBeNull()
  });

  it('an unrecognised or non-string entry is skipped, not thrown', () => {
    expect(defaultVideoGoalFromContentGoals(['not_a_real_goal', 'leads'] as string[])).toBe('leads')
  });
})
