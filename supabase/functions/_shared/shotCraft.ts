// GENERATED FROM packages/shared/src/script/shotCraft.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
/**
 * ONE FULL SHOT FOR EVERY SPOKEN BEAT (owner 16 Dec 2026).
 *
 * Every spoken beat leaves the writer carrying the same six things, so the
 * recorder, the teleprompter and the shot list never have to guess:
 *   camera        front | back
 *   device        front_camera | back_camera_hand | back_camera_screen
 *   action_posing what she does, with the how (grip, angle, speed, where eyes go)
 *   gesture       the one hand/body move that sells this line (short)
 *   in_frame      what the viewer sees
 *   set_up_first  what to have ready (never empty: "same spot" is an answer)
 *
 * It is the LAST shot step, after the writer, the camera decider (beatCamera)
 * and the product playbook (productShots). It never overwrites a field a step
 * before it already set, never changes a spoken line, never invents a product
 * fact (a product is named only from its own name, her `show_action` leads).
 *
 * The table is keyed by the arc row (arcShape.arcFor: goal AND picked angle
 * together, so a story angle on a sell goal is the story row) and by beat job.
 * Why each line is there, from reel-psychology.md section 6a/6b and
 * mode-psychology.md:
 *   hook    motion, then a stop on word one (the orienting response); close frame
 *   turn    one angle change at the story's complication marks "new part"
 *   payoff  a held pause before the peak line (peak-end)
 *   cta     settle back to centre; the ask is the next step of the value
 *   proof   product in use on the back camera, held two seconds
 *
 * Pure: no I/O, no model call. The Deno copy is GENERATED.
 */
import { cameraForBeat } from './beatCamera.ts'
import type { ShowKind } from './productShots.ts'

export type ShotRow = 'sell' | 'entertain' | 'answer' | 'story' | 'teach'
export type BeatJob = 'hook' | 'turn' | 'body' | 'proof' | 'payoff' | 'cta'
export type ShotDevice = 'front_camera' | 'back_camera_hand' | 'back_camera_screen'

export interface ShotCraftCtx {
  /** arcFor(goal, angle).row; anything else is read as 'teach'. */
  row?: unknown
  /** The product this video is about, or '' for none. */
  productName?: string
  kind?: ShowKind | null
  /** Her own words for how she shows it (`show_action`). */
  showAction?: string | null
}

export interface ShotBeat {
  section?: unknown
  line?: unknown
  action_posing?: unknown
  camera?: unknown
  shown_job?: unknown
  [k: string]: unknown
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const ROWS: ReadonlySet<string> = new Set(['sell', 'entertain', 'answer', 'story', 'teach'])
const rowOf = (v: unknown): ShotRow => (ROWS.has(String(v)) ? (v as ShotRow) : 'teach')

interface Move { action: string; gesture: string }

/** Her face to the lens, by row and job. One move each, filmable alone with a stand. */
const FACE: Record<ShotRow, Partial<Record<BeatJob, Move>> & { body: Move }> = {
  sell: {
    hook: { action: 'Start in motion (set the item down or step into frame), then freeze on the first word. Chest-up, close, eyes in the lens.', gesture: 'step in, then hold still' },
    body: { action: 'Talk plainly to the lens, one hand makes the point, the other rests. Keep the same spot.', gesture: 'one hand marks the point' },
    payoff: { action: 'Pause a beat before this line, then say it slowly, eyes in the lens.', gesture: 'a held pause' },
    cta: { action: 'Settle back to centre, eyes in the lens, one open hand toward the lens, then stop. Do not rush the last word.', gesture: 'open hand, then stillness' },
  },
  entertain: {
    hook: { action: 'Start mid-moment, already moving, then settle before the first word. Chest-up, eyes in the lens.', gesture: 'start in motion' },
    body: { action: 'Loose and quick, let your face carry the feeling, hands free. Eyes in the lens.', gesture: 'expressive hands' },
    turn: { action: 'At the turn, shift a half step closer or turn slightly to the side, then back to the lens.', gesture: 'half step in' },
    payoff: { action: 'Hold a beat of silence before this line, then land it, a small smile or nod after.', gesture: 'beat of silence' },
    cta: { action: 'Back to centre, relaxed, eyes in the lens, one open hand toward the lens.', gesture: 'relaxed open hand' },
  },
  answer: {
    hook: { action: 'Lean in a little, eyebrows up as if you just heard the question, then answer straight to the lens.', gesture: 'lean in' },
    body: { action: 'Straight to the lens, short pauses between points, one finger up for each point.', gesture: 'finger per point' },
    payoff: { action: 'Slow down for the answer itself, eyes in the lens, then a small nod.', gesture: 'slow, small nod' },
    cta: { action: 'Settle back, eyes in the lens, one open hand toward the lens, then stop.', gesture: 'open hand' },
  },
  story: {
    hook: { action: 'Start mid-moment, in motion, then settle before the first word. Chest-up, close, eyes in the lens.', gesture: 'start in motion' },
    body: { action: 'Slow down, look away for half a second as you remember, then back to the lens.', gesture: 'a remembering glance' },
    turn: { action: 'At the turn, step a half step closer or turn slightly to the side, then back to the lens, voice lower.', gesture: 'half step in, lower voice' },
    payoff: { action: 'Pause one beat before this line, then say it slow, eyes in the lens.', gesture: 'held pause' },
    cta: { action: 'Back to centre, calm, eyes in the lens, then stop on the last word.', gesture: 'calm stillness' },
  },
  teach: {
    hook: { action: 'Hold up one finger (or the tool you teach with), then say line one straight to the lens. Chest-up, close.', gesture: 'one finger up' },
    body: { action: 'Count the step on your fingers as you say it, eyes in the lens, one step per breath.', gesture: 'count the step on your fingers' },
    payoff: { action: 'Pause a beat, then say the takeaway slowly, eyes in the lens.', gesture: 'held pause' },
    cta: { action: 'Settle back, eyes in the lens, one open hand toward the lens, then stop.', gesture: 'open hand' },
  },
}

function faceMove(row: ShotRow, job: BeatJob): Move {
  const t = FACE[row]
  return t[job] ?? t.body
}

/** The back camera on something this line is about; names nothing it was not given. */
function backMove(name: string, kind: ShowKind | null | undefined, her: string): Move {
  if (kind === 'second_screen') {
    return { action: `Flip to the back camera on your laptop or other phone screen${name ? ` showing ${name}` : ''}, filmed a little off-angle so no rainbow lines show. Tap through what you say, in order. Hold the result for 2 seconds.`, gesture: 'tap through, then hold' }
  }
  const way = her ? `${her.replace(/[.!]+$/, '')} (your way)` : 'show it close to the lens, move slowly, and let the part this line is about fill the shot'
  return { action: `Flip to the back camera. Hold steady and close${name ? ` on the ${name}` : ''}: ${way}. Hold the last moment for 2 seconds.`, gesture: 'slow move, 2-second hold' }
}

export function jobOf(b: ShotBeat, pos: number, total: number, camera: 'front' | 'back', row: ShotRow): BeatJob {
  const section = text(b.section)
  if (pos === 0 || /\bhook\b/i.test(section)) return 'hook'
  if (pos === total - 1 || /\b(cta|call to action|close|closing|outro|ask|sign[- ]?off)\b/i.test(section)) return 'cta'
  if (camera === 'back') return 'proof'
  if (total >= 4 && pos === total - 2) return 'payoff'
  if ((row === 'story' || row === 'entertain') && total >= 4 && pos === Math.round((total - 1) * 0.6)) return 'turn'
  return 'body'
}

export interface ShotFill { camera: number; device: number; action: number; gesture: number; in_frame: number; set_up_first: number }

/**
 * Give every spoken beat the full shot. Returns new beats; spoken lines and
 * every field already set are kept as they are.
 */
export function fillBeatShots<T extends ShotBeat>(script: readonly T[], ctx: ShotCraftCtx = {}): { script: T[]; filled: ShotFill; spoken: number; complete: number } {
  const row = rowOf(ctx.row)
  const name = text(ctx.productName).replace(/\s*\([^)]*\)\s*/g, ' ').trim()
  const spoken = script.map((b, k) => (text(b?.line) ? k : -1)).filter((k) => k >= 0)
  const total = spoken.length
  const filled: ShotFill = { camera: 0, device: 0, action: 0, gesture: 0, in_frame: 0, set_up_first: 0 }
  let prevCam: 'front' | 'back' | null = null
  let complete = 0
  const out = script.map((b, k) => {
    const pos = spoken.indexOf(k)
    if (pos < 0 || !b || typeof b !== 'object') return b
    const nb: Record<string, unknown> = { ...b }
    let cam = text(b.camera).toLowerCase()
    if (cam !== 'front' && cam !== 'back') { cam = cameraForBeat(b, pos, total, { jobFirst: true }); nb.camera = cam; filled.camera += 1 }
    const camera = cam as 'front' | 'back'
    const job = jobOf(b, pos, total, camera, row)
    const move = camera === 'back' ? backMove(name, ctx.kind, text(ctx.showAction)) : faceMove(row, job)
    if (!text(b.action_posing)) { nb.action_posing = move.action; filled.action += 1 }
    if (!text(b.gesture)) { nb.gesture = move.gesture; filled.gesture += 1 }
    if (!text(b.device)) {
      nb.device = camera === 'front' ? 'front_camera' : ctx.kind === 'second_screen' ? 'back_camera_screen' : 'back_camera_hand'
      filled.device += 1
    }
    if (!text(b.in_frame)) {
      nb.in_frame = camera === 'back'
        ? (name ? `The ${name} up close.` : 'What this line is about, up close.')
        : pos === 0 && name && ctx.kind === 'in_hand' && row === 'sell' ? `You, with the ${name} in your hand.` : 'You, chest-up, eyes in the lens.'
      filled.in_frame += 1
    }
    if (!text(b.set_up_first)) {
      nb.set_up_first = pos === 0
        ? `Phone at eye level, light on your face.${name && ctx.kind && ctx.kind !== 'talk_only' ? ` Have the ${name} within reach.` : ''}`
        : prevCam && prevCam !== camera ? (camera === 'back' ? 'Flip to the back camera before this take.' : 'Flip back to the front camera before this take.')
          : 'Nothing to change: same spot as the last scene.'
      filled.set_up_first += 1
    }
    prevCam = camera
    if (['camera', 'device', 'action_posing', 'gesture', 'in_frame', 'set_up_first'].every((f) => text(nb[f]))) complete += 1
    return nb as T
  })
  return { script: out, filled, spoken: total, complete }
}
