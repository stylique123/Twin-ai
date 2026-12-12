// ─────────────────────────────────────────────────────────────────────────────
// Recording Script — the RECORDING model for TwinAI Creative Studio (V2).
//
// One object drives everything about CAPTURING a take: spoken dialogue, scene
// order, WPM pacing, camera-framing guidance, and estimated durations for the
// teleprompter. No module re-guesses scene boundaries — they all read the same
// `scenes[]`.
//
// BOUNDARY: this is NOT — and must never become — the editor's timeline. The
// rebuilt one-click editor (editor v2) owns its own canonical EditPlan derived
// from the VALIDATED SOURCE MEDIA, not from this script. Nothing here may grow
// cut markers, transitions, caption timing, render styles, or output paths.
// (Persisted as generations.scene_timeline jsonb — the column name and wire
// keys are historical and stay stable; only code identifiers were renamed.)
// See docs/PRODUCT_VISION.md §8.
// ─────────────────────────────────────────────────────────────────────────────

export type SceneType =
  | 'talking_head'
  | 'b_roll'
  | 'screen_recording'
  | 'product_demo'
  | 'cta'

// RECORDING-ONLY model. This describes the script/teleprompter/recording for one
// scene — it deliberately carries NO editing/render instructions (no render cut
// markers, transitions, b-roll/zoom/music events, caption timing/styles, output
// paths, or EDL data). The old AI editor's per-scene render fields (broll_instruction,
// cut_point, transition) were removed here so the recording model stays clean; the
// rebuilt one-click editor will own its own edit plan, separate from this.
export interface RecordingScene {
  scene_number: number // 1-based, contiguous, in order
  scene_type: SceneType
  purpose: string // plain-language why this scene exists
  dialogue: string | null // exact spoken words, or null for silent b-roll
  /** THE QUESTION ONLY THIS CREATOR CAN ANSWER, carried from the beat that
   *  raised it (`script[i].ask`, see `beatAsk.ts`).
   *
   *  ⚠️ A BEAT WITH AN ASK AND NO SCAFFOLD HAS `dialogue: null` — there is
   *  genuinely nothing written to read, and the creator speaks their own words
   *  here. That is NOT the same as a silent beat, where nobody speaks at all,
   *  and the recorder must not treat them alike.
   *
   *  ⚖️ OPTIONAL, AND ABSENT IS NOT EMPTY. Every recording script stored before
   *  this existed has none, and no generation written before the writer emitted
   *  `ask` can ever grow one. */
  ask?: string | null
  /** What the camera does for this scene, in plain words ("Show it in use").
   *  Owner spec 2026-10-01. Optional: older scripts have none. */
  shows?: string | null
  /** Items 40/41: the missing fact (shared across beats), what the beat shows,
   *  and an example answer. Optional; absent on older scripts. */
  ask_fact?: string | null
  ask_context?: string | null
  ask_example?: string | null
  /** THE `blueprint.script[]` INDEX THIS SCENE WAS BUILT FROM. Set only
   *  alongside `ask`: answering a beat writes back to `blueprint.script[i]`
   *  (see `answer-beat-ask`), and the adapter's filtering/reordering means
   *  scene position and script index are NOT the same number — the hook is
   *  dropped, the CTA is moved to the end, silent inserts have no script
   *  entry at all. Without this the endpoint has no way to know which beat a
   *  card is answering. */
  beat_index?: number | null
  duration_sec: number // estimated, drives teleprompter pacing
  // THE LENGTH THAT WAS DECIDED, kept beside the length currently in force.
  //
  // `duration_sec` is live: `applyDialogueEdit` re-estimates it every time the
  // creator edits the words. If the plan's target were only written there, the
  // first edit would erase the decision and nothing downstream could ever say
  // "this is now 14s against a 6s beat" — the drift would be invisible at the
  // exact moment it appears.
  //
  // Absent means no beat plan applied to this scene, which is not the same as a
  // target of zero and not the same as agreement. Consumers compare only when
  // it is present.
  target_sec?: number | null
  camera_framing: string // creator language, e.g. "Chest-up shot"
  background: string // setting guidance
  /** SET UP THIS SCENE: place, behind you, light, phone, in frame, wear, and
   *  what changes from the scene before (script/sceneSetup.ts). Absent on
   *  cutaway and clip scenes. Not part of the capture SHA. */
  setup?: import('./script/sceneSetup').SceneSetup | null
  movement: string // expression / motion cue
  caption_text: string // the scene's on-screen text HINT shown to the creator (no
                       // timing/style — not a render caption event); also a fallback
                       // line label in the recorder.
  pause_after: boolean // teleprompter pauses after this scene
  show_in_teleprompter: boolean // true for spoken scenes; false for silent b-roll
  // WHICH declared slot this scene is. Set only on `screen_recording` scenes
  // built from a `[SHOW: …]` marker, and it is the exact text the capture
  // surface matches a stored clip's `media_assets.clip_label` against.
  //
  // Optional because every script written before declared clips existed lacks
  // it, and absent means "not a declared slot" rather than an empty one. It is
  // deliberately NOT part of the capture SHA — `buildRecordingScriptSnapshot`
  // hashes scene number, type, dialogue and the teleprompter flag, which are
  // what identify the script that was READ; a label names what is shown beside
  // it and must not change a take's binding to its script.
  clip_label?: string | null
  // HOW this slot is captured — `screen`, `camera`, or `unknown` when the
  // marker did not say. Unknown is the honest reading of every script written
  // before markers carried a medium, and it is ASKED rather than assumed: the
  // capture surface routes a screen slot to the share picker and a camera slot
  // to a shot you film, and getting that wrong offered a jeweller a
  // share-your-screen dialog for a product box.
  clip_medium?: 'screen' | 'camera' | 'unknown' | null
}

export interface RecordingScript {
  version: 1
  generation_id: string
  platform: string // e.g. "tiktok" | "reels" | "shorts"
  hook: string // the ONE selected hook — appears once, at scene 1
  wpm: WpmPreset // teleprompter speed preset
  scenes: RecordingScene[]
  total_duration_sec: number // sum of scene durations (derived)
  /** ⚠️ THE SCRIPT ENDS WITHOUT ASKING FOR ANYTHING, AND THAT IS SAID RATHER
   *  THAN PAPERED OVER. Absent means the script has an ending; `true` means the
   *  last beat asks for nothing and the creator has no CTA of their own on file,
   *  so nothing was appended. A surface that renders the timeline must say this
   *  — silence would read as a script that simply stops, which is the state
   *  it IS, but the creator should learn it here rather than on camera. */
  ends_without_ask?: true
}

// ── Teleprompter speed presets (WPM, never pixels/sec). Natural is default. ──
export const WPM_PRESETS = {
  slow: 130,
  natural: 150, // recommended default
  fast: 165,
  creator: 180,
} as const
export type WpmPreset = keyof typeof WPM_PRESETS
export const DEFAULT_WPM: WpmPreset = 'natural'

/**
 * How long to hold on a beat that has a question and no written words.
 *
 * ⚠️ NOT AN ESTIMATE OF ANYTHING. There is no text to time here — the creator
 * has not said it yet. This is a recording allowance so the teleprompter does
 * not skip past the question before it can be read, and the beat plan's target
 * overrides it whenever the writer decided one.
 */
export const DEFAULT_ASK_SEC = 8

export const WPM_LABEL: Record<WpmPreset, string> = {
  slow: 'Slow',
  natural: 'Natural',
  fast: 'Fast',
  creator: 'Creator',
}

// Estimate how long a line of dialogue takes to say at a given WPM. Used to size
// scenes and to show "Estimated seconds" in the teleprompter.
export function estimateDurationSec(dialogue: string | null, wpm: WpmPreset = DEFAULT_WPM): number {
  if (!dialogue) return 2.5 // a silent b-roll beat
  const words = dialogue.trim().split(/\s+/).filter(Boolean).length
  if (!words) return 2.5
  const sec = (words / WPM_PRESETS[wpm]) * 60
  return Math.max(1.5, Math.round(sec * 10) / 10)
}

// Hard per-scene recording cap: the estimate plus a short grace so a natural pace
// isn't cut off, clamped to a short-form range. Shared by every recorder surface
// so a scene can never record indefinitely and the final clip always stays
// short-form length.
export function sceneTimeCapSec(estSec: number): number {
  return Math.min(Math.max(estSec + 5, 12), 30)
}

export function totalDurationSec(scenes: RecordingScene[]): number {
  return Math.round(scenes.reduce((a, s) => a + (s.duration_sec || 0), 0) * 10) / 10
}

// The scenes the teleprompter actually walks through (spoken only). Silent b-roll
// is never a teleprompter scene unless it carries voiceover (dialogue != null).
export function teleprompterScenes(t: RecordingScript): RecordingScene[] {
  return t.scenes.filter((s) => s.show_in_teleprompter)
}

// Runtime guard for jsonb written by older web builds. TypeScript cannot protect
// persisted data, and the editor rebuild changed the authority around this
// historical column. A malformed/foreign script must be repaired from the
// generation blueprint before the teleprompter or capture SHA sees it.
export function isRecordingScriptForGeneration(
  value: unknown,
  generationId: string,
): value is RecordingScript {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const script = value as Record<string, unknown>
  if (
    script.version !== 1 ||
    script.generation_id !== generationId ||
    typeof script.platform !== 'string' ||
    typeof script.hook !== 'string' ||
    typeof script.wpm !== 'string' ||
    !Object.prototype.hasOwnProperty.call(WPM_PRESETS, script.wpm) ||
    !Array.isArray(script.scenes) ||
    script.scenes.length === 0 ||
    script.scenes.length > 500
  ) return false

  let hasSpokenScene = false
  const seen = new Set<number>()
  // ⚠️ `screen_recording` IS STILL ACCEPTED HERE AND IS NO LONGER EMITTED
  // ANYWHERE. Twin stopped directing screen recordings -- the shot type is gone
  // from ShowMoment and the writer is told never to ask for one. This set is the
  // READER, though, and it reads work creators already saved.
  //
  // ⚖️ MEASURED BEFORE DECIDING, against production on 2026-08-24: 13 of 41
  // generations carry `screen_recording` inside their blueprint, plus one
  // scene_timeline. Dropping it from this set would have made roughly a third of
  // every script anybody has ever generated fail validation and vanish from
  // their editor. A parser is liberal in what it accepts and strict in what it
  // emits; the strictness belongs at the writing end, which is where it now is.
  const sceneTypes = new Set<SceneType>(['talking_head', 'b_roll', 'screen_recording', 'product_demo', 'cta'])
  for (let index = 0; index < script.scenes.length; index++) {
    const raw = script.scenes[index]
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
    const scene = raw as Record<string, unknown>
    if (
      !Number.isInteger(scene.scene_number) ||
      scene.scene_number !== index + 1 ||
      seen.has(scene.scene_number as number) ||
      typeof scene.scene_type !== 'string' ||
      !sceneTypes.has(scene.scene_type as SceneType) ||
      typeof scene.purpose !== 'string' ||
      (scene.dialogue !== null && typeof scene.dialogue !== 'string') ||
      typeof scene.duration_sec !== 'number' ||
      !Number.isFinite(scene.duration_sec) ||
      scene.duration_sec <= 0 ||
      typeof scene.camera_framing !== 'string' ||
      typeof scene.background !== 'string' ||
      typeof scene.movement !== 'string' ||
      typeof scene.caption_text !== 'string' ||
      typeof scene.pause_after !== 'boolean' ||
      typeof scene.show_in_teleprompter !== 'boolean'
    ) return false
    seen.add(scene.scene_number as number)
    if (scene.show_in_teleprompter && typeof scene.dialogue === 'string' && scene.dialogue.trim()) {
      hasSpokenScene = true
    }
  }
  return hasSpokenScene
}
