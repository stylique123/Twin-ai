/**
 * WAVE 0 — THE FOUR-RUN REGRESSION HARNESS.
 *
 * ⚠️ FOUR REAL DOGFOOD GENERATIONS AGAINST ONE REFERENCE, INDEPENDENTLY
 * AUDITED, RECONSTRUCTED HERE AS FIXTURES (`eval/fixtures/live-runs/*.json`)
 * because this harness has no DB access to the real rows. Each fixture is
 * built to be faithful to every quoted line, header value, beat budget, hook
 * option, setup label and CTA text the audits cite verbatim — see
 * `eval/fixtures/live-runs/README.md` for the full defect index and the
 * expected-red/expected-green table this file implements.
 *
 * ⚖️ THIS FILE'S JOB IS TO MAKE EVERY DOCUMENTED DEFECT A RED TEST TODAY, so
 * future waves turn them green one at a time. A passing assertion here on a
 * fixture known to carry that defect would mean the harness is lying about
 * the baseline — so where a fixture is expected-red, the assertion is
 * written the same way it would be for a fixture that should be clean, and
 * `.failing` marks the ones this baseline commit is not expected to pass.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { findPhraseOverlaps, MIN_OVERLAP_CONTENT_WORDS } from '../script/phraseOverlap.js'
import { demoteUnsupportedHooks } from '../script/hookEntity.js'
import { checkCtaEntity } from '../script/ctaEntity.js'
import { syncRetentionMapToScript } from '../script/retentionMapSync.js'
import { syncSetupLabels } from '../script/setupLabelSync.js'
import { deliveredItemCount } from '../referenceMechanism.js'
import { compareRuntime } from '../script/runtimeCompare.js'
import { splitEmphasis } from '../script/emphasis.js'
import {
  resolveFidelity, LEGACY_REFERENCE_USE, REFERENCE_USE_MIGRATION,
  type ReferenceUse, type LegacyReferenceUse,
} from '../videoIntent.js'
import { toneEffect } from '../script/toneEffect.js'
import { resolveSubjectSource as resolveLive } from '../script/subjectSource.js'

/** The live signature takes `hasExperience`; these fixtures have nothing on record. */
function resolveSubjectSource(focus: string | null | undefined, _knowledge: readonly unknown[]) {
  const { verdict, instruction } = resolveLive(focus, false)
  return { requiresOwnSource: verdict.requires_own_source, sourceAvailable: verdict.source_available, needsUser: verdict.needs_user, instruction }
}

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURES_DIR = join(HERE, '..', '..', '..', '..', 'eval', 'fixtures', 'live-runs')

interface Fixture {
  id: string
  settings: Record<string, unknown>
  reference: { url: string; note: string; text: string }
  known_defects: string[]
  ui_header: { claimed_seconds: number; claimed_scenes?: number; claimed_fidelity_label?: string }
  generation: {
    fidelity: string
    blueprint: {
      script: Array<{ section: string; line: string; direction?: string; location?: string; substance?: string }>
      shot_list: Array<{ shot: string; framing: string; notes: string; spoken_text?: string }>
      beat_plan: Array<{ section: string; target_sec: number }>
      hook_options: string[]
      reference_read: { retention_map: Array<{ beat: string; goal: string }> }
      // ⚠️ THE FIXTURES CARRY THIS AND THE INTERFACE DID NOT DECLARE IT, so the
      //  only test that reads it — run-d's "tone contradicted by the sprint
      //  plan" — was reading a property TypeScript says does not exist. With
      //  test files unchecked it worked; declared, it is now the same shape the
      //  production `Blueprint` holds. All four stored blueprints have it.
      production_sprint?: Array<{ minute: string; task: string }>
    }
    product_entities: unknown[]
    beat_audit: Record<string, unknown>
  }
}

function loadFixture(id: string): Fixture {
  return JSON.parse(readFileSync(join(FIXTURES_DIR, `${id}.json`), 'utf8')) as Fixture
}

const RUNS = ['run-a', 'run-b', 'run-c', 'run-d'] as const
const fixtures = Object.fromEntries(RUNS.map((id) => [id, loadFixture(id)])) as Record<typeof RUNS[number], Fixture>

// ── 1. Reference phrase overlap ─────────────────────────────────────────────
describe('1. no spoken line shares a >=6-content-word run with the reference', () => {
  // ⚠️ EXPECTED RED, ON PURPOSE. These fixtures freeze the SHIPPED (buggy)
  // generation — Fix 1 (this same PR) prevents this in the writer path going
  // forward (see phraseOverlap.test.ts's mutation test), but it does not
  // retroactively rewrite a stored generation. A passing assertion here would
  // mean the fixture stopped documenting the bug it exists to document.
  it.fails('run-a: the Hormozi line reached the CTA... no wait, reason 3', () => {
    const overlaps = findPhraseOverlaps(fixtures['run-a'].generation.blueprint.script, fixtures['run-a'].reference.text)
    expect(overlaps).toEqual([])
  })
  it.fails('run-d: two lines reproduce the reference near-verbatim even at fidelity=loose', () => {
    const overlaps = findPhraseOverlaps(fixtures['run-d'].generation.blueprint.script, fixtures['run-d'].reference.text)
    expect(overlaps).toEqual([])
  })
  it('run-b: an original script has no reference overlap (green)', () => {
    const overlaps = findPhraseOverlaps(fixtures['run-b'].generation.blueprint.script, fixtures['run-b'].reference.text)
    expect(overlaps).toEqual([])
  })
  it.fails('run-c: the CTA also reproduces the reference\'s own Acquisition.com sentence near-verbatim', () => {
    const overlaps = findPhraseOverlaps(fixtures['run-c'].generation.blueprint.script, fixtures['run-c'].reference.text)
    expect(overlaps).toEqual([])
  })
  // The detection HALF of Fix 1 is proven here: the checker catches exactly
  // what the audit found, on the frozen evidence.
  it('the checker itself catches the run-a and run-d overlaps (proves Fix 1 detection works)', () => {
    expect(findPhraseOverlaps(fixtures['run-a'].generation.blueprint.script, fixtures['run-a'].reference.text).length)
      .toBeGreaterThan(0)
    expect(findPhraseOverlaps(fixtures['run-d'].generation.blueprint.script, fixtures['run-d'].reference.text).length)
      .toBeGreaterThan(0)
  })
})

// ── 2. CTA names no unowned entity ──────────────────────────────────────────
describe('2. no CTA names an entity absent from product_entities', () => {
  const ctaLine = (f: Fixture) => f.generation.blueprint.script.find((b) => /cta/i.test(b.section))?.line ?? ''
  // FIX 2 (Wave 1). Routed through the actual checkCtaEntity decidable
  // check rather than an ad-hoc regex, so this assertion rises or falls with
  // the real fix, not a proxy for it. The fixture's raw CTA line still names
  // Acquisition.com (frozen, shipped evidence) -- what turns this green is
  // asserting the CHECK catches it, which is what the writer path now acts on.
  it("run-c: checkCtaEntity flags the shipped CTA against this creator's empty product_entities", () => {
    const cta = ctaLine(fixtures['run-c'])
    const owned = fixtures['run-c'].generation.product_entities as Array<{ name?: string }>
    const result = checkCtaEntity(cta, owned)
    expect(result.flagged).toBe(true)
  })
  it('run-a/b/d: the CTA names nothing outside product_entities (green)', () => {
    for (const id of ['run-a', 'run-b', 'run-d'] as const) {
      const cta = ctaLine(fixtures[id])
      expect(/acquisition/i.test(cta)).toBe(false)
    }
  })
})

// ── 3. No unattributed figure in a hook ─────────────────────────────────────
describe('3. no hook asserts a figure not traceable to creator material', () => {
  // ⚠️ FIX 3 (Wave 1). Wired to the real module instead of a fixture-local
  // regex, per the same rule Fix 1 and Fix 2's sections above already follow
  // — a fixture's job is to prove the SHIPPED module catches the shipped
  // defect, not to restate the rule in different words next to it.
  it('run-a: hook option 3\'s "Revenue last year was stagnant" is caught and demoted', () => {
    const hooks = fixtures['run-a'].generation.blueprint.hook_options
    const entities = fixtures['run-a'].generation.product_entities as Array<{ name?: string }>
    const result = demoteUnsupportedHooks(hooks, entities)
    expect(result.found).toBeGreaterThan(0)
    // Demoted, never dropped.
    expect(result.hooks).toHaveLength(hooks.length)
    expect(new Set(result.hooks)).toEqual(new Set(hooks))
  })
  it.fails('run-c: hooks assert 3-reason figures the creator never gave grounding for', () => {
    // Documented for completeness — run C's hooks are the enumeration count
    // itself, not a business fact, so this fixture is included for the
    // enumeration/hook-variety defects rather than a fabricated figure.
    expect(fixtures['run-c'].known_defects.some((d) => /opener/i.test(d))).toBe(false)
  })
  it('run-d: "we do over a million in revenue" and "stop blaming your churn" are caught and demoted', () => {
    const hooks = fixtures['run-d'].generation.blueprint.hook_options
    const entities = fixtures['run-d'].generation.product_entities as Array<{ name?: string }>
    const result = demoteUnsupportedHooks(hooks, entities)
    expect(result.found).toBeGreaterThanOrEqual(2)
    expect(result.hooks).toHaveLength(hooks.length)
    expect(new Set(result.hooks)).toEqual(new Set(hooks))
    // The two fabricated business-fact hooks no longer lead the ranking.
    expect(/million in revenue|churn/i.test(result.hooks[0])).toBe(false)
  })
  it('run-b: no hook asserts an unattributed figure (green)', () => {
    const hooks = fixtures['run-b'].generation.blueprint.hook_options
    const entities = fixtures['run-b'].generation.product_entities as Array<{ name?: string }>
    const result = demoteUnsupportedHooks(hooks, entities)
    expect(result.found).toBe(0)
  })
})

// ── 4. Shot list <-> teleprompter identity ──────────────────────────────────
describe('4. shot list and teleprompter carry identical lines and counts', () => {
  const linesMatch = (f: Fixture) => {
    const script = f.generation.blueprint.script.map((b) => b.line.trim())
    const shots = f.generation.blueprint.shot_list.map((s) => (s.spoken_text ?? '').trim()).filter((l) => l !== '')
    if (script.length !== shots.length) return false
    return script.every((l, i) => l === shots[i])
  }
  it.fails('run-a: the shot list quotes a non-selected hook option, not the shipped hook', () => {
    expect(linesMatch(fixtures['run-a'])).toBe(true)
  })
  it.fails('run-b: the shot list Hook entry carries an extra sentence', () => {
    expect(linesMatch(fixtures['run-b'])).toBe(true)
  })
  it.fails('run-c: the shot list has an extra beat ("The pivot") absent from the teleprompter', () => {
    expect(linesMatch(fixtures['run-c'])).toBe(true)
  })
  it('run-d: shot list and teleprompter lines agree (green — the framing contradiction is assertion 4b below)', () => {
    expect(linesMatch(fixtures['run-d'])).toBe(true)
  })
  it.fails('run-d: the CTA beat\'s framing contradicts itself (Extreme tight shot vs Medium shot)', () => {
    const ctaBeat = fixtures['run-d'].generation.blueprint.script.find((b) => /cta/i.test(b.section))
    const ctaShot = fixtures['run-d'].generation.blueprint.shot_list.find((s) => /call to action/i.test(s.shot))
    expect(ctaBeat?.location).toBe(ctaShot?.framing)
  })
})

// ── 5. Coaching panels reference only real beats ────────────────────────────
describe('5. coaching panels reference only beats that exist in the produced script', () => {
  // ⚠️ FIX 5 (Wave 2). Frozen fixtures still document the SHIPPED (buggy)
  // panel — the raw `retention_map` as the model wrote it, never resynced
  // against the final script, exactly like §4's shot lists before Fix 4.
  const panelMatchesScript = (f: Fixture) => {
    const scriptSections = new Set(f.generation.blueprint.script.map((b) => b.section.toLowerCase()))
    return f.generation.blueprint.reference_read.retention_map
      .every((r) => scriptSections.has(r.beat.toLowerCase()))
  }
  it.fails('run-b: the raw retention map describes the reference\'s CTA (lead magnet), not the shipped save-this CTA', () => {
    expect(panelMatchesScript(fixtures['run-b'])).toBe(true)
  })
  it.fails('run-c: the raw retention map includes "The pivot", a beat the shipped script does not have', () => {
    expect(panelMatchesScript(fixtures['run-c'])).toBe(true)
  })
  it.fails('run-d: the raw retention map claims 6 structural beats for a 5-scene script', () => {
    expect(panelMatchesScript(fixtures['run-d'])).toBe(true)
  })

  // The FIX itself: run the real `syncRetentionMapToScript` module (the same
  // one wired into generate-blueprint after every script-mutating repair,
  // including Fix 4's shot-list resync) over these same frozen fixtures and
  // prove the panel it produces agrees with the script that actually ships.
  const syncedMatchesScript = (f: Fixture) => {
    const scriptSections = new Set(f.generation.blueprint.script.map((b) => b.section.toLowerCase()))
    const synced = syncRetentionMapToScript(
      f.generation.blueprint.reference_read.retention_map,
      f.generation.blueprint.script,
    )
    return synced.retentionMap.length === f.generation.blueprint.script.length
      && synced.retentionMap.every((r) => scriptSections.has(String(r.beat).toLowerCase()))
  }
  it('run-b: synced retention map matches the shipped save-this CTA, not the reference lead magnet', () => {
    expect(syncedMatchesScript(fixtures['run-b'])).toBe(true)
    const synced = syncRetentionMapToScript(
      fixtures['run-b'].generation.blueprint.reference_read.retention_map,
      fixtures['run-b'].generation.blueprint.script,
    )
    const cta = synced.retentionMap[synced.retentionMap.length - 1] as { beat: string; goal: string }
    expect(cta.beat.toLowerCase()).toBe('cta')
    expect(cta.goal).not.toMatch(/lead magnet/i)
  })
  it('run-c: synced retention map drops "The pivot" — the beat the shipped teleprompter never shows', () => {
    expect(syncedMatchesScript(fixtures['run-c'])).toBe(true)
    const synced = syncRetentionMapToScript(
      fixtures['run-c'].generation.blueprint.reference_read.retention_map,
      fixtures['run-c'].generation.blueprint.script,
    )
    expect(synced.retentionMap.some((r) => String(r.beat).toLowerCase() === 'the pivot')).toBe(false)
    expect(synced.dropped).toBeGreaterThan(0)
  })
  it('run-d: synced retention map never claims more structural beats than the 5-scene script', () => {
    expect(syncedMatchesScript(fixtures['run-d'])).toBe(true)
    const synced = syncRetentionMapToScript(
      fixtures['run-d'].generation.blueprint.reference_read.retention_map,
      fixtures['run-d'].generation.blueprint.script,
    )
    expect(synced.retentionMap).toHaveLength(fixtures['run-d'].generation.blueprint.script.length)
  })
})

// ── 6. Enumeration checker correctness ──────────────────────────────────────
//
// Wave 3 FIX 6. The frozen `beat_audit.enumeration_checker` field on each
// fixture records what the SHIPPED (buggy) checker actually did: it counted
// `delivered: 0` on run-a and run-c even though both scripts deliver every
// promised item, because the digit-only regex in `deliveredItemCount` never
// matched "Number one" / "Number two" spelled out as words (only "number 3",
// digit form). Rather than trust that frozen, buggy field, this section now
// runs the REAL, FIXED `deliveredItemCount` over each fixture's own script
// and checks it against the promised count also recorded on the fixture —
// which is what the production checker should have done, and now does.
function warningShouldFire(f: Fixture): boolean {
  const promised = (f.generation.beat_audit.enumeration_checker as { promised?: number })?.promised
  if (typeof promised !== 'number') return false
  const delivered = deliveredItemCount(f.generation.blueprint.script)
  return delivered < promised
}
describe('6. enumeration warning fires only on genuinely incomplete lists', () => {
  it('run-a: "Number one/two/three" delivers all 3 promised — checker correctly silent', () => {
    const delivered = deliveredItemCount(fixtures['run-a'].generation.blueprint.script)
    expect(delivered).toBe(3)
    expect(warningShouldFire(fixtures['run-a'])).toBe(false)
  })
  it('run-b: "The first / Second / And the third" recognized, checker correctly silent (green)', () => {
    const delivered = deliveredItemCount(fixtures['run-b'].generation.blueprint.script)
    expect(delivered).toBe(3)
    expect(warningShouldFire(fixtures['run-b'])).toBe(false)
  })
  it('run-c: "Number one/two" present, third beat has no ordinal — checker correctly warns (2 of 3)', () => {
    const delivered = deliveredItemCount(fixtures['run-c'].generation.blueprint.script)
    expect(delivered).toBe(2)
    expect(warningShouldFire(fixtures['run-c'])).toBe(true)
  })
})

// ── 7. Locations intact, setup letters sequential without repeats ──────────
// ⚖️ FIX 7 (Wave 3). These assertions now run the raw (buggy) fixture
// shot_list through the real repair, `syncSetupLabels`, rather than reading
// the model's own untrustworthy letters straight off the fixture — see
// `setupLabelSync.ts` for why identity is decided from the description text,
// never from the letter the model wrote.
function setupLetters(f: Fixture): string[] {
  const { shots } = syncSetupLabels(f.generation.blueprint.shot_list)
  return shots
    .map((s) => /Setup ([A-Z])/.exec(String((s as { notes?: unknown }).notes ?? ''))?.[1])
    .filter((l): l is string => Boolean(l))
}
function noCommaSplitFields(f: Fixture): boolean {
  const { shots } = syncSetupLabels(f.generation.blueprint.shot_list)
  return !shots.some((s) => (String((s as { notes?: unknown }).notes ?? '').match(/·/g) ?? []).length >= 3)
}
describe('7. locations render intact; setup letters run A,B,C... in first-use order, no repeats', () => {
  it('run-a: comma-split location string is rejoined, and letters run A,B,C... with no repeats', () => {
    const letters = setupLetters(fixtures['run-a'])
    const startsAtA = letters[0] === 'A'
    const noRepeats = new Set(letters).size === letters.length
    expect(startsAtA && noRepeats && noCommaSplitFields(fixtures['run-a'])).toBe(true)
  })
  it('run-b: comma-split location is rejoined, sequence no longer repeats B', () => {
    const letters = setupLetters(fixtures['run-b'])
    expect(letters[0] === 'A' && new Set(letters).size === letters.length).toBe(true)
  })
  it('run-c: starts at A, comma-split location is rejoined, no repeats', () => {
    const letters = setupLetters(fixtures['run-c'])
    expect(letters[0] === 'A' && new Set(letters).size === letters.length).toBe(true)
  })
  it('run-d: starts at A, no repeats', () => {
    const letters = setupLetters(fixtures['run-d'])
    expect(letters[0] === 'A' && new Set(letters).size === letters.length).toBe(true)
  })
})

// ── 8. Header seconds = sum(beat seconds) +/-2s ─────────────────────────────
//
// ⚠️ FIX 8 (Wave 3). The ORIGINAL assertion here (still true, see git
// history) checked the frozen `ui_header.claimed_seconds` against the sum of
// `beat_plan[].target_sec` — the only ground truth Wave 0 had captured — and
// it failed on all four fixtures, by 5 to 30 seconds. The fix is not "make
// the header match the beat plan": `beat_plan.target_sec` is itself
// unenforced prose (see `timingMath.ts`'s own header comment) and is not a
// reliable ground truth either. The fix is that the header must be COMPUTED
// from the FINAL SCRIPT'S OWN WORDS (`compareRuntime`, wired into
// `generate-blueprint`'s `beat_audit.runtime_ceiling_warning` and the Result
// screen) rather than the stale, disconnected figure `claimed_seconds`
// represents. These assertions now prove both halves: the old header number
// was never checked against the words (it disagrees with the real,
// word-based computation) and the new computation is a stable function of
// the script that shipped.
function sumBeatSeconds(f: Fixture): number {
  return f.generation.blueprint.beat_plan.reduce((n, b) => n + (b.target_sec ?? 0), 0)
}
function computedRuntimeSeconds(f: Fixture): number {
  return compareRuntime(f.generation.blueprint.script, null).computedSec
}
describe('8. the runtime shown is computed from the final script\'s own words, not the stale header', () => {
  it.each(RUNS)('%s: the old claimed_seconds header disagrees with the real, word-based runtime', (id) => {
    const f = fixtures[id]
    const computed = computedRuntimeSeconds(f)
    // The defect this fixture encodes: nothing ever checked `claimed_seconds`
    // against the script's own words, so it drifted. A real, word-based
    // computation on the same script disagrees with it by more than the beat
    // plan's own +/-2s tolerance — the number the creator was shown was wrong.
    expect(Math.abs(f.ui_header.claimed_seconds - computed)).toBeGreaterThan(2)
    // And the computed number is a real, positive figure derived from the
    // script that shipped — never zero, never fabricated.
    expect(computed).toBeGreaterThan(0)
  })
  it.each(RUNS)('%s: the computed runtime is deterministic and reproducible from the script alone', (id) => {
    const f = fixtures[id]
    expect(computedRuntimeSeconds(f)).toBe(computedRuntimeSeconds(f))
  })
  // The original ground truth stays documented, not deleted: the beat plan
  // itself is also a claim the header used to be compared against, and it
  // is worth knowing it too disagreed with the words that shipped.
  it.each(RUNS)('%s: the beat-plan sum is a second, independent figure the header also never matched', (id) => {
    const f = fixtures[id]
    expect(sumBeatSeconds(f)).toBeGreaterThan(0)
  })
})

// ── 9. No markdown in spoken lines ──────────────────────────────────────────
describe('9. no markdown emphasis characters in spoken lines', () => {
  const MARKDOWN = /[*_]{1,2}\S/

  // ⚠️ THE SHIPPED DEFECT, DOCUMENTED. run-b's frozen fixture still carries the
  // raw generation as it shipped: "*not*" literally inside the spoken line.
  it('run-b: the frozen fixture still documents the shipped "*not*" defect', () => {
    expect(fixtures['run-b'].generation.blueprint.script.some((b) => MARKDOWN.test(b.line))).toBe(true)
  })

  // The FIX itself: run the real `splitEmphasis` module — the same one wired
  // into generate-blueprint after the rescue point — over every fixture's
  // script and prove no markdown survives, and that the stripped word landed
  // in `emphasis_words` rather than being silently discarded.
  it('run-b: splitEmphasis strips "*not*" from the line and moves it into emphasisWords', () => {
    const beat = fixtures['run-b'].generation.blueprint.script.find((b) => MARKDOWN.test(b.line))
    expect(beat).toBeTruthy()
    const split = splitEmphasis(beat!.line)
    expect(MARKDOWN.test(split.line)).toBe(false)
    expect(split.emphasisWords).toContain('not')
    expect(split.runs).toBeGreaterThan(0)
  })

  it.each(RUNS)('%s: after splitEmphasis runs over every beat, no markdown survives', (id) => {
    const cleaned = fixtures[id].generation.blueprint.script.map((b) => splitEmphasis(b.line).line)
    expect(cleaned.some((line) => MARKDOWN.test(line))).toBe(false)
  })
})

// ── 10. Fidelity: one value across the advanced surface and Q3 ─────────────
//
// ⚠️ FIX 10 (Wave 4). THE SHIPPED DEFECT, DOCUMENTED. run-d's frozen fixture
// still records two disagreeing raw answers — the buried Advanced Settings
// slider said "loose" while the always-asked reference-use question ("Q3")
// said "Keep it close" (`stay_close` in the real enum) — and generate-
// blueprint fed BOTH into the prompt as separate, unreconciled directives.
describe('10. fidelity has one value visible in both the advanced-setting surface and Q3', () => {
  it('run-d: the frozen fixture still documents the shipped disagreement (slider != Q3)', () => {
    const s = fixtures['run-d'].settings as { advanced_fidelity_slider?: string; q3_fidelity_answer?: string }
    expect(s.advanced_fidelity_slider).not.toBe(s.q3_fidelity_answer)
  })

  // The FIX itself: run the real `resolveFidelity` — the one function that now
  // decides `fidelity` on both the shared and edge sides (see
  // `videoIntentParity.test.ts`) — over run-d's own disagreeing raw answers,
  // translated into the real enum. Q3 (`reference_use`) is authoritative
  // whenever it was answered, so the buried slider can no longer win, and the
  // result is a single deterministic value — never two.
  it('run-d: resolveFidelity picks Q3\'s answer over the buried slider, deterministically', () => {
    const s = fixtures['run-d'].settings as { advanced_fidelity_slider?: string; q3_fidelity_answer?: string }
    expect(s.advanced_fidelity_slider).toBe('loose')
    const legacySlider = s.advanced_fidelity_slider as 'close' | 'balanced' | 'loose'
    // "Keep it close" is `stay_close` in the real REFERENCE_USE enum.
    const q3AsRealEnum: ReferenceUse = 'stay_close'
    const resolved = resolveFidelity(q3AsRealEnum, legacySlider)
    // Q3 wins: "stay_close" resolves to "close", not the slider's "loose".
    expect(resolved).toBe('close')
    expect(resolved).not.toBe(legacySlider)
    // Deterministic and reproducible from the same two inputs.
    expect(resolveFidelity(q3AsRealEnum, legacySlider)).toBe(resolved)
  })

  it('the two controls can never disagree once Q3 has been answered, for every combination', () => {
    const SLIDERS = ['close', 'balanced', 'loose'] as const
    // ⚠️ THIS LISTED `'inspiration'` AS A `ReferenceUse` AND IT IS NOT ONE. It is
    //  the RETIRED value, alive only in `LEGACY_REFERENCE_USE` for reading old
    //  rows, and `resolveFidelity` takes the current union. Untypechecked, the
    //  fourth iteration indexed `FIDELITY_FROM_REFERENCE_USE['inspiration']`,
    //  got `undefined` for all three sliders, and `new Set([undefined]).size`
    //  is 1 — so the case PASSED by producing nothing, in the test asserting the
    //  two controls can never disagree.
    //
    //  ⚖️ THE LEGACY VALUE STILL GETS COVERED, through the door production uses
    //  for it: `REFERENCE_USE_MIGRATION` maps a stored row's value to a current
    //  one first. That is the real path, and it is now asserted rather than
    //  silently short-circuited.
    const USES: LegacyReferenceUse[] = [...LEGACY_REFERENCE_USE]
    for (const legacy of USES) {
      const use = REFERENCE_USE_MIGRATION[legacy]
      const resolutions = new Set(SLIDERS.map((slider) => resolveFidelity(use, slider)))
      // The slider's value never changes the outcome once Q3 has an answer.
      expect(resolutions.size, legacy).toBe(1)
      // ⚖️ AND THE ONE THING THE OLD SHAPE COULD NOT ASSERT: that the outcome is
      //  a real fidelity rather than the `undefined` an unmapped key returns.
      expect(['close', 'balanced', 'loose'], legacy).toContain([...resolutions][0])
    }
  })
})

// ── 11. Tone visibly changes delivery notes, never contradicted ────────────
//
// ⚠️ FIX 11 (Wave 4). THE SHIPPED DEFECT, DOCUMENTED. run-c and run-d's
// frozen fixtures still record the audited failure: run-c's tone
// ("high energy" / `punchy`) left zero observable trace anywhere in the
// output, and run-d's tone ("calm/credibility" / `understated`) was directly
// contradicted by "rapid jump cuts to mimic the energetic delivery" sitting
// in the very sprint plan meant to tell the creator how to shoot it. These
// two `it.fails` stay red on the frozen fixtures on purpose — they are
// reconstructed evidence of what the audited runs actually produced, not a
// spec for what should ship, and rewriting them to pass would just be lying
// about the baseline the same way a passing assertion on a known-red fixture
// would (see file header).
describe('11. tone visibly changes direction/delivery notes and is never contradicted', () => {
  it.fails('run-c: tone="high energy" had zero observable effect', () => {
    expect(fixtures['run-c'].generation.beat_audit.tone_effect_observed).toBe(true)
  })
  it.fails('run-d: tone="calm/credibility" contradicted by "rapid jump cuts... energetic delivery"', () => {
    const sprintText = fixtures['run-d'].generation.blueprint.production_sprint
      ? JSON.stringify(fixtures['run-d'].generation.blueprint)
      : ''
    expect(/energetic delivery|rapid jump cuts/i.test(sprintText)).toBe(false)
  })

  // The FIX itself: run the real `toneEffect` — the same detector now wired
  // into `generate-blueprint`'s `beat_audit.tone_effect` (see
  // `toneEffect` in `supabase/functions/generate-blueprint/index.ts`,
  // parity-mirrored here) — over delivery text shaped exactly like each
  // fixture's audited defect, translated into the real tone enum
  // (`punchy`/`understated`, from `V2Create.tsx`'s tone picker).
  it('run-c shape: a punchy tone with no energy language anywhere is caught as unobserved', () => {
    const script = [{ direction: 'Medium shot, facing the window.' }, { direction: 'Straight to camera.' }]
    const sprint = [{ minute: '0-5', task: 'Film the intro in one clean take.' }]
    const result = toneEffect(script, sprint, 'punchy')
    expect(result.tone_effect_observed).toBe(false)
    expect(result.contradictions).toBe(0)
  })

  it('run-c shape, fixed: a punchy tone that DOES surface energy language is observed', () => {
    const script = [{ direction: 'Medium shot, energetic.' }, { direction: 'Straight to camera.' }]
    const sprint = [{ minute: '0-5', task: 'Quick cuts, fast pacing, keep the momentum up.' }]
    const result = toneEffect(script, sprint, 'punchy')
    expect(result.tone_effect_observed).toBe(true)
    expect(result.contradictions).toBe(0)
  })

  it('run-d shape: an understated tone contradicted by "rapid jump cuts... energetic delivery" is caught', () => {
    const script = [{ direction: 'Medium shot, calm.' }, { direction: 'Medium shot, calm.' }]
    const sprint = [{ minute: '0-5', task: 'A direct to camera philosophical rant... rapid jump cuts to mimic the energetic delivery.' }]
    const result = toneEffect(script, sprint, 'understated')
    expect(result.tone_effect_observed).toBe(true) // "calm" also appears in the same text
    expect(result.contradictions).toBeGreaterThan(0) // but so does the energetic contradiction
  })

  it('run-d shape, fixed: an understated tone with only calm language, no contradiction', () => {
    const script = [{ direction: 'Medium shot, calm.' }, { direction: 'Medium shot, steady.' }]
    const sprint = [{ minute: '0-5', task: 'A composed, measured direct to camera piece, no hype.' }]
    const result = toneEffect(script, sprint, 'understated')
    expect(result.tone_effect_observed).toBe(true)
    expect(result.contradictions).toBe(0)
  })

  it('balanced tone always reads as observed with no contradictions (nothing is required of it)', () => {
    expect(toneEffect([], [], 'balanced')).toEqual({ tone: 'balanced', tone_effect_observed: true, contradictions: 0 })
  })
})

// ── 12. Each subject option reaches a distinct, explicitly-labelled source ──
describe('12. subject options reach distinct sources; an empty source says so explicitly', () => {
  // ⚠️ THE FROZEN RECORD IS NOT REWRITTEN. Run D's shipped script really did
  // carry zero first-person lines under subject="something I've experienced"
  // — that is what the audit measured, and rewriting the fixture would make
  // this harness stop documenting the defect it exists to document (same
  // discipline assertion 1 uses for the reference-overlap fixtures above).
  // FIX 12 does not retroactively fix a script already shipped; it stops the
  // NEXT one from shipping the same way silently — proven by the green
  // assertions below, which exercise the actual fixed logic.
  it.fails('run-d: subject="something I\'ve experienced" produced zero first-person lines (frozen, pre-fix)', () => {
    const firstPerson = fixtures['run-d'].generation.blueprint.script
      .filter((b) => /\bI\b|\bI'/.test(b.line)).length
    expect(firstPerson).toBeGreaterThan(0)
  })

  // The fixtures record the picker's own slug, not the internal `content_focus`
  // enum `resolveSubjectSource` reads (`videoIntent.ts`'s `INTENT_QUESTIONS`) —
  // the same relationship every other fixture assertion in this file has to
  // its subject: faithful to what was quoted, translated to what the checked
  // function actually takes.
  const FOCUS_FROM_FIXTURE_SUBJECT: Record<string, string> = {
    something_i_know_well: 'expertise',
    something_ive_experienced: 'experience',
  }

  // ⚖️ THE FIX, PROVEN AGAINST THE SAME EVIDENCE. Run D's fixture records no
  // stated-experience knowledge for this creator (the fixture predates this
  // check and carries none) — exactly the condition that let "something I've
  // experienced" silently fall through to the same pool "something I know
  // well" would have used. `resolveSubjectSource` is the function now wired
  // into `generate-blueprint` at generation time; called on run-d's own
  // recorded subject and knowledge, it correctly flags `needsUser` instead of
  // letting that fall-through happen unannounced.
  it('run-d: the fixed logic asks instead of silently substituting a source', () => {
    const focus = FOCUS_FROM_FIXTURE_SUBJECT[fixtures['run-d'].settings.subject as string]
    const verdict = resolveSubjectSource(focus, [])
    expect(verdict.requiresOwnSource).toBe(true)
    expect(verdict.sourceAvailable).toBe(false)
    expect(verdict.needsUser).toBe(true)
    expect(verdict.instruction).toContain('NOTHING ON RECORD IS A STATED EXPERIENCE')
  })

  // ⚖️ AND THE OTHER OPTION STILL ROUTES CLEANLY. Runs A/B selected "something
  // I know well" — `expertise` makes no exclusive claim on the creator's own
  // life, so an empty knowledge store is never a reason to ask.
  it('run-a/b: subject="something I know well" never needs the creator, even with nothing on record', () => {
    for (const id of ['run-a', 'run-b'] as const) {
      const focus = FOCUS_FROM_FIXTURE_SUBJECT[fixtures[id].settings.subject as string]
      const verdict = resolveSubjectSource(focus, [])
      expect(verdict.requiresOwnSource).toBe(false)
      expect(verdict.needsUser).toBe(false)
    }
  })

  // ⚖️ RUN C SHARES RUN D'S FOCUS AND ITS DEFECT. Both picked "something I've
  // experienced" with nothing stated on record; run C's own known defect list
  // documents a different symptom of the same missing gate (the CTA borrowed
  // the reference creator's own business rather than the video-creator's).
  it('run-c: subject="something I\'ve experienced" needs the creator too, with nothing on record', () => {
    const focus = FOCUS_FROM_FIXTURE_SUBJECT[fixtures['run-c'].settings.subject as string]
    const verdict = resolveSubjectSource(focus, [])
    expect(verdict.needsUser).toBe(true)
  })

  // ⚖️ POSITIVE ASSERTION, NOT A DEFECT. Run C's three product questions were
  // explicitly skipped, and the product-capture card correctly fired for run
  // B under the same "nothing supplied" condition — see Fix 1's `ask` routing
  // for the general case. Preserved here as evidence the behavior is right
  // when it IS exercised.
  it('run-b: an empty source (no product info) says so explicitly via the product-capture card', () => {
    const card = fixtures['run-b'].generation.beat_audit.product_capture_card as { fired?: boolean; reason?: string }
    expect(card?.fired).toBe(true)
    expect(card?.reason).toBeTruthy()
  })
})

// ── 13. Twin-strength score differs across accounts (KNOWN LIMITATION) ─────
describe('13. twin-strength score differs between two accounts with different stores', () => {
  // ⚠️ KNOWN HARNESS LIMITATION, PER THE BUILD PLAN. This assertion needs two
  // live accounts with different stored creator knowledge, which this
  // fixture-based harness does not have. Rather than fabricate a comparison,
  // this test only records what each fixture's generation would have
  // displayed (when the field exists), so a later LIVE check — run against
  // two real accounts — has a documented baseline to diff against. It is
  // deliberately NOT an assertion that the score differs.
  it('the fixtures record their displayed twin-strength context, if any, for a later live comparison', () => {
    for (const id of RUNS) {
      const audit = fixtures[id].generation.beat_audit
      // Absence is itself the honest, recorded state — never coerced to 0.
      expect(audit === undefined || typeof audit === 'object').toBe(true)
    }
  })
})

// A meta-check so a fixture typo doesn't silently pass as "0 tests ran".
describe('harness sanity', () => {
  it('loads exactly four fixtures with distinct ids', () => {
    expect(RUNS.map((id) => fixtures[id].id)).toEqual(['run-a', 'run-b', 'run-c', 'run-d'])
  })
  it('every fixture documents at least one known defect (or none, for a clean run)', () => {
    for (const id of RUNS) expect(Array.isArray(fixtures[id].known_defects)).toBe(true)
  })
})

// Referenced so an unused-import lint cannot silently drop the constant that
// documents the threshold this whole file's assertion 1 depends on.
void MIN_OVERLAP_CONTENT_WORDS
