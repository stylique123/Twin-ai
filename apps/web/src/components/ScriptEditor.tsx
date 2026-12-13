// CHANGE A WORD BEFORE READING IT INTO A CAMERA FORTY TIMES — Phase 11 item 8.
//
// ── WHY THIS REPLACES THE BLUEPRINT CARDS RATHER THAN ANNOTATING THEM ────
//
// The plan screen used to render `blueprint.script[]` — the model's beats. The
// teleprompter records against `scene_timeline`, the RecordingScript, and
// `buildRecordingScript` maps one onto the other LOSSILY: hook-lookalike lines
// are dropped, the CTA beat is moved to the end, silent b-roll scenes are
// inserted. `script[i]` and `scenes[i]` are not the same line.
//
// So an edit box on the old cards would have edited a line nobody films, and
// showing both lists would put two disagreeing scripts on one screen. This
// renders the script that is actually filmed, and the per-scene guidance rows
// come with it — `RecordingScene` carries the same framing, background and
// movement the old cards read, derived from the same blueprint segments.
//
// ── VIEWING COSTS NOTHING; EDITING ESTABLISHES DURABILITY ────────────────
//
// A generation with no persisted timeline is synthesized IN MEMORY for display.
// Persisting on mere page view would write a row for every creator who opened
// their plan and changed nothing. The first edit is what persists — strictly,
// with a read-back and a canonical comparison, via the same seam recording uses.
//
// A best-effort save would be wrong here in a way it is not elsewhere.
// `saveRecordingScript` is documented as a convenience cache the worker can do
// without; an EDIT is not a cache. If it does not land, the creator films the
// old words — so failure is surfaced, and the field keeps their text.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, HelpCircle, Loader2, Pencil, Sparkles, SlidersHorizontal, TriangleAlert, User, Video, X } from 'lucide-react'
import {
  answerBeatAsk, applyAskAnswerEdit, applyDialogueEdit, applyHookEdit, buildRecordingScript,
  changesTheRecordedScript, establishDurableRecordingScriptLive, loadRecordingScript,
  SCRIPT_EDIT_MESSAGE, readBeatLength, logEvent,
  type RecordingScene, type RecordingScript, type ScriptEditResult,
} from '../lib/api'
import {
  describeEdit, readSemanticRepetitionRepair,
  withSelectedHook, askGroupKey,
  type ScriptEditRecord, type SemanticRepetitionRepair,
} from '@twinai/shared'
import { planPlaces, startsPlace, placeStrip, openingPlaceId, type PlacePlan } from '../lib/scenePlaces'
import { recordScriptEdit } from '../lib/scriptEdits'
import type { Blueprint } from '../lib/types'
import { readCreatorCtas } from '../lib/creatorCtasRead'
import { cn } from '../lib/cn'

interface Props {
  generationId: string
  blueprint: Blueprint
  selectedHook: string | null
  /** True when a take is already saved for this generation. Editing stays
   *  allowed — the take carries its own immutable capture-time snapshot, so
   *  nothing already filmed is invalidated — but the creator is told, because
   *  a take filmed against the old words is a take of a different script. */
  hasTake?: boolean
  /** Rendered when the recording script cannot be produced at all, so the plan
   *  screen shows the model's beats read-only rather than nothing. */
  fallback: React.ReactNode
  /** `generations.beat_audit`, raw — narrowed by `readSemanticRepetitionRepair`
   *  rather than trusted here. Absent on generations the judge never ran
   *  against, which is the common case (off by default, and most scripts
   *  don't trigger it even when it runs). */
  beatAudit?: unknown
  /**
   * THE SCRIPT THIS COMPONENT IS SHOWING, lifted to whoever renders it.
   *
   * P1-6, second half. `UnfilledContainers` warns about unresolved `[slots]`,
   * and it is a SIBLING of this component with no shared state — so it was
   * synthesizing its own copy from the blueprint while the creator edited a
   * different, persisted one here. Removing `[product name]` left the warning
   * standing; adding a bracket produced none. A warning you cannot clear is how
   * a safety banner becomes furniture, and this banner is the only thing between
   * a placeholder and a teleprompter reading it aloud.
   *
   * Reporting up rather than moving the state up: this component OWNS loading,
   * editing and durable persistence of the script, and splitting that ownership
   * across the page would put the write path further from the thing that knows
   * whether a write succeeded.
   */
  onScriptChange?: (script: RecordingScript | null) => void
}

export function ScriptEditor({ generationId, blueprint, selectedHook, hasTake, fallback, beatAudit, onScriptChange }: Props) {
  const [script, setScript] = useState<RecordingScript | null>(null)
  const [loading, setLoading] = useState(true)
  // The script as it was when this screen opened. Compared against the current
  // one to tell the creator whether an already-saved take was filmed against
  // different words — and compared on the SNAPSHOT's fields only, so a
  // guidance-only change never raises it.
  const original = useRef<RecordingScript | null>(null)

  // One effect rather than a call beside every setScript: there are four of
  // them (load, synthesize, establish-durable, edit) and the one that gets
  // forgotten is the one that reintroduces the bug.
  useEffect(() => { onScriptChange?.(script) }, [script, onScriptChange])

  // ⚠️ THE LOAD IS KEYED ON THE BLUEPRINT'S CONTENT, NOT ITS IDENTITY. Result
  // rebuilds its normalised `b` object on every render, and this editor reports
  // every script up through `onScriptChange` (which re-renders Result). Keyed
  // on identity, that was a render loop issuing `generations?select=
  // scene_timeline` back to back for as long as the plan screen stayed open —
  // millions of reads against one row. The ref carries the latest blueprint
  // into the effect; the content key decides when it actually re-runs.
  const blueprintRef = useRef(blueprint)
  blueprintRef.current = blueprint
  const blueprintKey = useMemo(() => {
    try { return JSON.stringify(blueprint ?? null) } catch { return '' }
  }, [blueprint])

  useEffect(() => {
    let alive = true
    const blueprint = blueprintRef.current
    ;(async () => {
      let loaded: RecordingScript | null = null
      try {
        loaded = await loadRecordingScript(generationId)
      } catch {
        // A read failure is not a missing timeline. Synthesizing over one would
        // let an edit be written against a script that is not the persisted one.
        if (alive) { setScript(null); setLoading(false) }
        return
      }
      if (!alive) return
      // ⚖️ THE CREATOR'S OWN ENDINGS, so an in-memory rebuild ends the script
      // the same way the persisted one does. Read only on the synthesis path —
      // a loaded timeline already carries whatever ending it was built with,
      // and re-deciding it here would let two screens disagree about one script.
      const ownCtas = loaded ? [] : await readCreatorCtas()
      if (!alive) return
      // ⚠️ `loaded ?? safeBuild(...)` DISCARDED EVERY HOOK CHOICE AFTER THE
      // FIRST. `selectedHook` is used by nothing but `safeBuild`, so once a
      // script was persisted the `??` short-circuited and the chooser's
      // selection never reached scene 1 — seen live on 2026-09-17 with the
      // fourth option selected and the teleprompter reading the first.
      //
      // ⚖️ PATCHED, NOT REBUILT. `safeBuild` would throw away the creator's
      // edits to change one line; `withSelectedHook` moves the hook and leaves
      // everything else alone, and returns the SAME object when nothing should
      // change so this cannot loop.
      const next = loaded
        ? withSelectedHook(loaded, selectedHook) ?? loaded
        : safeBuild(generationId, blueprint, selectedHook, ownCtas)
      original.current = next
      setScript(next)
      setLoading(false)
    })()
    return () => { alive = false }
  }, [generationId, blueprintKey, selectedHook])

  const edited = useMemo(
    () => (script && original.current ? changesTheRecordedScript(original.current, script) : false),
    [script],
  )

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-stone">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading your script…
      </div>
    )
  }
  if (!script) return <>{fallback}</>

  const commit = async (
    result: ScriptEditResult,
    edit: ScriptEditRecord | null,
  ): Promise<string | null> => {
    if (!result.ok) {
      // `unchanged` is not a failure and gets no message: nothing went wrong,
      // and saying so would make a non-event look like one.
      return result.reason === 'unchanged' ? null : SCRIPT_EDIT_MESSAGE[result.reason]
    }
    const durable = await establishDurableRecordingScriptLive(result.script)
    if (!durable.ok || !durable.script) {
      return "We couldn't save that change. Your words are still in the box — try again before recording."
    }
    setScript(durable.script)
    // ⚠️ RECORDED AFTER THE SCRIPT LANDS, AND NEVER INSTEAD OF IT. The creator's
    // words are the product; this log is not. `recordScriptEdit` swallows its own
    // failures for the same reason — an analytics write must not be able to make
    // a saved edit look unsaved.
    if (edit) void recordScriptEdit(generationId, edit)
    return null
  }

  return <Editor
    script={script} placePlan={planPlaces(script.scenes)}
    hasTake={hasTake} edited={edited} commit={commit}
    repair={readSemanticRepetitionRepair(beatAudit)} />
}

/**
 * THE SETUP STRIP, AND THE SCENE THE CREATOR IS ACTUALLY LOOKING AT.
 *
 * ⚠️ A STRIP THAT FAILS TO UPDATE IS WORSE THAN THE REPETITION IT REPLACED. Five
 * copies of the room are noise; one confident line naming the wrong room is a
 * person filming in the wrong place. So the strip follows the scroll rather than
 * being stated once at the top — a top banner disappears exactly when the
 * creator is several scenes deep and wondering where the phone was supposed to
 * be, which is the moment it was needed.
 *
 * ⚖️ IT FOLLOWS THE TOPMOST VISIBLE SCENE, NOT THE MOST VISIBLE ONE. The scene
 * being read is the one at the top of the viewport; picking by largest area
 * makes the strip flip back and forth around a boundary while a person stands
 * still.
 */
function Editor({ script, placePlan, hasTake, edited, commit, repair }: {
  script: RecordingScript
  placePlan: PlacePlan
  hasTake?: boolean
  edited: boolean
  commit: (result: ScriptEditResult, edit: ScriptEditRecord | null) => Promise<string | null>
  repair: SemanticRepetitionRepair | null
}) {
  const [activeScene, setActiveScene] = useState<number | null>(null)
  const activeSetupId = activeScene == null
    // ⚠️ THE FIRST SPOKEN SCENE'S SETUP, NOT `setups[0]`. Those are the same
    // answer only when the letters were assigned in script order, and when they
    // were not this strip named a room the first card disagreed with — the I3
    // report, `Setup D` above a scene reading `Setup A`.
    ? openingPlaceId(placePlan)
    // ⚖️ A SILENT INSERT MAPS TO NULL AND MUST NOT BLANK THE STRIP. It belongs to
    // no room, so the room the creator is standing in has not changed — the last
    // spoken scene's setup is still the true answer.
    : (placePlan.placeOf[activeScene] ?? lastSetupAtOrBefore(placePlan, activeScene))

  useEffect(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-scene-number]'))
    if (cards.length === 0) return
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting)
        if (visible.length === 0) return
        const top = visible.reduce((a, b) =>
          (a.boundingClientRect.top <= b.boundingClientRect.top ? a : b))
        const n = Number((top.target as HTMLElement).dataset.sceneNumber)
        if (Number.isFinite(n)) setActiveScene(n)
      },
      // Anchored near the top of the viewport: the scene being READ, not the one
      // filling the most pixels.
      { rootMargin: '-8% 0px -70% 0px', threshold: 0 },
    )
    cards.forEach((c) => io.observe(c))
    return () => io.disconnect()
  }, [script.generation_id, script.scenes.length])

  return (
    <div className="space-y-6">
      <SetupStrip plan={placePlan} activeSetupId={activeSetupId} />

      {hasTake && edited && (
        <div className="flex items-start gap-2 rounded-card border border-amber/25 bg-amber/[0.05] p-3">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" />
          <p className="text-xs leading-relaxed text-sand">
            You've already recorded a take, and it was filmed against the words as
            they were. It stays exactly as you filmed it — record again if you
            want the new lines.
          </p>
        </div>
      )}

      <SceneCard
        key="hook"
        label="Hook"
        sceneNumber={script.scenes[0]?.scene_number ?? 1}
        plan={placePlan}
        text={script.hook}
        guidance={script.scenes[0]}
        onSave={(text) => commit(applyHookEdit(script, text),
          describeEdit('hook', null, script.hook, text))}
      />

      {script.scenes.map((s) => {
        // Scene 1 IS the hook while it still carries the hook's words; showing
        // both would be the same line twice with two edit boxes, and the second
        // one would silently win.
        if (s.scene_number === 1 && sameWords(s.dialogue, script.hook)) return null
        // ⚠️ CHECKED BEFORE THE SILENT FALLBACK, ON PURPOSE. A `needs_user` beat
        // also has `dialogue: null` — nobody wrote it a line, because only this
        // creator can — and `SilentCard` reads that as "Silent shot", the exact
        // defect this card exists to end: a real question, indistinguishable
        // from b-roll. See `beatAsk.ts`.
        if (typeof s.dialogue !== 'string' && typeof s.ask === 'string' && s.ask.trim() !== '') {
          return <AskCard key={s.scene_number} scene={s} script={script} commit={commit} />
        }
        if (typeof s.dialogue !== 'string' || s.dialogue.trim() === '') {
          return <SilentCard key={s.scene_number} scene={s} />
        }
        return (
          <div key={s.scene_number} className="space-y-3">
            <SceneCard
              label={`Scene ${s.scene_number}`}
              sceneNumber={s.scene_number}
              plan={placePlan}
              text={s.dialogue}
              guidance={s}
              onSave={(text) => commit(applyDialogueEdit(script, s.scene_number, text),
                describeEdit('dialogue', s.scene_number, s.dialogue, text))}
            />
            {repair && s.beat_index === repair.repairTarget && (
              <RepairCard
                repair={repair}
                onUse={(candidate) => commit(applyDialogueEdit(script, s.scene_number, candidate),
                  describeEdit('dialogue', s.scene_number, s.dialogue, candidate))}
              />
            )}
          </div>
        )
      })}
      {/* ⚠️ THE SCRIPT ENDS WITHOUT ASKING FOR ANYTHING, AND THAT IS SAID HERE.
          The recorder used to append a default line to fill this gap, and a
          sentence nobody wrote is what produced the report that ended that
          behaviour. Silence would leave the creator to discover it on camera;
          this is the one place they can still do something about it. */}
      {script.ends_without_ask && (
        <p className="rounded-card border border-amber/20 bg-amber/[0.06] px-4 py-3 text-xs leading-relaxed text-sand">
          <span className="font-semibold text-amber">This script ends without asking for anything.</span>{' '}
          That can be exactly right. If it is not, add a last line — Twin will not
          put words in your mouth to fill it.
        </p>
      )}
    </div>
  )
}

/**
 * FIX 8b's repair, offered — never imposed. `repair_candidates` is the G18
 * shape: three rewrites, the creator picks one or keeps the original by
 * dismissing the card. Dismissal is per-mount only (no persisted "seen"
 * state) — the source data (`beat_audit`) is immutable per generation, so
 * there is nothing durable to dismiss FROM; reopening the plan just shows it
 * again, same as any other advisory note on this screen.
 *
 * ⚠️ "USE THIS" GOES THROUGH `applyDialogueEdit`/`commit`, THE SAME PATH
 * `SceneCard` USES. A separate write path here could land a candidate that
 * disagrees with what the ordinary edit box would have produced for the same
 * text (durability, re-estimated duration, edit history) — reusing the seam
 * is what keeps the two indistinguishable to everything downstream.
 */
function RepairCard({ repair, onUse }: {
  repair: SemanticRepetitionRepair
  onUse: (candidate: string) => Promise<string | null>
}) {
  const [dismissed, setDismissed] = useState(false)
  const [busyIdx, setBusyIdx] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [usedIdx, setUsedIdx] = useState<number | null>(null)

  if (dismissed) return null

  const use = async (i: number, candidate: string) => {
    setBusyIdx(i)
    setError(null)
    const err = await onUse(candidate)
    setBusyIdx(null)
    setError(err)
    if (!err) setUsedIdx(i)
  }

  return (
    <div className="rounded-card border border-teal/25 bg-teal/[0.05] p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="inline-flex items-start gap-1.5 text-xs text-sand">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
          This restates an earlier beat. Suggested rewrites — use one, or leave the line as is.
        </p>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss the rewrite suggestions"
          className="shrink-0 text-stone transition-colors hover:text-cream"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-coral">{error}</p>}
      <ul className="mt-3 space-y-2">
        {repair.repairCandidates.map((candidate, i) => (
          <li key={i} className="flex items-start justify-between gap-3 rounded-xl border border-white/5 bg-ink/40 p-3">
            <p className="text-sm leading-relaxed text-cream">“{candidate}”</p>
            <button
              type="button"
              onClick={() => use(i, candidate)}
              disabled={busyIdx !== null || usedIdx === i}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-teal/30 px-2.5 py-1 text-[11px] font-semibold text-teal disabled:opacity-60"
            >
              {busyIdx === i
                ? <Loader2 className="h-3 w-3 animate-spin" />
                : usedIdx === i ? <Check className="h-3 w-3" /> : null}
              {usedIdx === i ? 'Used' : 'Use this'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const sameWords = (a: string | null, b: string): boolean =>
  typeof a === 'string' && a.trim() === b.trim()

/** Synthesizing can throw on a malformed blueprint. Returning null makes the
 *  caller render the read-only fallback instead of taking the plan screen down. */
function safeBuild(
  generationId: string, blueprint: Blueprint, selectedHook: string | null,
  creatorCtas: readonly string[] = [],
): RecordingScript | null {
  try {
    return buildRecordingScript({ generationId, blueprint, selectedHook, creatorCtas })
  } catch {
    return null
  }
}

/** THE DRIFT, WHERE IT IS ACTIONABLE.
 *
 *  A beat was planned for 6 seconds and the line now estimates at 14. Before
 *  this, the editor could only show the current number, so a creator learned
 *  they had overrun while filming it — which is the expensive place to find out.
 *
 *  Renders NOTHING when there is no target. "Nothing to compare" and "no drift"
 *  are different facts and only one of them means the line is the right length,
 *  so an absent plan shows an absent indicator rather than a reassuring one. */
function BeatLength({ scene }: { scene?: RecordingScene }) {
  const reading = readBeatLength(scene)
  if (reading === null) return null
  if (reading.kind === 'unplanned') {
    // NOT the same sentence as a planned beat. "about" and "no beat length
    // planned" together say: this is an estimate of the words as written, and
    // nothing decided it should be that long.
    // ⚠️ AUDIT 2026-09-30: "no beat length planned" read as debug text on
    // every scene. With no plan there is nothing to compare, so only the
    // estimate is shown.
    return <span className="text-[11px] text-sand/50">about {reading.liveSec}s</span>
  }
  if (reading.kind === 'planned_unmeasured') {
    // ⚠️ NOT "{n}s beat". That sentence says the words were checked against the
    // plan and fit; here there are no words to check. An ask-beat has a plan and
    // no words BY DESIGN, so this is the common case, not an edge one.
    return (
      <span className="text-[11px] text-sand/50">
        {reading.targetSec}s planned · nothing written yet
      </span>
    )
  }
  if (reading.kind === 'on_plan') {
    return <span className="text-[11px] text-sand/60">{reading.targetSec}s beat</span>
  }
  return (
    <span className="text-[11px] text-coral">
      {reading.liveSec}s against a {reading.targetSec}s beat, about {reading.overSec}s long
    </span>
  )
}

/** The setup in force at this scene, when the scene itself belongs to none.
 *
 *  ⚖️ A SILENT INSERT DOES NOT MOVE ANYONE. Scrolling past a cutaway must not
 *  blank the strip — the creator is standing exactly where they were, and an
 *  empty strip would read as "no setup decided" at the moment they are checking
 *  where to stand. */
function lastSetupAtOrBefore(plan: PlacePlan, sceneNumber: number): string | null {
  // ⚖️ THE LATEST SCENE, NOT THE LATEST SETUP. `plan.places` is in
  // first-appearance order, so a script that goes A → B → A and is scrolled to a
  // cutaway after the return would report B if this iterated setups in order.
  let best: { n: number; id: string } | null = null
  for (const setup of plan.places) {
    for (const n of setup.sceneNumbers) {
      if (n <= sceneNumber && (best === null || n > best.n)) best = { n, id: setup.id }
    }
  }
  return best?.id ?? null
}

/** The compact, always-visible answer to "where am I supposed to be standing".
 *
 *  ⚠️ ONE LINE, DELIBERATELY. It is read at a glance by someone holding a phone
 *  at arm's length; a paragraph here would be scrolled past like the five copies
 *  it replaces. The full description stays on the card that opens the setup. */
function SetupStrip({ plan, activeSetupId }: { plan: PlacePlan; activeSetupId: string | null }) {
  const setup = plan.places.find((s) => s.id === activeSetupId)
  // ⚖️ NOTHING IS SHOWN WHEN NOTHING WAS DECIDED. An empty strip stating "Setup
  // A" with no room behind it is furniture.
  if (!setup) return null
  const parts = placeStrip(setup)
  return (
    // ⚠️ IT SAYS WHAT IT IS, BECAUSE IT MOVES. This strip follows the scene
    // being READ, so it can show "Setup B" above a script that opens on Setup A
    // — correct behaviour that was reported as a bug, twice, because a bare
    // setup line looks like static content that disagrees with the page. The
    // label and the divider are the whole fix: they say "this is where you are
    // now", so a changing value reads as tracking rather than as an error.
    <div className="sticky top-2 z-20 flex items-center gap-2 rounded-full border border-amber/25 bg-ink2/90 px-4 py-2 shadow-glass backdrop-blur-md">
      <span className="shrink-0 text-[10px] uppercase tracking-wide text-stone">Now filming</span>
      <span aria-hidden className="h-3 w-px shrink-0 bg-white/15" />
      <p className="truncate text-[11px] text-sand">
        <span className="font-semibold text-amber">{parts[0]}</span>
        {parts.slice(1).map((p) => <span key={p}> · {p}</span>)}
      </p>
    </div>
  )
}

function SceneCard({ label, sceneNumber, plan, text, guidance, onSave }: {
  label: string
  sceneNumber: number
  plan: PlacePlan
  text: string
  guidance?: RecordingScene
  onSave: (text: string) => Promise<string | null>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(text)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Follows the saved value while NOT editing. Reopening the box on a stale
  // draft would offer the creator their own discarded text as the current line.
  useEffect(() => { if (!editing) setDraft(text) }, [text, editing])

  const save = async () => {
    setBusy(true)
    const err = await onSave(draft)
    setBusy(false)
    setError(err)
    // Stay open on failure, with their words still in the box. Closing would
    // discard the edit and leave the old line looking like the accepted one.
    if (!err) setEditing(false)
  }

  const opensSetup = startsPlace(plan, sceneNumber)
  const setup = plan.places.find((s) => s.id === plan.placeOf[sceneNumber])

  return (
    <div
      data-scene-number={sceneNumber}
      className="rounded-card border border-white/5 bg-ink2/85 p-6 shadow-glass backdrop-blur-md"
    >
      {/* ⚠️ THE SCENE THAT MOVES SAYS SO, IN FULL. The strip is a glance; this is
          the record. A creator who is about to change where they stand must read
          it on the card they are standing at, not infer it from a line that
          changed above them while they scrolled. */}
      {opensSetup && setup && (
        <p className="mb-4 rounded-lg border border-amber/20 bg-amber/[0.06] px-3 py-2 text-xs text-sand">
          <span className="font-semibold text-amber">Setup {setup.id}</span>
          {' · '}{setup.where}
          {setup.phone && <> · {setup.phone}</>}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/5 bg-ink2/40 px-3 py-1 text-[11px] font-semibold tracking-wide text-sand">
            {label}
          </span>
          <BeatLength scene={guidance} />
        </div>
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Edit the words for ${label.toLowerCase()}`}
            className="inline-flex items-center gap-1 text-[11px] text-stone transition-colors hover:text-cream"
          >
            <Pencil className="h-3 w-3" /> Edit
          </button>
        )}
      </div>

      {editing ? (
        <div className="mt-4">
          <textarea
            value={draft}
            onChange={(e) => { setDraft(e.target.value); setError(null) }}
            rows={3}
            autoFocus
            aria-label={`Words for ${label.toLowerCase()}`}
            className="w-full resize-y rounded-2xl border border-white/10 bg-ink/60 p-3 font-display text-lg leading-relaxed text-cream outline-none transition-colors focus:border-teal"
          />
          {error && <p className="mt-2 text-xs text-coral">{error}</p>}
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cream px-4 py-1.5 text-xs font-semibold text-ink disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Save
            </button>
            <button
              type="button"
              onClick={() => { setDraft(text); setError(null); setEditing(false) }}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-1.5 text-xs text-sand disabled:opacity-60"
            >
              <X className="h-3 w-3" /> Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-4 font-display text-lg leading-relaxed text-cream">“{text}”</p>
      )}

      {guidance && <Guidance scene={guidance} inSetup={plan.placeOf[sceneNumber] != null} />}
    </div>
  )
}

/**
 * A `needs_user` BEAT, RENDERED AS A QUESTION — never as the refusal that used
 * to ship in its place (see `beatAsk.ts`). Answering or skipping calls
 * `answer-beat-ask`, which is the only place the beat's `blueprint.script[i]`
 * gets patched; the line it returns is then written into THIS script the same
 * way any other edit is, so the card becomes an ordinary `SceneCard` on the
 * very next render and everything downstream (teleprompter, edit history)
 * sees one script, not a client guess ahead of the server's.
 *
 * ⚠️ SKIPPING DOES NOT CLOSE THE CARD. A skip can leave no survivable line
 * (`resolveAskAnswer`'s fragment rule) — there is nothing to swap the card
 * for — and even when it does, the creator may still want to answer before
 * they film. The card just remembers it was skipped and keeps the door open.
 */
function AskCard({ scene, script, commit }: {
  scene: RecordingScene
  script: RecordingScript
  commit: (result: ScriptEditResult, edit: ScriptEditRecord | null) => Promise<string | null>
}) {
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [skipped, setSkipped] = useState(false)

  // ⚠️ MEASURED 2026-09-16: 29 ASKS EMITTED, 0 EVER ANSWERED OR SKIPPED.
  // `beat_audit.beat_asks.emitted` sums to 29 across 16 generations, and NOT ONE
  // of 857 stored beats carries an `ask_state` — so no creator has ever
  // completed this loop. Three causes fit that evidence and nothing here could
  // tell them apart: she never saw the card, she saw it and moved on, or she
  // tried and the save failed. The card renders (this component) and the
  // endpoint is called, so an unrendered card was ruled out by reading the
  // code — but "rendered" is not "seen", and only the SHOWN half was missing.
  //
  // ⚖️ AND THE ANSWER IS THE HIGHEST-YIELD SUPPLY IN THE SYSTEM, which is why
  // this is worth a counter rather than a guess. Measured over all 1,308
  // knowledge rows: captions yield 16% substance, transcripts 84%, and
  // `asked` — a sentence she typed — 100%. There are 21 such rows in the whole
  // database. One answered question is worth about as much as a whole
  // transcribed video (323 transcripts produced 444 substance items, ~1.4
  // each), and half of all generations run on 2.4 substance items against a
  // floor of 6. Three answers close that gap for a creator.
  //
  // ⚠️ NO ANSWER TEXT LEAVES THIS COMPONENT. `answer_chars` is a LENGTH, which
  // separates an empty submit from a real one without putting a creator's
  // sentence in an analytics row. `logEvent` swallows its own errors by
  // contract, so none of this can stand between somebody and their camera.
  const beatIndex = scene.beat_index
  // Other open scenes asking for the same missing fact (item 40).
  const sharedWith = askPeerScenes(script.scenes, scene)
  useEffect(() => {
    if (typeof beatIndex !== 'number') return
    void logEvent('beat_ask_shown', { generation_id: script.generation_id, beat_index: beatIndex })
  }, [script.generation_id, beatIndex])

  const respond = async (answer: string | null) => {
    const base = { generation_id: script.generation_id, beat_index: scene.beat_index ?? null }
    if (typeof scene.beat_index !== 'number') {
      // ⚠️ A REAL FAILURE MODE, NOT A GUARD NOBODY HITS. The card can render for
      // a scene whose beat could not be resolved, and until now that dead end
      // was indistinguishable from a creator choosing not to answer.
      void logEvent('beat_ask_failed', { ...base, reason: 'no_beat_index' })
      setError("This question isn't tied to a beat we can save an answer against.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { line, ask_state, also } = await answerBeatAsk(script.generation_id, scene.beat_index, answer)
      // ⚖️ THE SERVER'S VERDICT, NOT THE CLIENT'S INTENT. `ask_state` is what
      // `answer-beat-ask` actually persisted; recording what we sent would count
      // an answer the server rejected as an answer.
      void logEvent('beat_ask_submitted', {
        ...base, ask_state, produced_line: !!line, answer_chars: answer === null ? 0 : answer.length,
      })
      if (line) {
        // ⚠️ ONE ANSWER FILLS EVERY BEAT ASKING FOR THE SAME FACT (item 40).
        // The server already patched the peers; apply their lines here in the
        // same commit so the editor shows one script, not a half-filled one.
        let edited = applyAskAnswerEdit(script, scene.scene_number, line)
        for (const peer of also ?? []) {
          if (!edited.ok) break
          const target = edited.script.scenes.find((x) => x.beat_index === peer.beat_index && x.dialogue == null)
          if (!target) continue
          const nextEdit = applyAskAnswerEdit(edited.script, target.scene_number, peer.line)
          if (nextEdit.ok) edited = nextEdit
        }
        const err = await commit(
          edited,
          describeEdit('dialogue', scene.scene_number, scene.dialogue, line),
        )
        setError(err)
        if (err) void logEvent('beat_ask_failed', { ...base, reason: 'commit_failed' })
        if (!err) setSkipped(false)
      } else if (ask_state === 'skipped') {
        // Nothing survived to fill the scene with (or nothing was ever
        // written for it) — honest, not an error.
        setSkipped(true)
      } else {
        void logEvent('beat_ask_failed', { ...base, reason: 'no_line_not_skipped' })
        setError("That answer couldn't be saved — try again.")
      }
    } catch (e) {
      void logEvent('beat_ask_failed', { ...base, reason: 'threw' })
      setError(e instanceof Error ? e.message : "That answer couldn't be saved — try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-card border border-teal/25 bg-teal/[0.06] p-6 shadow-glass backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-white/5 bg-ink2/40 px-3 py-1 text-[11px] font-semibold tracking-wide text-sand">
          Scene {scene.scene_number}
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-teal">
          <HelpCircle className="h-3 w-3" /> Only you can answer this
        </span>
      </div>

      <p className="mt-4 font-display text-lg leading-relaxed text-cream">{scene.ask}</p>
      {/* ⚖️ ITEM 41: WHAT THE BEAT IS DOING, AND WHAT SHAPE OF ANSWER HELPS.
          A first-time creator shown a bare question could not tell what it was
          for or how much to write. */}
      {(scene.ask_context || scene.purpose) && (
        <p className="mt-2 text-xs text-sand">
          <span className="font-semibold text-stone">This beat: </span>{scene.ask_context || scene.purpose}
        </p>
      )}
      {scene.ask_example && (
        <p className="mt-1 text-xs text-stone">Answer in one sentence, like: {scene.ask_example.replace(/^e\.g\.\s*/, '')}</p>
      )}
      {sharedWith.length > 0 && (
        <p className="mt-2 text-xs text-teal">
          {sharedWith[0]! < scene.scene_number
            ? `Same question as scene ${sharedWith.join(', ')} — one answer fills ${sharedWith.length > 1 ? 'all of them' : 'both'}.`
            : `Your answer also fills scene ${sharedWith.join(', ')}, which asks the same thing.`}
        </p>
      )}

      {skipped && (
        <p className="mt-2 text-xs text-stone">
          Skipped for now — you can still answer it any time before you record.
        </p>
      )}

      <div className="mt-4">
        <textarea
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setError(null) }}
          rows={3}
          placeholder="Type your answer in your own words…"
          aria-label={`Answer for scene ${scene.scene_number}`}
          className="w-full resize-y rounded-2xl border border-white/10 bg-ink/60 p-3 font-display text-lg leading-relaxed text-cream outline-none transition-colors focus:border-teal"
        />
        {error && <p className="mt-2 text-xs text-coral">{error}</p>}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => respond(draft)}
            disabled={busy || draft.trim() === ''}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cream px-4 py-1.5 text-xs font-semibold text-ink disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Answer
          </button>
          <button
            type="button"
            onClick={() => respond(null)}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-1.5 text-xs text-sand disabled:opacity-60"
          >
            <X className="h-3 w-3" /> Skip for now
          </button>
        </div>
      </div>

      {scene.background?.trim() && <Guidance scene={scene} />}
    </div>
  )
}

/** Scene numbers of the OTHER unanswered ask scenes asking for the same fact. */
function askPeerScenes(scenes: readonly RecordingScene[], scene: RecordingScene): number[] {
  const open = (s: RecordingScene) => typeof s.dialogue !== 'string' && typeof s.ask === 'string' && s.ask.trim() !== ''
  if (!open(scene)) return []
  const key = askGroupKey(scene)
  if (key === '') return []
  return scenes
    .filter((s) => s.scene_number !== scene.scene_number && open(s) && askGroupKey(s) === key)
    .map((s) => s.scene_number)
}

function SilentCard({ scene }: { scene: RecordingScene }) {
  return (
    <div className="rounded-card border border-white/5 bg-ink2/50 p-6">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-white/5 bg-ink2/40 px-3 py-1 text-[11px] font-semibold tracking-wide text-stone">
          Scene {scene.scene_number}
        </span>
        {/* No edit affordance. A silent insert is a shot, not a line — offering
            a text box would invite turning it into a spoken scene by typing. */}
        <span className="text-[11px] text-stone/70">Silent shot</span>
      </div>
      <p className="mt-3 text-sm text-sand">{scene.caption_text || 'Cutaway'}</p>
      <Guidance scene={scene} />
    </div>
  )
}

/** ⚖️ THE CARD SHOWS WHAT CHANGES, AND THE SETUP CARRIES WHAT DOES NOT. Where to
 *  film and how it is framed ARE the setup — repeating them per scene is the
 *  five-identical-rooms problem this was reported as. Movement is never dropped:
 *  it is different on every beat, and it is the line the repetition was burying.
 *
 *  ⚠️ `inSetup` IS FALSE FOR A SILENT INSERT AND FOR A SCENE WITH NO SETUP AT
 *  ALL, and both keep every row. No strip speaks for them, so dropping a row
 *  would delete the only place that instruction appears. */
function Guidance({ scene, inSetup = false }: { scene: RecordingScene; inSetup?: boolean }) {
  const rows = [
    // What the camera does for this scene (owner spec 2026-10-01 — the shown half).
    { icon: Video, color: 'text-teal', label: 'This shot shows', value: scene.shows ?? '' },
    ...(inSetup ? [] : [{ icon: Video, color: 'text-amber', label: 'Where to film', value: scene.background }]),
    { icon: User, color: 'text-coral', label: 'How to stand & move', value: scene.movement },
    ...(inSetup ? [] : [{ icon: SlidersHorizontal, color: 'text-teal', label: 'Framing', value: scene.camera_framing }]),
  ].filter((r) => r.value && r.value.trim() !== '')
  if (rows.length === 0) return null
  return (
    <div className="mt-5 space-y-3.5 rounded-2xl border border-white/[0.04] bg-ink/40 p-4">
      {rows.map((r) => (
        <div key={r.label} className="flex items-start gap-3">
          <r.icon className={cn('mt-0.5 h-4 w-4 shrink-0', r.color)} />
          <div className="min-w-0">
            <span className="mb-0.5 block text-[11px] font-medium text-stone">{r.label}</span>
            <span className="text-sm leading-relaxed text-sand">{r.value}</span>
          </div>
        </div>
      ))}
    </div>
  )
}
