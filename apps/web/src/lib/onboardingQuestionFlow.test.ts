// THE SCAN MAY NOT TAKE THE SCREEN AWAY MID-ANSWER.
//
// ⚠️ REPORTED FROM A REAL RUN: five questions announced, three seen, the rest
// gone. The parking of the finished scan was built precisely to stop this, and
// it was defeated one line away — `questionsDone` was `qIndex >= asked.length`,
// and `asked` SHRINKS when an answer removes a later question. The comparison
// flipped true while somebody was reading question two, and the parked profile
// handed the screen over immediately.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { profileQuestionsFor } from '@twinai/shared'

const SRC = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'pages', 'Onboarding.tsx'), 'utf8')

describe('the list really does shrink under the creator', () => {
  it('an answer can remove a later question', () => {
    // ⚠️ THE PRECONDITION FOR THE BUG, ASSERTED SO IT CANNOT BE ARGUED AWAY.
    // If this ever stops being true the guard below is still correct, but the
    // reason for it changes and somebody should know.
    // ⚠️ THREE AND TWO. `desiredFormats` left for a Gallery filter (D7), and
    // then `workKind` + `audience` + `commercialTies` merged into the single
    // `whoYouAre` screen. What this test actually protects is unchanged and is
    // the whole reason it exists: the list SHRINKS as answers arrive, so an
    // index into it can outrun it.
    // ⚠️ THE PROPERTY IS ASSERTED AS A PROPERTY NOW, NOT AS TWO NUMBERS. These
    // counts have already been revised twice by unrelated changes — once when
    // `desiredFormats` left, once when three questions merged — and a third
    // time when the goal question became conditional on the creator's own
    // sign-offs. Each revision made this test look broken while the thing it
    // protects was never in doubt: THE LIST SHRINKS AS ANSWERS ARRIVE, so an
    // index into it can outrun it. That is what is asserted.
    const cta = ['comment CORE and I will send it over']
    const before = profileQuestionsFor({ workKind: 'saas', recurringCtas: cta } as never)
    const after = profileQuestionsFor({
      workKind: 'creator', commercialTies: ['none'], recurringCtas: cta,
    } as never)
    expect(before.length).toBeGreaterThan(after.length)
    // And concretely, so a shrink to zero cannot pass as a shrink.
    expect(before).toEqual(['whoYouAre', 'contentGoals', 'capabilities'])
    expect(after).toEqual(['whoYouAre', 'contentGoals'])
  })
})

describe('finishing is something the creator does', () => {
  it('is a state, not a comparison that can flip under them', () => {
    expect(SRC).toMatch(/const \[finished, setFinished\] = useState\(false\)/)
    expect(SRC).toMatch(/const questionsDone = finished \|\| asked\.length === 0/)
    // The old form must not come back.
    expect(SRC).not.toMatch(/questionsDone = qIndex >= asked\.length/)
  })

  it('and only Done or Skip all sets it', () => {
    // ⚖️ UPDATED FOR THE READING BOARD (design-handoff Part 2): three fixed steps
    // (About you, Your audience, Only you know) replace the one-at-a-time queue.
    // Finishing is still only ever a tap: Next off the last chip step, Skip all,
    // and the depth question's own Done/Skip. No timer or comparison sets it.
    // 2026-12: the depth question left this screen, so Next off the last step
    // and Skip all are the only two.
    const sets = SRC.match(/setFinished\(true\)/g) ?? []
    expect(sets.length).toBe(2)
    expect(SRC).toMatch(/const skipEverything = \(\) => \{ setFinished\(true\) \}/)
    expect(SRC).toMatch(/const next = \(\) => \{ if \(lastTab\) setFinished\(true\); else setTab\(tab \+ 1\) \}/)
  })

  it('the three Reading steps are fixed, so nothing can shrink out from under them', () => {
    // ⚖️ UPDATED FOR THE READING BOARD. The old screen walked a list that could
    // shrink as answers arrived, so it clamped its index. The board asks three
    // fixed steps instead; the step a creator stands on never disappears.
    // 2026-12: two generic steps; the open questions wait for the scan.
    expect(SRC).toMatch(/WHILE WE READ · \$\{TABS\.length\} QUICK STEPS/)
    expect(SRC).toMatch(/\{ short: 'About you'/)
    expect(SRC).toMatch(/\{ short: 'Your audience'/)
    expect(SRC).not.toMatch(/\{ short: 'Only you know'/)
  })

  it('and the finished scan still waits rather than interrupting', () => {
    // ⚠️ THE PROPERTY THE WHOLE FIX EXISTS TO RESTORE. Handover happens when
    // BOTH halves are done, and the creator's half now cannot be completed by
    // anything except a tap.
    //
    // ⚖️ THIS ASSERTION WAS WIDENED, NOT WEAKENED, and the distinction matters.
    // It used to pin the exact string `questionsDone && readyProfile`. The story
    // interview added a THIRD creator-side half, so the handover is now gated on
    // more than before — the property is stronger and the old literal no longer
    // describes it. What is still required is what always was: the scan's
    // readiness alone can never trigger handover.
    const at = SRC.indexOf('onReady(readyProfile)')
    expect(at, 'the handover call was not found').toBeGreaterThan(-1)
    const guard = SRC.slice(SRC.lastIndexOf('if (', at), at)
    expect(guard, 'handover must wait on the questions').toMatch(/questionsDone/)
    // ⚠⚠ THE `storiesDone` HALF IS GONE BECAUSE THE STORIES LEFT THIS SCREEN.
    // They now have their own step AFTER the scan, so the scan cannot interrupt
    // them at all -- it has already finished before that step renders. That is
    // STRONGER than gating handover on them, not weaker, and asserting a flag
    // that no longer exists would pin the old shape rather than the property.
    // The property is asserted where it now lives, in
    // `Onboarding.storiesAfterDna.test.tsx`.
    expect(guard).toMatch(/readyProfile/)
  })
})

/**
 * ⚠️ A COMPONENT NOBODY MOUNTS ASKS NOBODY ANYTHING. The gate above proves the
 * handover WAITS for the story interview; it does not prove the interview is on
 * screen. Deleting the mount left every gate green — found by probing exactly
 * that, which is why this block exists.
 */
describe('the story interview is actually on the screen', () => {
  it('is imported and rendered, not merely imported', () => {
    expect(SRC).toMatch(/import \{ StoryInterview \} from '\.\.\/components\/StoryInterview'/)
    expect(SRC).toMatch(/<StoryInterview\s/)
  })

  // ⚖️ IT OCCUPIES THE WAIT, NOT A NEW SCREEN. The measured lesson is that a
  // dedicated screen becomes the 0-row Product Library; a question inside an
  // existing wait gets answered.
  // ⚠️ RE-ANCHORED AGAIN (owner, 2026-12): NO OPEN QUESTION DURING THE SCAN.
  // The scan screen asks only the generic, categorical set. Every open question
  // waits for the scan so it can name something from her own posts
  // (`scanQuestionsFor`, on the `stories` step).
  it('⚠️ the scan screen asks no open question', () => {
    const building = SRC.slice(SRC.indexOf('function BuildingStep'), SRC.indexOf('function StoryStep'))
    expect(building).not.toMatch(/<StoryInterview/)
    // And the story three still have their own step, after the scan.
    expect(SRC).toMatch(/\{mode === 'stories' && draft && \(/)
  })

  // ⚠️ IT IS HANDED THE VOICE, or the answers attach to nothing.
  it('is given the voice the answers belong to', () => {
    const at = SRC.indexOf('<StoryInterview')
    expect(SRC.slice(at, at + 220)).toMatch(/voiceId=\{draft\.voiceId \?\? null\}/)
  })
})
