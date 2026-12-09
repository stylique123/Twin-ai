// THE REMIX CARD IS TWO BLOCKS AND MUST STAY ONE BEHAVIOUR.
//
// ⚖️ THE THREE DECISIONS ARE ASKED OF EVERY VIDEO; THE OFFER QUESTIONS ARE ASKED
// OF ALMOST NONE. Stacked into one list they read as a form — a card that is
// normally three taps looked like work, because two free-text boxes sat under
// the chips with nothing saying they were a different subject or optional.
//
// ⚠️ SO THE RISK THE SPLIT INTRODUCES IS THE ONE THIS PINS: two columns rendered
// by two copies of the chip logic. The sub-option row, the tap-to-clear rule and
// the save-on-every-keystroke all live in that block, and a second copy would
// drift silently — the columns would look identical and behave differently, and
// only one of them would still survive a reclaimed background tab.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SRC = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'pages', 'v2', 'V2Building.tsx'), 'utf8')

describe('one renderer, two columns', () => {
  it('renders both blocks through the same function', () => {
    expect(SRC).toMatch(/const renderAsk = \(q: AskItem\) =>/)
    expect(SRC).toMatch(/\{decisions\.map\(renderAsk\)\}/)
    expect(SRC).toMatch(/\{commercial\.map\(renderAsk\)\}/)
  })

  it('defines the renderer exactly once', () => {
    expect(SRC.match(/const renderAsk =/g)).toHaveLength(1)
    // ⚠️ THE KEYSTROKE-LEVEL SAVE IS THE ONE THAT MATTERS MOST, and it is why a
    // second copy is a data-loss bug rather than a styling inconsistency.
    expect(SRC.match(/rememberAnswers\(buildKey\(state\), next\)/g)!.length).toBeLessThanOrEqual(3)
  })

  it('splits on the existing chip distinction, not a new parallel flag', () => {
    // Create flow v5: the split-step flags (onAnswerStep, askStep) are gone.
    expect(SRC).toMatch(/const decisions = visibleAsk\.filter\(isChip\)/)
    expect(SRC).not.toMatch(/onAnswerStep|splitObjectiveStep|askStep/)
    expect(SRC).toMatch(/const commercial = visibleAsk\.filter\(\(q\) => !isChip\(q\) && !q\.idea && !\(objectiveInline && q\.field === 'claims'\)(?: && !\(pickedSubjectName && q\.field === 'offer'\))?\)/)
  })
})

describe('what the creator sees', () => {
  it('is one column of questions with equal buttons (create flow v5)', () => {
    // Owner, 2026-12-09: Write it, Skip and Start over are the same width on
    // phone and laptop; the two-column split went with the pre-check's chips.
    expect(SRC).not.toMatch(/hasTwoBlocks/)
    const actions = SRC.slice(SRC.indexOf('data-testid="qe-actions"'), SRC.indexOf('data-testid="qe-actions"') + 2600)
    expect(actions.match(/min-h-11 w-full/g)?.length).toBe(3)
  })

  it('names the button after what it produces', () => {
    // ⚠️ "Build my video plan" described an artefact from an earlier product.
    expect(SRC).toMatch(/>\s*Write it\s*</)
    expect(SRC).not.toMatch(/>\s*Build my video plan/)
  })
})
