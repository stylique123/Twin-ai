// Blueprint → RecordingScript adapter.
//
// Turns the existing AI Blueprint (reference read + hook options + script +
// shot list + captions) into ONE Recording Script that drives every V2 module.
// Deterministic and invariant-clean: the hook lands once in scene 1, every
// talking line becomes a contiguous talking scene with a clean cut, b-roll
// moments from the shot list become silent insert scenes, and a final CTA scene
// closes it. No module ever re-derives boundaries after this.

import {
  declaredClipOf, isWhollyPlaceholder, stripDeclaredClips, type ClipMedium,
} from './containerResolution.js'
import { hookRemainder } from './script/hookRemainder.js'
import type { Blueprint } from './types'
import {
  type RecordingScene,
  type RecordingScript,
  type WpmPreset,
  DEFAULT_WPM,
  DEFAULT_ASK_SEC,
  estimateDurationSec,
  totalDurationSec,
} from './recordingScript'

const BROLL_HINT = /(b-?roll|insert|cutaway|show|overlay|screen|demo|product)/i

/**
 * Is this shot a SILENT CUTAWAY? Its own declared type answers first.
 *
 * ⚠️ THIS USED TO BE A REGEX ON THE SHOT'S NAME, AND THE NAME IS AN ORDINAL.
 * Measured over all 821 production shots that carry a `shot_list`:
 *
 *   shots declared `shot_type: 'b_roll'` ................... 37
 *   ...whose `shot` field is nothing but digits ............ 30 of 37
 *   shots with NO declared type ............................ 101
 *   every shot, of every type, with a non-empty `notes` .... 821 of 821
 *
 * The writer numbers its shots — `shot: "1"`, `"2"`, `"3"` — and puts the
 * description in `notes`. So `BROLL_HINT.test(s.shot)` was matching a word
 * pattern against an integer, and the only signal left was `framing`. What
 * that regex actually selected:
 *
 *   declared `b_roll` it MISSED ............................ 13 of 37
 *   `talking_head` it pulled in as a silent insert ......... 43
 *   `cover_frame` — the thumbnail — it pulled in ........... 4
 *
 * 47 of the 71 shots it chose were wrong by the model's own label, and it
 * dropped a third of the real ones. A missed cutaway is a shot the creator is
 * never told to film; an admitted talking_head is a beat turned silent.
 *
 * ⚖️ THE SAME ARGUMENT `performedShots` ALREADY MAKES. `shot_type` is a
 * declared field, not a guess read off a name. That function's comment
 * declined to key b-roll on the type because "production carries ZERO shots
 * with that type" — true when it was measured, and no longer true: 37.
 *
 * ⚖️ THE REGEX IS KEPT, AND ONLY WHERE IT IS THE ONLY THING THERE IS. 101
 * shots declare no type at all. For those nothing has changed. A declared type
 * is believed in BOTH directions — `talking_head` and `cover_frame` are
 * refused even when their framing says "overlay", which is the 47.
 */
export function isBrollShot(
  shot: { shot?: string; framing?: string; shot_type?: string } | null | undefined,
): boolean {
  if (!shot) return false
  if (shot.shot_type === 'b_roll') return true
  if (shot.shot_type === 'talking_head' || shot.shot_type === 'cover_frame' || shot.shot_type === 'close_up') return false
  return BROLL_HINT.test(shot.shot || '') || BROLL_HINT.test(shot.framing || '')
}

/**
 * The on-screen caption for a silent cutaway — or nothing, which is honest.
 *
 * ⚠️ EIGHT PRODUCTION CARDS WERE TITLED WITH A NUMBER. `caption_text` is the
 * heading `SilentCard` renders, and it was built from `shot.shot`, the
 * ordinal: creators opened the script and read a card whose title was "2",
 * "4", "6". `captionFromLine` cannot help — seven words of "6" is "6".
 *
 * ⚖️ AND THE FALLBACK IS EMPTY, NOT `notes`. `notes` is already rendered, as
 * the "Where to film" row. Promoting it to the title too would print the same
 * sentence twice on one card — the repetition `Guidance` exists to avoid.
 * `SilentCard` renders `caption_text || 'Cutaway'`, so an empty string gives a
 * card that says "Cutaway" above a real instruction, and every piece of
 * information appears exactly once. The call site keeps it out of
 * `pushCaption`, whose empty-fallback is the scene number the chip already
 * shows.
 */
export function brollCaption(shot: { shot?: string } | null | undefined): string {
  const named = (shot?.shot ?? '').trim()
  if (named === '' || /^\d+$/.test(named)) return ''
  return captionFromLine(named)
}

// Short on-screen caption from a spoken line: first ~7 words, no trailing punct.
function captionFromLine(line: string): string {
  const words = line.trim().replace(/\s+/g, ' ').split(' ')
  const head = words.slice(0, 7).join(' ')
  return head.replace(/[.,;:!?]+$/, '')
}

/**
 * The shots that correspond to a SPOKEN BEAT, in beat order.
 *
 * ⚠️⚠️ `shot_list` IS NOT PARALLEL TO `script`, AND INDEXING IT AS IF IT WERE
 * SHIFTED EVERY FRAMING ON MOST RUNS. Measured on all 13 production generations
 * of 2026-09-10:
 *
 *   shot_list length = script length + 1 .................. 13 of 13
 *   shots with shot_type 'cover_frame' .................... exactly 1 per run
 *   that cover frame sits at INDEX 0 ...................... 9 of 13
 *   ...and at the LAST index ............................. 4 of 13
 *
 * A cover frame is the thumbnail still. It is not a beat anybody performs, and
 * its position is not stable. So on the 9 runs where it came first, every
 * `framingFor(i)` read the shot BEFORE the beat it was describing: the hook got
 * the thumbnail's framing, beat two got the hook's, and so on to the end.
 *
 * ⚖️ THIS IS THE EVIDENCE THE PREVIOUS CHANGE SAID IT DID NOT HAVE. The comment
 * at the `framingFor(i + 1, ...)` call site reads "this indexes `shot_list`, a
 * DIFFERENT array from `script`, whose alignment with the script is its own
 * question and not one this change has evidence about". It was right to stop
 * there. The numbers above are that question answered.
 *
 * ⚖️ STRUCTURAL, NOT A NAME HEURISTIC. `shot_type` is a declared field and it
 * separates the two populations exactly — 74 'talking_head' against 13
 * 'cover_frame', and no 'cover_frame' whose name lacks the word. A rule keyed on
 * the shot's TEXT would be a guess written down; this is the model's own label.
 *
 * ⚖️ AND ONLY `cover_frame` IS EXCLUDED. `b_roll` is left in place on purpose:
 * a cutaway is still a shot somebody performs, so it belongs in this list.
 *
 * ⚠️ THIS PARAGRAPH USED TO READ "production carries ZERO shots with that type,
 * and the b-roll extraction below keys on a NAME heuristic rather than the
 * type, so moving it would be a second change with no evidence". Both halves
 * have since expired. Production now carries 37 shots declared `b_roll`, and
 * `isBrollShot` keys on the declared type rather than the name — the second
 * change, with the evidence, written down there. A measurement is only true on
 * the day it is taken; this one is left here because it was load-bearing.
 */
export function performedShots(blueprint: Blueprint): NonNullable<Blueprint['shot_list']> {
  return (blueprint.shot_list ?? []).filter((s) => s?.shot_type !== 'cover_frame')
}

const SETUPS = new WeakMap<object, Map<object, SceneSetup>>()
/** Beat → its set-up, built once per blueprint. */
function setupsFor(blueprint: Blueprint): Map<object, SceneSetup> {
  const hit = SETUPS.get(blueprint as object)
  if (hit) return hit
  const beats = (Array.isArray(blueprint.script) ? blueprint.script : []) as Array<Record<string, unknown>>
  const built = buildSceneSetups(beats)
  const m = new Map<object, SceneSetup>()
  beats.forEach((b, i) => { if (b && typeof b === 'object') m.set(b, readSceneSetup(b.setup) ?? built[i]) })
  SETUPS.set(blueprint as object, m)
  return m
}

function framingFor(
  i: number,
  blueprint: Blueprint,
  seg?: {
    background?: string; action_posing?: string; direction?: string
    location?: string; broll_request?: string; editor_intent?: string; wardrobe?: string
    line?: string; shown_job?: string
  },
): { camera_framing: string; background: string; movement: string; shows: string | null; setup: SceneSetup | null } {
  // ⚠️ COFFEE REPORT 1.3: direction differed between the teleprompter and the
  // shot list on three of four scenes. Position is not a pairing — a silent
  // cutaway row shifts every index after it — so the shot that QUOTES this
  // beat's line is the one it is filmed as; position is the fallback.
  const performed = performedShots(blueprint)
  const said = typeof seg?.line === 'string' ? seg.line.trim() : ''
  const shot = (said !== '' ? performed.find((s) => typeof s?.spoken_text === 'string' && s.spoken_text.trim() === said) : undefined)
    ?? performed[i]
  // WHAT THE CREATOR READS WHILE STANDING IN THE ROOM (§5c + §5d).
  //
  // `placeToStand` returns `location` when the beat has one and the pre-split
  // `background` string when that is all there is — and NEVER `broll_request`
  // or `editor_intent`, which are the two that produced "be in real footage of
  // a dusty living room being framed out". No fallback chain may reach them.
  //
  // The palette is stripped on the way through rather than warned about, for
  // §5d's reason: the leak now rationalises itself, so there is nothing left to
  // tune. A shot-list note is stripped too — it lands in the same field a person
  // performs, so it is the same instruction whatever wrote it.
  const stand = placeToStand(readShotDirection(seg)) ?? stripPalette(shot?.notes)
  // The beat's declared job (owner spec 2026-10-01): what the camera does, and
  // its default shot when the shot list did not name one.
  const job = isShownJob(seg?.shown_job) ? seg.shown_job : null
  // SET UP THIS SCENE (sceneSetup.ts): the stored one, or, for a script made
  // before it existed, the same rules built here, so every scene has one.
  const setup = seg ? setupsFor(blueprint).get(seg as object) ?? null : null
  return {
    setup,
    shows: job ? SHOWN_JOB_LABEL[job] : null,
    camera_framing: shot?.framing?.trim() || (job ? SHOWN_JOB_SHOT[job] : '') || 'Chest-up shot',
    background: setup?.place || stand || 'Clean, well-lit background',
    // Movement/expression comes from the beat's action_posing (gestures + face), not a
    // fixed default, so the card actually guides how to perform the scene.
    movement: seg?.action_posing?.trim() || 'Look at camera, natural energy',
  }
}

import { readBeatPlan, beatDurationSec, purposeAt, type PlannedBeat } from './beatPlan'
import { ctaMechanismIn, isTemplateCta } from './cta'
import { blueprintCountIssues, type MechanismIssue } from './referenceMechanism'
import { placeToStand, readShotDirection, stripPalette } from './shotDirection'
import { isShownJob, SHOWN_JOB_LABEL, SHOWN_JOB_SHOT } from './script/shownJob'
import { buildSceneSetups, readSceneSetup, type SceneSetup } from './script/sceneSetup'

export interface BuildRecordingScriptInput {
  generationId: string
  blueprint: Blueprint
  selectedHook?: string | null
  platform?: string
  wpm?: WpmPreset
  /** The creator's OWN recurring CTAs, from `voice_profile.recurring_ctas`.
   *
   *  ⚠️ USED ONLY WHEN THE SCRIPT ITSELF ASKS FOR NOTHING, and never in
   *  preference to a line the writer produced. These are sentences this person
   *  has actually said — "in bio!!", "have you ever thought about starting a
   *  small business?" — so a script that needs an ending gets THEIR ending
   *  rather than a default one nobody wrote. */
  creatorCtas?: readonly string[] | null
}

/**
 * THE COUNT CONTRACT, CHECKED AT THE LAST MOMENT IT IS STILL FREE (§5d).
 *
 * This adapter is where a blueprint stops being a document and becomes the
 * thing a person reads off a teleprompter, so it is the last point at which a
 * broken count can be caught before it is broken OUT LOUD, on camera.
 *
 * It reports rather than repairs. Deleting a beat to make the numbers agree
 * would silently ship a shorter video than the creator was promised, and
 * rewriting the hook here would put this module in the writing business — the
 * thing §3's ownership matrix exists to prevent. The caller decides.
 */
export function recordingScriptCountIssues(blueprint: Blueprint): MechanismIssue[] {
  return blueprintCountIssues(blueprint as unknown as Parameters<typeof blueprintCountIssues>[0])
}

export function buildRecordingScript(input: BuildRecordingScriptInput): RecordingScript {
  const { generationId, blueprint } = input
  const wpm = input.wpm ?? DEFAULT_WPM
  const hook = (input.selectedHook || blueprint.hook_options?.[0] || blueprint.script?.[0]?.line || '').trim()
  const platform = input.platform || blueprint.reference_read?.platform || 'reels'

  // THE DECIDED LENGTHS, when the model returned a plan that lines up with the
  // script. Read once against the script's own length: a plan that disagrees is
  // refused whole rather than mapped by guesswork, so every scene falls back to
  // the estimator together instead of some scenes silently taking a target that
  // belongs to a different beat.
  const beatPlan: PlannedBeat[] | null = readBeatPlan(
    (blueprint as { beat_plan?: unknown }).beat_plan,
    Array.isArray(blueprint.script) ? blueprint.script.length : 0,
  )

  const scenes: RecordingScene[] = []
  const usedCaptions = new Set<string>()
  const pushCaption = (base: string, n: number): string => {
    let c = base || `Scene ${n}`
    let key = c.toLowerCase()
    if (usedCaptions.has(key)) { c = `${c} ·`; key = c.toLowerCase() } // keep captions unique
    usedCaptions.add(key)
    return c
  }

  // Scene 1 — the hook (talking head), exactly once.
  scenes.push({
    scene_number: 1,
    scene_type: 'talking_head',
    purpose: 'Open with the hook so people keep watching',
    dialogue: hook,
    duration_sec: estimateDurationSec(hook, wpm),
    ...framingFor(0, blueprint, blueprint.script?.[0]),
    caption_text: pushCaption(captionFromLine(hook), 1),
    pause_after: true,
    show_in_teleprompter: true,
  })

  // Remaining script lines → talking scenes. The hook is already scene 1, so we
  // must drop ANY script line that is the hook — the common bug is the script's
  // opening line being a *reworded* version of the selected hook (so a plain
  // substring match misses it and the creator hears the hook twice). We catch it
  // three ways: a "Hook"/"Opener" section label, an exact prefix match, or strong
  // word-overlap with the hook.
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
  const hookWords = new Set(norm(hook).slice(0, 8))
  const looksLikeHook = (line: string): boolean => {
    const lw = norm(line).slice(0, 8)
    if (!lw.length) return false
    const overlap = lw.filter((w) => hookWords.has(w)).length
    return overlap >= Math.min(4, Math.ceil(lw.length * 0.6))
  }
  // A bracket-only token ("[Hook Option 1]", "[Insert selected hook…]") is a
  // broken placeholder, never real dialogue — drop it so it can't reach the
  // teleprompter or the worker's caption pass.
  //
  // `isWhollyPlaceholder` is now the ONE authority for that judgement. The copy
  // that lived here did not trim, so a line with a leading space was a
  // placeholder on the plan screen and real dialogue in the recorder — and it
  // treated `[SHOW: …]` as a placeholder, which would drop a declared clip.
  // The model is instructed to write a CTA beat in the script, pointing at the
  // creator's real offer, and explicitly NOT to write "follow for more". So the
  // spoken CTA already exists in `script` — it must be held aside here rather
  // than left in the body, or the video ends on a plain talking scene and then
  // a SECOND, appended ending.
  //
  // "Re-hook" must not match: it is a mid-script beat, and treating it as the
  // ending would move the middle of the video to the end. `\bhook\b` is checked
  // before the CTA test for exactly that reason.
  const isCtaSection = (section: string): boolean =>
    /\b(cta|call[ -]?to[ -]?action|outro|closing|sign[ -]?off)\b/i.test(section)

  // ⚠️ THE PLAN IS INDEXED BY THE SCRIPT, SO THE SOURCE INDEX MUST SURVIVE THE
  // FILTER. `readBeatPlan` aligns the plan one-to-one with `blueprint.script`,
  // and refuses a plan of a different length WHOLE rather than mapping it by
  // guesswork — precisely so no scene can take a target belonging to a
  // different beat. This filter then drops the hook, the empty lines, the
  // placeholders and (below) the CTA, and the first version indexed the plan by
  // position in what SURVIVED. So every scene took the target of an earlier
  // beat, by an offset that varies per script:
  //
  //   hook   planned  3s → filtered out, got the estimator
  //   setup  planned 11s → took the HOOK's 3s
  //   proof  planned 22s → took the SETUP's 11s
  //   cta    planned  5s → held aside, got the estimator
  //
  // The module's whole-refusal rule was intact and the caller reintroduced the
  // exact defect it exists to prevent: a creator told to speak for three
  // seconds on a beat planned for eleven, with nothing indicating anything went
  // wrong. Carrying `idx` is what makes beat *i* mean script entry *i* again.
  let hookIdx: number | null = null
  const usable: Array<{ seg: Blueprint['script'][number]; idx: number }> = []
  ;(blueprint.script ?? []).forEach((seg, idx) => {
    const l = (seg.line || '').trim()
    // ⚠️ AN EMPTY LINE WITH A QUESTION IS NOT AN EMPTY BEAT. This is the FIRST
    // of two places a blank line was dropped, and the earlier one: the beat
    // never reached the scene loop at all. `beatAsk` blanks `line` on purpose
    // when the writer refused a beat and offered no usable scaffold, so the
    // beat that most needs the creator was the one deleted before they could
    // be asked.
    const hasAsk = typeof seg.ask === 'string' && seg.ask.trim() !== ''
    if (!l && !hasAsk) return
    if (l && isWhollyPlaceholder(l)) return
    // ⚠️ A RE-HOOK IS NOT THE HOOK, AND THE WORD IS INSIDE THE WORD.
    //
    // MEASURED ON A REAL GENERATION. Blueprint a98bf712 labelled its fourth
    // beat "Rehook Point C" — the third of three ways the video promised. This
    // filter's `/hook/i` matched that label, so the beat was not merely
    // demoted: `hookIdx` was already 0, so the branch returned and the line
    // never became a scene at all. The creator read a teleprompter that
    // promised three and delivered two, and the panel below still listed the
    // third — which is how it was spotted.
    //
    // The writer is INSTRUCTED to produce this beat ("include the mid-video
    // re-hook beat so the middle never sags"), the mechanism record carries
    // `rehookAfterItem` to place it, and the adapter deleted it on arrival.
    //
    // MEASURED ACROSS PRODUCTION: 25 of 40 blueprints carry a re-hook beat —
    // "Re-hook" (20), "Rehook" (3), "Re-hook (Myth 2 Intro)", "Rehook Point C".
    // Every one of them lost that beat on the way to the teleprompter.
    //
    // ⚖️ TESTED BEFORE THE HOOK TEST, NOT FOLDED INTO IT. "Re-hook" must win
    // over "hook" regardless of how the label is spelled, and a hyphen makes
    // `\bhook\b` match again — so the exclusion is stated once, positively,
    // rather than encoded as a cleverer boundary. It is kept even though the
    // first-beat rule below would also spare it: "a re-hook is never the hook"
    // is a different claim from "only the opening beat can be the hook", and
    // both are true.
    // ⚖️ AND THE LABEL RULE ONLY APPLIES TO THE OPENING BEAT.
    //
    // The section test was doing two jobs and only one of them was sound.
    // Scene 1 displaces exactly ONE script entry — the one it speaks — and a
    // beat in the middle is not that entry no matter what its label says. So a
    // label may only retire a beat while nothing has been spoken yet;
    // `looksLikeHook` still runs everywhere, because a REWORDED duplicate of
    // the hook is a real duplicate wherever it appears, and catching that is
    // what the filter was written for.
    //
    // MEASURED: this deleted a second beat too. A blueprint labelled its
    // second beat "Hook Qualification" — "If your brand relies on online
    // sales, you need to see this" — words that appear nowhere in the hook.
    // Deleted for the word in its name.
    const rehook = /\bre[\s-]?hook/i.test(seg.section || '')
    // ⚠️ "NOTHING KEPT YET" IS NOT ENOUGH — the hook beat itself is not kept,
    // so after it is retired `usable` is still empty and the NEXT beat looked
    // like the opening one too. That is exactly how "Hook Qualification" at
    // position two was deleted. The opening slot is claimed once, and
    // `hookIdx` is the record of it having been claimed.
    const isFirstUsable = usable.length === 0 && hookIdx === null
    const labelledHook = !rehook && isFirstUsable && /hook|opener/i.test(seg.section || '')
    if (labelledHook || looksLikeHook(l)) {
      // The FIRST hook-like line is the one scene 1 displaced; a later one is a
      // re-hook whose plan entry is not scene 1's to take.
      if (hookIdx === null) hookIdx = idx
      // ⚠️⚠️ AND THE BEAT MAY HAVE SAID MORE THAN THE HOOK. Measured on all
      // three of the owner's 2026-09-20 runs: the opening beat is the hook
      // sentence FOLLOWED BY a second, entirely new one. Dropping the whole
      // beat removed a line the writer wrote to be spoken — and the shot card,
      // which quotes `script[]`, went on showing it. That is the report "the
      // shot list carries an extra sentence": the shot list was right and the
      // teleprompter was short.
      //
      // ⚖️ THE HOOK STILL SPEAKS ONCE. Only the part past it survives, and
      // only when `hookRemainder` is certain of the split — see its header for
      // the shapes it deliberately declines. When it returns nothing, this is
      // the same unconditional drop it has always been.
      const rest = hookRemainder(l, looksLikeHook)
      // ⚠️ ITEM 35: A HEADERLESS, MID-SENTENCE SCENE THAT REPEATED A LATER ONE.
      // The remainder becomes its own scene under the hook's label, so it must
      // be a whole sentence (not a split after "Dr." or a comma) and must not
      // be words a later beat already says — otherwise the creator reads a
      // fragment, then reads it again.
      const restNorm = rest.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      const saidLater = restNorm !== '' && (blueprint.script ?? []).some((other, j) => j > idx
        && String(other?.line ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').includes(restNorm))
      const whole = /^["'“‘(]?[A-Z0-9]/.test(rest)
      if (rest !== '' && whole && !saidLater) usable.push({ seg: { ...seg, line: rest }, idx })
      return
    }
    usable.push({ seg, idx })
  })

  // ⚠️ AND THE HOOK GETS THE TARGET THAT WAS PLANNED FOR IT — THE TARGET ONLY.
  // Scene 1 is built above, before `looksLikeHook` exists to say WHICH script
  // entry it displaced, so the decided target sat in the plan unused. The hook
  // is the beat where length matters most: it is the only one whose overrun
  // costs the whole video.
  //
  // ⚠️ AND IT NO LONGER OVERWRITES `duration_sec`. This assigned BOTH fields the
  // same number, which made `sceneOverrunSec` — (live − target) — exactly 0 for
  // the hook on every freshly generated script. `overrunWorthShowing(0)` is
  // false, so `BeatLength` took its bare branch and rendered "8s beat" with no
  // drift line, forever, on a hook of any length. The drift indicator was not
  // unwired from the surface; it was wired to a value defined to agree with
  // itself, and it could only ever come alive after a creator edited the line
  // (`applyDialogueEdit` re-estimates from words). MEASURED: run G shipped a
  // twelve-word CTA labelled "28s beat" with no drift line, and six of seven
  // audited runs show the same silence.
  //
  // ⚖️ TWO FIELDS, TWO MEANINGS, AND THEY MUST BE ALLOWED TO DISAGREE.
  // `target_sec` is what the writer PLANNED; `duration_sec` is what the words
  // it actually wrote will TAKE. Seeding the second from the first destroys the
  // only comparison either one exists to support.
  //
  // ⚖️ PATCHED, NOT RE-ORDERED. Moving the hook push below the filter would put
  // the scene-numbering and the caption-uniqueness counter behind it too, for a
  // value that is one assignment. Silent when no plan entry applies: an absent
  // target means "no target", and `target_sec` stays off the scene rather than
  // arriving as a zero the recorder would read as a countdown.
  const plannedHook = hookIdx === null ? null : (beatPlan?.[hookIdx]?.targetSec ?? null)
  if (plannedHook !== null) {
    scenes[0].target_sec = plannedHook
  }
  // The LAST CTA-labelled beat, not the first: if the model labels more than
  // one, the ending is the one at the end.
  //
  // ⚠️ AND A LABEL IS NOT THE ONLY WAY A SCRIPT ENDS. Measured on two runs from
  // @theofferingmicrobakery: both scripts ended on a beat named `Payoff` that
  // already asked ("Tell me in the comments, what is the one scent note…" /
  // "…I will see you in the next video"), each with a planned target of 9 and
  // 12 seconds. Matching on the section name alone found no CTA, so a generic
  // "Follow for more" was appended as a SIXTH scene — unplanned, therefore no
  // beat length, and 1.5 seconds long by estimate. The creator reported exactly
  // that card. The words were never in their script.
  //
  // ⚖️ SO THE LAST BEAT COUNTS AS THE ENDING WHEN IT ASKS FOR SOMETHING, read
  // through `ctaMechanismIn` — the same `CTA_MECHANISMS` vocabulary the rest of
  // the CTA code reasons in, never a second private list of ending phrases.
  //
  // ⚖️ THE LAST BEAT ONLY, NOT ANY BEAT. A mid-script "comment below" is an
  // aside, and promoting it would move the middle of the video to the end —
  // the same failure the `\bhook\b` exclusion above exists to prevent.
  let ctaIdx = -1
  for (let i = usable.length - 1; i >= 0; i--) {
    if (isCtaSection(usable[i].seg.section || '')) { ctaIdx = i; break }
  }
  if (ctaIdx < 0 && usable.length > 0) {
    const last = usable.length - 1
    if (ctaMechanismIn(usable[last].seg.line || '') !== null) ctaIdx = last
  }
  const ctaBeat = ctaIdx >= 0 ? usable[ctaIdx] : null
  const body = ctaIdx >= 0 ? usable.filter((_, i) => i !== ctaIdx) : usable

  // A CLIP BELONGS TO THE LINE IT WAS WRITTEN INTO.
  //
  // The first pass made every declared clip its OWN silent scene. That stopped
  // the marker being read aloud — the defect it was written for — but it threw
  // away the one thing placement needs: which spoken words the clip plays over.
  // A clip scene is never filmed, so it has no recorded span, so nothing could
  // map it onto the finished timeline. The association WAS the answer, and
  // splitting the clip off destroyed it.
  //
  // So a clip rides on the SPOKEN scene instead. An embedded marker attaches to
  // the line it sits inside; a marker on its own line attaches to the NEXT
  // spoken line, because a cutaway plays while the creator keeps talking and
  // the words that follow are the ones it belongs under.
  //
  // A QUEUE, not a single slot, because two markers can arrive before the next
  // line and one overwriting the other loses a clip the creator was shown. One
  // clip per scene keeps `clip_label` singular and the matching unambiguous;
  // anything still queued at the end becomes its own silent beat rather than
  // being dropped, which is the honest outcome for a clip with no line to play
  // under.
  const pending: Array<{ label: string; medium: ClipMedium }> = []

  body.forEach(({ seg, idx }, i) => {
    const raw = (seg.line || '').trim()

    // A whole-line marker declares a clip and no words. Queued, not emitted.
    const whole = declaredClipOf(raw)
    if (whole) {
      pending.push({ label: whole.label, medium: whole.medium })
      return
    }

    // An embedded marker leaves the spoken words and declares its slot on them.
    const { text: line, clips } = stripDeclaredClips(raw)

    // ⚠️ THE QUESTION SURVIVES THE EMPTY LINE. `beatAsk` blanks `line` on
    // purpose when the writer refused a beat and offered no usable scaffold —
    // empty is honest where the refusal was not. But an empty dialogue was not
    // a scene, so that beat was DROPPED FROM THE RECORDING SCRIPT ENTIRELY:
    // the creator never saw the question, and the beat itself vanished between
    // the plan and the teleprompter.
    //
    // ⚠️ IT USED TO SHOW IN THE TELEPROMPTER AND A CREATOR READ IT MID-TAKE.
    // The reasoning below was "it is a spoken scene with nothing written, not a
    // silent one -- the creator speaks their OWN words, which is the entire
    // point of asking", so the question went on the prompter with `dialogue:
    // null`. That argument is right about the SCENE and wrong about the
    // PROMPTER: audited on a real session, the creator was recording when
    // "What was the situation right before this started?" appeared where her
    // next line should have been.
    //
    // ⚖️ SO THE SCENE STAYS AND THE PROMPTER LOSES IT. Deleting the beat was the
    // older defect and is not undone here -- it remains in the plan and the shot
    // list, carrying its question, where she can answer it with a keyboard. What
    // changes is that the thing she reads with a camera running contains only
    // words to say.
    //
    // ⚠️ AND THE CONSEQUENCE, STATED: she can no longer improvise this beat
    // during a take. Answering it in the editor first is the flow this assumes,
    // and it is the better one -- an unanswered beat is a question, not a cue.
    const ask = typeof seg.ask === 'string' && seg.ask.trim() !== '' ? seg.ask.trim() : null
    if (line === '') {
      if (ask) {
        const an = scenes.length + 1
        scenes.push({
          scene_number: an,
          scene_type: 'talking_head',
          purpose: purposeAt(beatPlan, idx) || seg.section?.trim() || 'Say this one in your own words',
          dialogue: null,
          ask,
          beat_index: idx,
          ...(typeof seg.ask_fact === 'string' && seg.ask_fact.trim() ? { ask_fact: seg.ask_fact.trim() } : {}),
          ...(typeof seg.ask_context === 'string' && seg.ask_context.trim() ? { ask_context: seg.ask_context.trim() } : {}),
          ...(typeof seg.ask_example === 'string' && seg.ask_example.trim() ? { ask_example: seg.ask_example.trim() } : {}),
          duration_sec: beatDurationSec(beatPlan, idx, DEFAULT_ASK_SEC),
          ...(beatPlan?.[idx]?.targetSec != null ? { target_sec: beatPlan[idx].targetSec } : {}),
          ...framingFor(i + 1, blueprint, seg),
          caption_text: pushCaption(captionFromLine(ask), an),
          pause_after: true,
          show_in_teleprompter: false,
        })
      }
      pending.push(...clips)
      return
    }

    // An embedded clip wins this line, because it names the words it sits
    // inside. Anything else it declared, and anything already queued, waits for
    // a line of its own.
    const attached = clips.length > 0 ? clips[0] : pending.shift()
    if (clips.length > 1) pending.push(...clips.slice(1))

    const n = scenes.length + 1
    const isBroll = BROLL_HINT.test(seg.direction || '') || BROLL_HINT.test(seg.section || '')
    scenes.push({
      scene_number: n,
      scene_type: isBroll ? 'product_demo' : 'talking_head',
      // WHAT THIS BEAT IS FOR, from the plan when there is one.
      //
      // ⚠️ `PlannedBeat.beat` WAS THE THIRD WRITE-ONLY FIELD OF FOUR. `section`
      // is a LABEL — "Setup", "Proof", "Re-hook" — and the card renders it under
      // a heading that promises a purpose. The plan's `beat` is the sentence the
      // model wrote when it was asked what the beat is FOR, which is the thing
      // the heading actually claims to be showing.
      //
      // ⚖️ THE LABEL STAYS AS THE FALLBACK. A section name is a weak purpose but
      // it is a true one, and it is what every blueprint written before the plan
      // existed has.
      purpose: purposeAt(beatPlan, idx) || seg.section?.trim() || 'Deliver the next point',
      dialogue: line,
      // ⚖️ CARRIED EVEN WHEN THERE IS A LINE. A usable scaffold gives the beat
      // real words AND still leaves one thing only the creator knows; showing
      // the scaffold without the question would hide what the blank is for.
      ...(ask ? { ask, beat_index: idx } : {}),
      // DECIDED, not derived — the plan's target when there is one, and the
      // words-over-speaking-rate estimate when there is not.
      // ⚠️ THE WORDS, NEVER THE PLAN. This read
      // `beatDurationSec(beatPlan, idx, estimateDurationSec(line, wpm))`, where
      // the word estimate was only the FALLBACK — so whenever the writer gave a
      // target (which it does for every beat) the scene's "live" length WAS the
      // target, and the drift the editor exists to show was structurally zero.
      duration_sec: estimateDurationSec(line, wpm),
      // Kept beside it, so an edit that stretches the line cannot erase what the
      // beat was planned to be.
      ...(beatPlan?.[idx]?.targetSec != null ? { target_sec: beatPlan[idx].targetSec } : {}),
      // ⚖️ STILL THE BODY POSITION, AND THE ALIGNMENT QUESTION IS NOW ANSWERED.
      // This comment used to end "whose alignment with the script is its own
      // question and not one this change has evidence about" — correctly, at the
      // time. The evidence arrived: on 13 of 13 production runs `shot_list` is
      // exactly one longer than `script`, that one is a `cover_frame` thumbnail,
      // and it sits FIRST on 9 of them — so this index was off by one on most
      // runs. `framingFor` now indexes `performedShots`, which drops it.
      ...framingFor(i + 1, blueprint, seg),
      caption_text: pushCaption(captionFromLine(line), n),
      pause_after: true,
      // STILL SPOKEN. The clip plays OVER these words rather than replacing
      // them — that is what a cutaway is, and the first pass got it backwards
      // by producing a silent beat where the creator should have kept talking.
      show_in_teleprompter: true,
      ...(attached ? { clip_label: attached.label, clip_medium: attached.medium } : {}),
    })
  })

  // Whatever is still queued had no line after it. It becomes its own silent
  // beat: declared, visible to the creator, and captured — just with nothing to
  // play under. Losing it silently would be worse than showing it late.
  for (const clip of pending) {
    const n = scenes.length + 1
    scenes.push({
      scene_number: n,
      scene_type: clip.medium === 'screen' ? 'screen_recording'
        : clip.medium === 'camera' ? 'product_demo' : 'b_roll',
      purpose: `Show: ${clip.label}`,
      dialogue: null,
      duration_sec: estimateDurationSec(null, wpm),
      camera_framing: clip.medium === 'screen' ? 'Screen capture'
        : clip.medium === 'camera' ? 'Hold it up to the camera' : 'To be decided',
      background: '',
      movement: '',
      caption_text: pushCaption(captionFromLine(clip.label), n),
      // Plan v7.1: the teleprompter HOLDS after a product or screen showing
      // beat, so she can finish the move before the next line scrolls in.
      pause_after: clip.medium === 'camera' || clip.medium === 'screen',
      show_in_teleprompter: false,
      clip_label: clip.label,
      clip_medium: clip.medium,
    })
  }

  // Pure b-roll inserts from shot_list entries flagged as cutaways (silent).
  const brollShots = (blueprint.shot_list ?? []).filter((s) => isBrollShot(s))
  brollShots.slice(0, 3).forEach((shot) => {
    const n = scenes.length + 1
    // ⚠️ NOT THROUGH `pushCaption` WHEN IT IS EMPTY. That helper's fallback is
    // `Scene ${n}` — and `SilentCard` already prints "Scene N" in its chip, so
    // routing an empty caption through it puts the same words on the card
    // twice. An empty string reaches `caption_text || 'Cutaway'` instead.
    const cap = brollCaption(shot)
    scenes.push({
      scene_number: n,
      scene_type: 'b_roll',
      purpose: 'Show this while talking to keep it visual',
      dialogue: null, // silent insert — never a teleprompter scene
      duration_sec: 2.5,
      camera_framing: shot.framing?.trim() || 'Cutaway',
      background: shot.notes?.trim() || '',
      movement: '',
      caption_text: cap === '' ? '' : pushCaption(cap, n),
      pause_after: false,
      show_in_teleprompter: false,
    })
  })

  // Final action (CTA) scene — the words the creator actually reads.
  //
  // THIS LINE USED TO BE A BUG THAT REACHED EVERY VIDEO EVER MADE:
  //
  //   const cta = blueprint.publish_plan?.[0]?.caption?.trim() || blueprint.reference_read?.format_label
  //     ? 'Follow for more like this'
  //     : 'Follow for more'
  //
  // `||` binds tighter than `?:`, so the whole `a || b` was the CONDITION and
  // the caption was never read. Both branches are string literals, so the
  // result was always one of two hardcoded lines — in practice always the
  // first, since a blueprint essentially always has one of those two fields.
  // Meanwhile the prompt spends a paragraph demanding a concrete CTA that
  // points at the creator's offer and explicitly forbidding "a generic follow
  // for more". The model wrote one. Nothing read it.
  //
  // The fix is not to repair the ternary — the source it reached for was wrong
  // too. `publish_plan[].caption` is the POST caption, the text typed into the
  // platform's caption box. Reading it aloud is a category error. The spoken
  // CTA is the CTA beat of the script, which is why it is held out of the body
  // above.
  //
  // ⚠️ THE "DELIBERATELY PLAIN FALLBACK" ARGUMENT IS OVERRULED, AND BY THE
  // REPORT ITSELF. It read: "a weak line the creator can see and rewrite is
  // better than a confident one that misstates their offer." Two production
  // runs disproved the premise. A creator reading a teleprompter says what is
  // in front of them — the same reasoning that produced an invented price —
  // and "Follow for more" appended to a script that had already asked a
  // question made the video end twice. A line nobody wrote is what generated
  // the complaint.
  //
  // ⚖️ SO THE ENDING IS THEIRS OR THERE ISN'T ONE:
  //   1. the script's own ask, when it has one (handled above);
  //   2. failing that, a CTA THIS CREATOR ACTUALLY SAYS, from their scan;
  //   3. failing that, no appended scene at all — the script ends where the
  //      writer ended it, and `ends_without_ask` says so on the card.
  // Never a default sentence.
  const ctaLine = (ctaBeat?.seg.line || '').trim()
  // ⚠️ THE CREATOR'S OWN, ONLY IF IT IS ONE. `recurring_ctas` is model-extracted
  // and can hold a fragment; a line that asks for nothing is not an ending, and
  // appending it would be the same defect with a friendlier source.
  //
  // ⚠️ AND ONLY IF SHE CAN SAY IT. `ctaMechanismIn` asks whether the line ASKS
  // for something; it cannot see whether the line is SPEAKABLE. "Comment
  // [KEYWORD] and I will send you a short, simple routine to get started." is
  // stored verbatim for two of the 47 scanned accounts, passes the mechanism
  // test on "Comment", and reached a teleprompter as a filmable line with an
  // Edit button beside it. The hazard has two halves and this checks both.
  //
  // ⚖️ THE WHOLLY-PLACEHOLDER DROP ABOVE CANNOT CATCH IT, and that is why this
  // guard lives here rather than being folded into that one. `isWhollyPlaceholder`
  // is true only when the entire line is one slot; this line is prose WITH a slot
  // in it. Measured over 98 production generations: every bracketed SCRIPT line
  // is wholly a placeholder (6 of 6), so the appended stored CTA is the only
  // live path by which an embedded slot reaches filming.
  const ownCta = ctaLine === ''
    ? (input.creatorCtas ?? [])
        .map((c) => (typeof c === 'string' ? c.trim() : ''))
        .find((c) => c !== '' && ctaMechanismIn(c) !== null && !isTemplateCta(c)) ?? ''
    : ''
  const cta = ctaLine || ownCta
  if (cta === '') {
    // ⚖️ NOTHING IS APPENDED, AND THE ABSENCE IS DECLARED. Returning here rather
    // than pushing an empty scene: a scene with no dialogue is a card the
    // creator stands in front of with nothing to say.
    return {
      version: 1,
      generation_id: generationId,
      platform,
      hook,
      wpm,
      scenes,
      total_duration_sec: totalDurationSec(scenes),
      ends_without_ask: true,
    }
  }
  const ctaN = scenes.length + 1
  // The CTA is held out of the body, so it missed the plan the same way the hook
  // did, and takes its own beat's target when there is one.
  //
  // ⚖️ KEYED ON `ctaBeat`, NOT ON THE WORDS. A first version also required
  // `ctaLine` to be non-empty, on the reasoning that the 'Follow for more'
  // fallback is a sentence nothing planned. Mutation-testing showed that
  // condition can never be false: `usable` already drops empty lines, so a
  // `ctaBeat` always carries words. It was an unreachable guard reading as a
  // deliberate one. The property it was protecting still holds — no `ctaBeat`
  // means no target — and it holds because there is no beat, which is the
  // honest reason.
  const plannedCta = ctaBeat ? (beatPlan?.[ctaBeat.idx]?.targetSec ?? null) : null
  scenes.push({
    scene_number: ctaN,
    scene_type: 'cta',
    purpose: ctaBeat?.seg.section?.trim() || 'End with one clear final action',
    dialogue: cta,
    // ⚠️ SAME DEFECT, SAME FIX: this was `plannedCta ?? estimateDurationSec(...)`.
    // Run G's CTA is twelve words — about 5 seconds — against a planned 28.
    duration_sec: estimateDurationSec(cta, wpm),
    ...(plannedCta !== null ? { target_sec: plannedCta } : {}),
    ...framingFor(scenes.length, blueprint, ctaBeat?.seg ?? undefined),
    caption_text: pushCaption(captionFromLine(cta), ctaN),
    pause_after: false,
    show_in_teleprompter: true,
  })

  return {
    version: 1,
    generation_id: generationId,
    platform,
    hook,
    wpm,
    scenes,
    total_duration_sec: totalDurationSec(scenes),
  }
}

// ── THE CHOSEN HOOK NEVER REACHED THE SCRIPT SHE RECORDS FROM ──────────────
//
// ⚠️ MEASURED ON A REAL SCREEN, 2026-09-17. A creator tapped the fourth hook
// option; the chooser showed it selected, and the teleprompter and Setup A both
// still read option ONE. `ScriptEditor` synthesises a script only when none is
// persisted — `loaded ?? safeBuild(..., selectedHook, ...)` — and `selectedHook`
// is used by NOTHING ELSE. So the first visit persists a script built with the
// recommended hook, and from then on every later choice is discarded by the
// `??`. The effect's dependency array correctly lists `selectedHook`; it re-runs
// and then ignores it.
//
// ⚠️ A REBUILD IS NOT THE FIX. The persisted script exists so a creator's EDITS
// survive, and `safeBuild` would throw them away to change one line. Picking a
// hook must change the hook, not the script.
//
// ⚖️ AND THE HOOK LIVES IN FOUR PLACES ON ONE SCRIPT: the top-level `hook`
// field, scene 1's `dialogue`, its `duration_sec`, and `total_duration_sec`.
// Updating the dialogue alone would leave `script.hook` asserting the old choice
// to every other reader — one fix, two new disagreements.

/**
 * Put the creator's chosen hook into a script that already exists.
 *
 * ⚠️ RETURNS THE SAME OBJECT WHEN NOTHING SHOULD CHANGE — an empty or blank
 * choice, a script with no scenes, or a hook the script already carries. React
 * state identity is how the caller avoids a render loop, and rewriting a script
 * to the value it already holds would mark it edited when nobody edited it.
 *
 * ⚠️ AN EMPTY CHOICE IS NOT AN INSTRUCTION TO BLANK THE HOOK. `chosenHook`
 * starts as `''` before the generation loads, and this runs on mount, so
 * treating empty as "set the hook to nothing" would erase scene 1 on every
 * first render.
 *
 * ⚖️ THE CAPTION FOLLOWS ONLY WHILE IT IS STILL DERIVED. `buildRecordingScript`
 * sets `caption_text` from the hook, so a caption the creator never touched
 * should track her new choice. One she has rewritten is hers, and a hook change
 * must not silently overwrite her words — so it moves only when it still equals
 * what the OLD dialogue would have produced.
 */
export function withSelectedHook(
  script: RecordingScript | null | undefined,
  selectedHook: string | null | undefined,
): RecordingScript | null | undefined {
  if (!script || !Array.isArray(script.scenes) || script.scenes.length === 0) return script
  const hook = String(selectedHook ?? '').trim()
  if (hook === '') return script

  const idx = script.scenes.findIndex((s) => s?.scene_number === 1)
  if (idx < 0) return script
  const scene = script.scenes[idx]
  if (!scene) return script

  const current = String(scene.dialogue ?? '').trim()
  // Already hers, and `script.hook` agrees — nothing to do.
  if (current === hook && String(script.hook ?? '').trim() === hook) return script

  const wpm = script.wpm
  const captionWasDerived = scene.caption_text === captionFromLine(current)
  const nextScene: RecordingScene = {
    ...scene,
    dialogue: hook,
    duration_sec: estimateDurationSec(hook, wpm),
    caption_text: captionWasDerived ? captionFromLine(hook) : scene.caption_text,
  }

  const scenes = [...script.scenes]
  scenes[idx] = nextScene
  // ⚖️ RE-DERIVED FROM THE SCENES RATHER THAN ADJUSTED BY A DELTA. A delta is
  // right only if every other scene is unchanged, which this function cannot
  // promise about a script it did not build.
  const total = scenes.reduce((n, s) => n + (Number.isFinite(s?.duration_sec) ? Number(s.duration_sec) : 0), 0)
  return { ...script, hook, scenes, total_duration_sec: total }
}
