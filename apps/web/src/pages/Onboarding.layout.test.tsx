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
import { ProfileQuestion, AnswerSummary } from './Onboarding'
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
    show('whoYouAre', { audienceFace: 'buyers' })
    const chosen = screen.getByText('People who buy from me').closest('button')!
    expect(chosen.className).toContain('bg-coral')
    expect(chosen.className).toContain('text-ink')
    expect(chosen.className).not.toContain('bg-coral/15')
  })

  it('and an unchosen chip does not', () => {
    show('whoYouAre', { audienceFace: 'buyers' })
    const other = screen.getByText('People learning to do it').closest('button')!
    expect(other.className).not.toContain('bg-coral')
  })

  // MUTATION GUARD: the state must be exposed to assistive tech too, not only
  // painted. A fill nobody can query is a fill a screen reader cannot report.
  it('reports the selection as pressed', () => {
    show('whoYouAre', { audienceFace: 'buyers' })
    expect(screen.getByText('People who buy from me').closest('button')!
      .getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('People learning to do it').closest('button')!
      .getAttribute('aria-pressed')).toBe('false')
  })
})

describe('the chip grid is fixed, and cells do not grow', () => {
  it('is two columns on a phone and three on a desktop', () => {
    show('whoYouAre')
    const grid = screen.getByText('People learning to do it').closest('div')!
    expect(grid.className).toContain('grid-cols-2')
    expect(grid.className).toContain('sm:grid-cols-3')
    // The wrapping flex row this replaced produced the ragged, reflowing edge.
    expect(grid.className).not.toContain('flex-wrap')
  })

  it('every chip is the same height and at least a fingertip tall', () => {
    show('whoYouAre')
    for (const label of ['People learning to do it', 'People who buy from me']) {
      expect(screen.getByText(label).closest('button')!.className)
        .toContain('min-h-[44px]')
    }
  })

  // ⚠️ A LONG LABEL MUST TRUNCATE RATHER THAN RESHAPE THE GRID — the failure
  // that made the whole grid jump when one value's wording grew.
  it('truncates a long label instead of reflowing the row', () => {
    show('whoYouAre')
    expect(screen.getByText('People who buy from me').className).toContain('truncate')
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

describe('the answers so far stay in view', () => {
  // ⚖️ NOTHING TO SAY, NOTHING RENDERED. A summary bar that appears empty is a
  // band of chrome charging rent on a phone screen — and it is empty for the
  // whole of the first question and for every screen of a creator who skips.
  it('renders nothing at all before anything is answered', () => {
    const { container } = render(<AnswerSummary draft={draftOf()} />)
    expect(container.textContent).toBe('')
  })

  it('shows each answer given so far, so nobody scrolls back to check one', () => {
    render(<AnswerSummary draft={draftOf({
      workKind: 'coach', audienceFace: 'buyers', audienceKnowledge: 'basics',
      contentGoals: ['followers'], commercialTies: ['unspecified'],
    })} />)
    expect(screen.getByText('People who buy from me')).toBeTruthy()
    expect(screen.getByText('Reach more people')).toBeTruthy()
    // The commercial answer reads back as the yes/no, not as the raw tie.
    expect(screen.getByText('Yes')).toBeTruthy()
  })

  // ⚠️ READ-ONLY ON PURPOSE. Two ways to change one answer on one screen is how
  // an answer gets changed by accident; the confirm screen owns editing.
  it('is not tappable', () => {
    const { container } = render(<AnswerSummary draft={draftOf({ workKind: 'coach' })} />)
    expect(container.querySelectorAll('button').length).toBe(0)
  })
})
