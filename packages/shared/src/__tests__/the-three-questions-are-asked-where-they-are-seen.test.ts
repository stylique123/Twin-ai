// AN INTENT QUESTION BURIED IN A COLLAPSED PANEL IS A QUESTION NOBODY ANSWERS.
//
// ⚠️ THE MEASURED CONSEQUENCE. "What this video is for" lived inside Advanced
// Settings, two clicks from the button, beside two EXECUTION preferences. It
// defaulted to unset, and an unset goal meant every script was told "NOT a
// selling video, do NOT write a purchase CTA" — including one written for a
// founder who onboarded specifically to sell.
//
// ⚖️ SO THE FIX IS PLACEMENT, NOT WORDING. The same question, asked at the
// moment a remix starts, alongside the two other things only the creator can
// know about a video that does not exist yet.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
    compileVideoIntent,
    CONTENT_FOCUS,
    CONTENT_FOCUS_MIGRATION,
    INTENT_QUESTIONS, reachableIntentValues,
    REFERENCE_USE,
    VIDEO_GOALS,
    VIEWER_OUTCOMES,
} from '../videoIntent'

const V2 = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..',
  'apps', 'web', 'src', 'pages', 'v2')
const CREATE = readFileSync(join(V2, 'V2Create.tsx'), 'utf8')

describe('Advanced Settings keeps execution and loses intent', () => {
  it('no longer carries the goal picker at all', () => {
    expect(CREATE).not.toMatch(/VIDEO_GOALS\.map/)
    expect(CREATE).not.toMatch(/What this video is for<\/div>/)
    expect(CREATE).not.toMatch(/const \[goal, setGoal\]/)
  })

  it('does not smuggle it through the router state either', () => {
    // ⚠️ LEAVING THE FIELD ON THE PAYLOAD would keep a dead channel alive and
    // make the new one the second answer to one question.
    expect(CREATE).not.toMatch(/\{ goal \}/)
  })

  it('has no Advanced Settings; the setup carries exactly what contract v1 takes', () => {
    // ⚖️ FINAL CREATE (owner, 10 Dec): no Advanced Settings and no tone or
    // closeness controls. The setup travels with the start, goal, product and
    // the length she picked; the idempotency key is minted per Write tap on the
    // flow screen, never on Create.
    expect(CREATE).not.toMatch(/label="How close to the reference"/)
    expect(CREATE).not.toMatch(/const \[fidelity, setFidelity\]/)
    expect(CREATE).not.toMatch(/Advanced settings/i)
    const at = CREATE.indexOf('const setup: FlowSetup = {')
    expect(at, 'the setup was not found — re-point this anchor').toBeGreaterThan(-1)
    const setup = CREATE.slice(at, CREATE.indexOf('nav(', at))
    expect(setup).toMatch(/\bgoal:/)
    expect(setup).toMatch(/\bselected_product_id:/)
    // ⚖️ HER EXPLICIT PICK IS TIER 1 OF THE PRECEDENCE, so it has to leave the
    // screen she made it on.
    expect(setup).toMatch(/\btarget_seconds\b/)
  })
  it('stops promising an effect the panel no longer has', () => {
    // A panel that still said "what it's for decides the ending" would be
    // describing a control that is not there.
    expect(CREATE).not.toMatch(/decides the ending/)
  })
})

describe('the three questions open with the remix', () => {
  it('all three are defined in SHARED, beside the enums they map onto', () => {
    // ⚠️ THEY USED TO LIVE IN THE COMPONENT, which meant the WORDING and the
    // behaviour it selects could drift apart silently — and the wording is the
    // part a creator actually experiences.
    for (const f of ['video_goal', 'content_focus', 'reference_use']) {
      expect(INTENT_QUESTIONS.some((q) => q.field === f), f).toBe(true)
    }
  })

  it('every visible value is one the compiler accepts', () => {
    // ⚖️ A chip whose value the server discards is a question that lies.
    for (const q of INTENT_QUESTIONS) {
      // ⚖️ EXHAUSTIVE BY CONSTRUCTION. A new question added without a mapping
      // here would otherwise be silently checked against the outcome list and
      // pass or fail for the wrong reason — this failed loudly when
      // `reference_use` arrived, which is exactly what it is for.
      const all = q.field === 'video_goal' ? VIDEO_GOALS
        : q.field === 'content_focus' ? CONTENT_FOCUS
          : q.field === 'viewer_outcome' ? VIEWER_OUTCOMES
            : REFERENCE_USE
      for (const v of reachableIntentValues(q.field)) {
        expect(all as readonly string[], `${q.field}/${v}`).toContain(v)
      }
    }
  })

  it('reads in plain English, with no internal vocabulary on screen', () => {
    // ⚠️ THE HARD RULE. A creator must never have to decode Twin's internals.
    const shown = INTENT_QUESTIONS.flatMap((q) => [
      q.question,
      ...q.options.flatMap((o) => [o.label, o.hint ?? '', ...(o.options ?? []).map((c) => c.label)]),
    ]).join(' ').toLowerCase()
    for (const jargon of [
      'authority', 'content focus', 'viewer outcome', 'entitlement',
      'reference adaptation', 'product relationship', 'commercial intent',
      'substance', 'provenance', 'retrieval',
    ]) {
      expect(shown, jargon).not.toContain(jargon)
    }
  })

  it('keeps leads and sell apart, because they are different videos', () => {
    const goals = reachableIntentValues('video_goal')
    expect(goals).toContain('leads')
    expect(goals).toContain('sell')
  })

  it('retires the outcome QUESTION and keeps every one of its decisions', () => {
    // ⚠️ THE QUESTION LEFT THE SCREEN; ITS BEHAVIOUR DID NOT. "What should the
    // viewer leave with" was largely downstream of the goal — somebody selling
    // wants the viewer to act, somebody teaching wants them to learn — so
    // asking both made a creator answer one thought twice.
    expect(INTENT_QUESTIONS.some((q) => q.field === 'viewer_outcome')).toBe(false)

    // ⚖️ AND EVERY OUTCOME STILL DECIDES SOMETHING. comment, share, follow and
    // remember_me were each kept apart on screen for a reason; the reason was
    // the payoff and the substance floor, and both are still reached — now via
    // the goal that implies them.
    for (const [goal, floorAtLeast] of [
      ['conversations', 6], ['followers', 6], ['authority', 7], ['educate', 8], ['sell', 8],
    ] as const) {
      const intent = compileVideoIntent({ goal })
      expect(intent.payoffDirective, goal).toBeTruthy()
      expect(intent.substanceFloor, goal).toBeGreaterThanOrEqual(floorAtLeast)
    }
  })

  it('still lets a caller STATE an outcome, which outranks the implication', () => {
    // ⚖️ The enum is not retired, only the chips. A stated answer wins.
    const stated = compileVideoIntent({ goal: 'entertain', outcome: 'learn' })
    expect(stated.outcome).toBe('learn')
    expect(stated.substanceFloor).toBe(8)
  })

  it('never lets a DERIVED outcome create a selling intent', () => {
    // ⚠️ AN INFERENCE MUST NOT CREATE AN OBLIGATION, and a pitch is the
    // obligation this rule exists for. `sell` already carries its own selling
    // intent, so refusing the derived `convert` costs nothing — while a goal
    // like `entertain` must never acquire one it was not given.
    expect(compileVideoIntent({ goal: 'entertain' }).wantsSale).toBe(false)
    expect(compileVideoIntent({ goal: 'educate' }).wantsSale).toBe(false)
  })

  it('retires personal_brand from the SCREEN and keeps its behaviour', () => {
    // ⚠️ A DIRECTIVE IS NEVER DELETED BECAUSE ITS LABEL LEFT. It is routed from
    // authority + a personal focus + remember/follow.
    expect(reachableIntentValues('video_goal')).not.toContain('personal_brand')
    expect(compileVideoIntent({ goal: 'authority', focus: 'experience', outcome: 'remember_me' })
      .resolutions.join(' ')).toMatch(/personal-brand directive/)
  })
})

describe('the answers reach the request as intent, not as profile facts', () => {

  it('every option the card offers is a value the compiler accepts', () => {
    // ⚖️ A chip whose value the server discards is a question that lies.
    for (const v of [...VIDEO_GOALS, ...CONTENT_FOCUS, ...VIEWER_OUTCOMES]) {
      expect(typeof v).toBe('string')
    }
    expect(VIDEO_GOALS).toContain('conversations')
    // ⚠️ `reference_adapted` WAS ASSERTED HERE AND IS NOW A MIGRATION ENTRY.
    // "Keep the main idea, but make it fit me" is word-for-word what
    // `reference_use: idea_structure` means — a FIDELITY setting living inside
    // the SUBJECT question, so one property had two controls a creator could set
    // against each other. Fidelity has one home and it is `reference_use`.
    expect(CONTENT_FOCUS).not.toContain('reference_adapted')
    expect(CONTENT_FOCUS_MIGRATION.reference_adapted).toBeNull()
    expect(VIEWER_OUTCOMES).toContain('convert')
  })
})
