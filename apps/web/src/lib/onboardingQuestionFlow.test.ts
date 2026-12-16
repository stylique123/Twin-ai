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
    // (10 Dec: the screen-recording question is gone, so a physical product is what still earns `capabilities`.)
    const before = profileQuestionsFor({ workKind: 'creator', commercialTies: ['own_product'], ownProductKind: 'physical', recurringCtas: cta } as never)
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
    // The old forms must not come back.
    expect(SRC).not.toMatch(/questionsDone = qIndex >= asked\.length/)
    expect(SRC).not.toMatch(/const questionsDone = finished/)
  })

  it('and only the Done tap sets it: there is no Skip all', () => {
    // 16 Dec (owner): three required clicked questions. Finishing is still only ever a tap, now on Done, and the
    // button waits for the answers that cannot be skipped.
    const sets = SRC.match(/setFinished\(true\)/g) ?? []
    expect(sets.length).toBe(1)
    expect(SRC).toMatch(/const next = \(\) => \{ if \(!canGo\) return; if \(tab >= lastTab\) setFinished\(true\)/)
    expect(SRC).not.toMatch(/>\s*Skip all\s*</)
    expect(SRC).not.toMatch(/skipEverything/)
  })

  it('the three questions are fixed and the first two cannot be passed without an answer', () => {
    expect(SRC).toMatch(/const QUESTION_COUNT = 3/)
    expect(SRC).toMatch(/const needed = \[roleOk && sellsOk, audienceOk, true\]/)
    expect(SRC).toMatch(/disabled=\{!canGo\}/)
  })

  it('and the finished scan still waits rather than interrupting', () => {
    // THE PROPERTY THE WHOLE FIX EXISTS TO RESTORE: the scan's readiness alone can never hand over. It waits for the
    // creator's Done tap, then hands over by itself (no "Continue" tap).
    const at = SRC.indexOf('onReady(readyProfile)')
    expect(at, 'the handover call was not found').toBeGreaterThan(-1)
    const guard = SRC.slice(SRC.lastIndexOf('if (', at), at)
    expect(guard, 'handover must wait on the questions').toMatch(/finished/)
    expect(guard).toMatch(/readyProfile/)
  })
})

describe('the written questions are on the screen', () => {
  it('the step after the scan mounts the written questions, with a mic on each', () => {
    const step = SRC.slice(SRC.indexOf('function StoryStep'), SRC.indexOf('export function ConfirmStep'))
    expect(SRC).toMatch(/import \{ MicField \} from '\.\.\/components\/MicField'/)
    expect((step.match(/<MicField/g) ?? []).length).toBeGreaterThanOrEqual(2)
    expect(step).toMatch(/Skip these\. You can add them later in My Twin\./)
  })

  it('and the scan screen never asks a question that needs the DNA', () => {
    const building = SRC.slice(SRC.indexOf('function BuildingStep'), SRC.indexOf('function StoryStep'))
    expect(building).not.toMatch(/<StoryInterview/)
  })
})
