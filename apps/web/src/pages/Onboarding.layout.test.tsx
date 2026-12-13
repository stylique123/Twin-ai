// @vitest-environment jsdom
//
// THE LAYOUT CLAIMS, ASSERTED WHERE THEY ARE ASSERTABLE.
//
// ⚠️ THESE ARE NOT STYLE PREFERENCES. Each one is a reported failure: a
// selected chip nobody could see, a chip grid that reflowed under long labels,
// a "pick up to two" printed under the options it limits, and a skip target
// too small to hit. jsdom cannot measure pixels, but it can hold the class
// contract that produces them — which is what silently regresses.
import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ProfileQuestion } from './Onboarding'
import { emptyProfileAnswers, type OnboardingDraft } from '../lib/onboardingDraft'

const draftOf = (patch: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  version: 3, userId: 'u1', voiceId: null, platform: 'instagram', handle: 'h',
  profile: null, audience: '', product: '', goal: '', workKind: null,
  ...emptyProfileAnswers(),
  workKindOther: null, forbiddenClaims: null, q4: null, ownsEntity: null,
  offerFromCreator: false, canRecordScreen: null, canFilmObjects: null,
  ...patch,
} as OnboardingDraft)

const show = (id: 'whoYouAre' | 'contentGoals', patch: Partial<OnboardingDraft> = {}) =>
  render(<ProfileQuestion id={id} draft={draftOf(patch)} onDraftChange={() => {}} />)

afterEach(() => cleanup())

describe('selected is a fill, not an outline', () => {
  // ⚠️ THE REPORTED FAILURE: a thin low-contrast outline on a near-black
  // background. A creator could not tell what they had picked.
  it('the chosen chip inverts — solid fill, dark text', () => {
    show('whoYouAre', { audienceSeg: 'founders' })
    const chosen = screen.getByText('Founders / business owners').closest('button')!
    expect(chosen.className).toContain('bg-coral')
    expect(chosen.className).toContain('text-ink')
    expect(chosen.className).not.toContain('bg-coral/15')
  })

  it('and an unchosen chip does not', () => {
    show('whoYouAre', { audienceSeg: 'founders' })
    const other = screen.getByText('Other creators').closest('button')!
    expect(other.className).not.toContain('bg-coral')
  })

  // MUTATION GUARD: the state must be exposed to assistive tech too, not only
  // painted. A fill nobody can query is a fill a screen reader cannot report.
  it('reports the selection as pressed', () => {
    show('whoYouAre', { audienceSeg: 'founders' })
    expect(screen.getByText('Founders / business owners').closest('button')!
      .getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Other creators').closest('button')!
      .getAttribute('aria-pressed')).toBe('false')
  })
})

describe('the chip grid is fixed, and cells do not grow', () => {
  it('is two columns on a phone and three on a desktop', () => {
    show('whoYouAre')
    const grid = screen.getByText('Other creators').closest('div')!
    expect(grid.className).toContain('grid-cols-2')
    expect(grid.className).toContain('sm:grid-cols-3')
    // The wrapping flex row this replaced produced the ragged, reflowing edge.
    expect(grid.className).not.toContain('flex-wrap')
  })

  it('every chip is the same height and at least a fingertip tall', () => {
    show('whoYouAre')
    for (const label of ['Other creators', 'Founders / business owners']) {
      expect(screen.getByText(label).closest('button')!.className)
        .toContain('min-h-[44px]')
    }
  })

  // ⚠️ A LONG LABEL MUST TRUNCATE RATHER THAN RESHAPE THE GRID — the failure
  // that made the whole grid jump when one value's wording grew.
  it('truncates a long label instead of reflowing the row', () => {
    show('whoYouAre')
    expect(screen.getByText('Founders / business owners').className).toContain('truncate')
  })
})

// ⚠️⚠️ "A LIMIT IS AN INSTRUCTION, NOT A CORRECTION" LIVED HERE AND ITS SUBJECT
// IS GONE. It guarded the "Pick up to two" hint above the seven content-goal
// chips, and it was right about hint placement. The question itself is deleted:
// it was the THIRD asking of the same thing in one flow, and the creator's own
// CTAs answer it (see the-cta-already-said-what-the-videos-are-for).
//
// ⚖️ THE TESTS GO WITH THE FEATURE RATHER THAN BEING RE-POINTED AT SOMETHING
// ELSE. `contentGoals` was the only capped multi-select in onboarding, so there
// is nothing left for the rule to be true ABOUT. Re-aiming it at an unrelated
// question would be a guard that looks alive and measures nothing — and if a
// capped chooser is ever added, this comment is the record of what to restore.

