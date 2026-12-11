// GENERATED FROM packages/shared/src/script/productShots.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
/**
 * HOW SHE SHOWS THE PRODUCT, SCENE BY SCENE (owner, 10 Dec 2026: "it should
 * know it needs to show the product: held in hand, opened, tasted; an app on
 * the back camera; a website opened on the laptop").
 *
 * ⚠️ MEASURED BEFORE THIS EXISTED (prod, 7-10 Dec, scripts naming the product):
 *   - software: 0 of 17 scripts had a back-camera or screen scene. A product
 *     with no saved screen (or showability SOMETIMES) switched the demo off;
 *   - physical: 13 of 25 put a selfie move ("hold it at chest height") on the
 *     BACK camera, so the camera and the action disagreed;
 *   - only 8 of 25 had the product in the first beat.
 *
 * ⚖️ ONE TABLE. Four rule sets used to decide this (productScenes, the SCENES
 * prompt text, blueprintFinish.showModeOf, beatCamera) and they disagreed:
 * showModeOf called a course "physical" and a service "screen". Everything
 * that asks "how is this product shown" now asks `showKindOf`.
 *
 * Rules that do not move:
 *   - Everything is filmed on her phone, talking-head led. No screen recording
 *     and no b-roll: a screen is shown by pointing the BACK camera at a second
 *     device (laptop, tablet or other phone). Owner approved 10 Dec.
 *   - One camera per scene; never switch mid-take.
 *   - No invented facts: a screen is named only from her saved screens; with
 *     none, the direction says "the screen where you do what this line says",
 *     which names nothing. Her own `show_action` leads when she gave one.
 *
 * Pure: no I/O, no model call. The Deno copy is GENERATED.
 */

export type ShowKind = 'in_hand' | 'second_screen' | 'at_work' | 'talk_only'
export type ShowDevice = 'laptop' | 'second_phone'

export interface ShowPick {
  kind: ShowKind
  device: ShowDevice | null
  /** Where the pick came from: her answer, or the product type. */
  from: 'answer' | 'type'
}

/** Her answer to "How will you show it?" (Create), saved on the product as the
 *  `show_kind` knowledge fact. `cant_now` is for this video only. */
export const SHOW_ANSWERS = ['in_hand', 'use_it', 'laptop', 'second_phone', 'at_work', 'talk_only', 'cant_now'] as const
export type ShowAnswer = (typeof SHOW_ANSWERS)[number]

export function isShowAnswer(v: unknown): v is ShowAnswer {
  return typeof v === 'string' && (SHOW_ANSWERS as readonly string[]).includes(v)
}

const SCREEN_TYPES = new Set(['SAAS', 'APP', 'DIGITAL_PRODUCT', 'COURSE', 'COMMUNITY', 'MARKETPLACE'])

/**
 * How this product is shown. Her answer wins; then a NEVER she gave in the
 * Product Library; then the type. SOMETIMES and UNKNOWN no longer mean "never
 * show it": she is asked right before filming, and "Can't show it this time"
 * is one tap.
 */
export function showKindOf(type: unknown, showability: unknown, answer?: unknown): ShowPick {
  const t = String(type ?? '').toUpperCase()
  const a = String(answer ?? '').trim().toLowerCase()
  if (isShowAnswer(a)) {
    if (a === 'in_hand' || a === 'use_it') return { kind: 'in_hand', device: null, from: 'answer' }
    if (a === 'laptop' || a === 'second_phone') return { kind: 'second_screen', device: a, from: 'answer' }
    if (a === 'at_work') return { kind: 'at_work', device: null, from: 'answer' }
    return { kind: 'talk_only', device: null, from: 'answer' }
  }
  if (String(showability ?? '').toUpperCase() === 'NEVER') return { kind: 'talk_only', device: null, from: 'type' }
  if (t === 'PHYSICAL_PRODUCT') return { kind: 'in_hand', device: null, from: 'type' }
  if (t === 'APP') return { kind: 'second_screen', device: 'second_phone', from: 'type' }
  if (SCREEN_TYPES.has(t)) return { kind: 'second_screen', device: 'laptop', from: 'type' }
  if (t === 'BUSINESS') return { kind: 'at_work', device: null, from: 'type' }
  // SERVICE has nothing to point a camera at; OTHER is unclassified, and
  // guessing a shot for it would be inventing one.
  return { kind: 'talk_only', device: null, from: 'type' }
}

/** How many scenes show the product, by goal (final Create flow, product role). */
export function showScenesFor(goal: unknown, kind: ShowKind): number {
  if (kind === 'talk_only') return 0
  const g = String(goal ?? '').toLowerCase()
  if (g === 'sell' || g === 'launch') return 2
  return 1
}

/** Goals where the product is in her hand from the first word. */
function heroInHook(goal: unknown, kind: ShowKind): boolean {
  const g = String(goal ?? '').toLowerCase()
  return kind === 'in_hand' && (g === 'sell' || g === 'launch')
}

// ── THE WORDS OF EACH SHOT ─────────────────────────────────────────────────

const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim()
const name0 = (n: string) => clean(n) || 'the product'
/** "pricing page: three plans" → "pricing page". */
export function screenLabel(screen: string): string {
  return clean(screen).split(/[:—–(]| - /)[0].trim().slice(0, 60)
}

export interface BeatShot {
  camera: 'front' | 'back'
  /** What her hands do. Shown on the scene card and the recorder. */
  action: string
  /** What the viewer sees. */
  in_frame: string
  /** What to have ready before this take, or null. */
  set_up_first: string | null
}

export interface ShotInput {
  productName: string
  pick: ShowPick
  /** Her own words for how she shows it (`show_action`). */
  showAction?: string | null
  /** The photo read's object shape (jar, bottle, bag, garment, ...). */
  shape?: unknown
  /** Screens of it she or the page read named (`page_section`). */
  screens?: ReadonlyArray<string>
}

/** The first-beat shot: her face, the product already in her hand. */
export function heroShot(i: ShotInput): BeatShot {
  const n = name0(i.productName)
  return {
    camera: 'front',
    action: `Have the ${n} already in your hand from the first word, held still beside your face, front toward the lens.`,
    in_frame: `You, with the ${n} in your hand.`,
    set_up_first: `Have the ${n} within reach.`,
  }
}

function inHandUse(n: string, shape: unknown): string {
  switch (String(shape ?? '').toLowerCase()) {
    case 'jar': case 'tube': case 'box':
      return `open the ${n} and tip it toward the lens so the inside shows, then use a little`
    case 'bottle': case 'vessel':
      return `pour a little of the ${n} out so the lens sees it`
    case 'bag': case 'food':
      return `open the ${n} and take some out close to the lens, then taste or use it`
    case 'garment':
      return `bring the ${n} close so the lens sees the fabric, then put it on`
    default:
      return `turn the ${n} slowly so the lens sees the part this line is about, then use it once`
  }
}

/** The proof shot: the back camera on the product doing its job. */
export function proofShot(i: ShotInput, line = ''): BeatShot {
  const n = name0(i.productName)
  const her = clean(i.showAction).replace(/[.!]+$/, '')
  if (i.pick.kind === 'in_hand') {
    const doIt = her ? `${her} (your way)` : inHandUse(n, i.shape)
    return {
      camera: 'back',
      action: `Flip to the back camera. Close to the lens, ${doIt}. Hold the last moment for 2 seconds.`,
      in_frame: `The ${n} up close in your hands.`,
      set_up_first: `Have the ${n} within reach, ready to open. Flip to the back camera before this take.`,
    }
  }
  if (i.pick.kind === 'second_screen') {
    const screen = pickScreenFor(line, i.screens ?? [])
    const where = screen ? `the ${screenLabel(screen)}` : 'the screen where you do what this line says'
    const laptop = i.pick.device !== 'second_phone'
    const device = laptop ? 'your laptop' : 'your other phone or a tablet'
    const film = laptop
      ? 'Film the laptop from just over your shoulder, a little off-angle so no rainbow lines show.'
      : 'Hold it in your free hand, screen brightness up, the back camera close on its screen.'
    const doIt = her ? ` ${her}.` : ' Tap through what you say, in the order you say it.'
    return {
      camera: 'back',
      action: `Flip to the back camera. ${film}${doIt} Hold on the result for 2 seconds.`,
      in_frame: `${screen ? `The ${screenLabel(screen)} of` : ''}${screen ? ' ' : ''}${n} open on ${device}.`.replace(/^./, (c) => c.toUpperCase()),
      set_up_first: `Open ${n} on ${device} at ${where} before this take.`,
    }
  }
  if (i.pick.kind === 'at_work') {
    return {
      camera: 'back',
      action: `Flip to the back camera on your hands doing one real step of what this line is about.${her ? ` ${her}.` : ''} Start once the step has begun.`,
      in_frame: 'Your hands at work.',
      set_up_first: 'Film this one where you actually work.',
    }
  }
  return { camera: 'front', action: 'Look into the lens and talk it through, hands relaxed.', in_frame: 'You, talking.', set_up_first: null }
}

/** The saved screen whose words overlap the line most; ties go to the first. */
export function pickScreenFor(line: string, screens: ReadonlyArray<string>): string | null {
  const list = screens.map(clean).filter(Boolean)
  if (!list.length) return null
  const lw = new Set(clean(line).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(' ').filter((w) => w.length >= 4))
  let best = 0, bestScore = -1
  list.forEach((s, k) => {
    const score = s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(' ').filter((w) => lw.has(w)).length
    if (score > bestScore) { best = k; bestScore = score }
  })
  return list[best]
}

// ── THE PROMPT LINES (before writing) ──────────────────────────────────────

/** What the writer is told, so the words are written FOR the shot. */
export function productShotBrief(i: ShotInput, goal: unknown): string {
  const n = name0(i.productName)
  const count = showScenesFor(goal, i.pick.kind)
  if (count === 0) {
    return `\n- ${n.toUpperCase()} IS NOT SHOWN ON CAMERA in this video: every scene is her face. Write no line that depends on seeing it, and no direction to hold, open or demonstrate it.`
  }
  const proof = proofShot(i)
  const lines = [`\n- SHOWING ${n.toUpperCase()} (${count} scene${count > 1 ? 's' : ''}; everything is filmed on her phone, never a screen recording or b-roll):`]
  if (heroInHook(goal, i.pick.kind)) lines.push(`  * First beat, front camera: ${heroShot(i).action}`)
  lines.push(`  * One beat whose line is about ${n} (not the first, not the last), BACK camera: ${proof.action} Before it: ${proof.set_up_first}`)
  lines.push(`  * Write that beat's words to say what she is doing while she does it, in the same order. Name only screens or steps her facts name.`)
  lines.push(`  * Every other beat is her face on the front camera.`)
  return lines.join('\n')
}

// ── THE CHECK (after writing) ──────────────────────────────────────────────

export interface ShotBeat {
  section?: unknown
  line?: unknown
  action_posing?: unknown
  camera?: unknown
  [k: string]: unknown
}

/** A move made to the lens: right for the front camera, wrong for the back. */
const SELFIE_MOVE = /\b(?:chest height|beside (?:your|her) face|next to (?:your|her) (?:face|head)|eye contact|into the lens|to the lens|at the lens|lean(?:s|ing)? in|nods?|smiles? at|palms? up|open (?:both )?hands)\b/i
/** A move only the back camera can film. */
const BACK_MOVE = /\b(?:back camera|rear camera|close[- ]?up|over (?:your|her) shoulder|laptop|on (?:the|its|her|your) screen|tap(?:s|ping)? (?:through|on)|scroll(?:s|ing)?)\b/i
const FACE_SECTION = /\b(hook|re-?hook|cta|call to action|close|closing|outro|ask|sign[- ]?off)\b/i
const SHOWS_IT = /\b(?:hold(?:s|ing)?|open(?:s|ing)?|pour(?:s|ing)?|unbox\w*|tip(?:s|ping)?|twist(?:s|ing)?|cut(?:s|ting)?|bite|spread(?:s|ing)?|press(?:es|ing)?|swatch\w*|rub(?:s|bing)?|plug(?:s|ging)?|switch(?:es|ing)? (?:it )?on|lift(?:s|ing)?|turn(?:s|ing)? (?:the|it)|show(?:s|ing)? (?:the|it|off)|scroll(?:s|ing)?|tap(?:s|ping)?|taste(?:s|ing)?|appl(?:y|ies|ying)|wear(?:s|ing)?|back camera|close[- ]?up)\b/i

const TALK = 'Look into the lens and talk it through, hands relaxed.'
const text = (v: unknown) => (typeof v === 'string' ? v : '')

function namesProduct(line: string, words: ReadonlyArray<string>): boolean {
  const l = line.toLowerCase()
  return words.some((w) => w.length >= 4 && l.includes(w.toLowerCase()))
}

/** Words the product is called by: its name's words of 4+ letters. */
export function productWordsOf(name: string): string[] {
  return clean(name).replace(/\([^)]*\)/g, ' ').split(/[^A-Za-z]+/).filter((w) => w.length >= 4 && !/^(the|and|with|from|your|this)$/i.test(w))
}

export interface ShotResult<T> {
  script: T[]
  kind: ShowKind
  device: ShowDevice | null
  /** Beats that show the product. */
  shown: number[]
  /** Beats whose camera was changed to match their action. */
  camerasFixed: number
  /** Show directions removed because the product is not shown in this video. */
  removed: number
  reason: 'shown' | 'not_named' | 'talk_only' | 'no_product'
}

/**
 * Make the finished script's scenes match the playbook:
 *   1. talk_only: no beat may direct holding or demonstrating the product;
 *   2. the proof beat (a body beat whose line names it) gets the back-camera
 *      proof shot, unless the writer already wrote a back-camera show there;
 *   3. sell/launch with the product in hand: the first beat holds it, front;
 *   4. every beat's camera matches its action (a selfie move is front, a
 *      laptop or close-up is back), first and last beats stay her face.
 * Writes `camera`, `action_posing`, `in_frame` and `set_up_first` on the beats
 * it sets. Never changes a spoken line.
 */
export function applyProductShots<T extends ShotBeat>(script: readonly T[], i: ShotInput & { goal?: unknown; row?: string }): ShotResult<T> {
  const out = script.map((b) => b)
  const base = { script: out, kind: i.pick.kind, device: i.pick.device, shown: [] as number[], camerasFixed: 0, removed: 0 }
  const words = productWordsOf(i.productName)
  const spoken = out.map((b, k) => (text(b?.line).trim() ? k : -1)).filter((k) => k >= 0)
  const first = spoken[0] ?? -1, last = spoken[spoken.length - 1] ?? -1
  const isEdge = (k: number) => k === first || k === last || FACE_SECTION.test(text(out[k]?.section))

  // 4 first: the camera follows the action, on every beat.
  let camerasFixed = 0
  for (const k of spoken) {
    const b = out[k]
    const act = text(b.action_posing)
    const cam = text(b.camera).toLowerCase()
    let want: 'front' | 'back' | null = null
    if (cam !== 'front' && cam !== 'back') want = !isEdge(k) && BACK_MOVE.test(act) ? 'back' : 'front'
    else if (cam === 'back' && (isEdge(k) || (SELFIE_MOVE.test(act) && !BACK_MOVE.test(act)))) want = 'front'
    else if (cam !== 'back' && !isEdge(k) && BACK_MOVE.test(act)) want = 'back'
    if (want && want !== cam) { out[k] = { ...b, camera: want }; camerasFixed += 1 }
  }

  if (!clean(i.productName) || !words.length) return { ...base, camerasFixed, reason: 'no_product' }

  if (i.pick.kind === 'talk_only') {
    let removed = 0
    for (const k of spoken) {
      const b = out[k]
      const act = text(b.action_posing)
      if (SHOWS_IT.test(act) && (namesProduct(act, words) || namesProduct(text(b.line), words))) {
        out[k] = { ...b, action_posing: TALK, camera: 'front' }
        removed += 1
      }
    }
    return { ...base, camerasFixed, removed, reason: 'talk_only' }
  }

  const shown: number[] = []
  const about = spoken.filter((k) => namesProduct(text(out[k].line), words))
  const body = about.filter((k) => !isEdge(k))
  // The proof beat: the first body beat about it; a held product may use the
  // first beat about it that is not the hook when the body never names it.
  const proofAt = body[0] ?? (i.pick.kind === 'in_hand' ? about.find((k) => k !== first && k !== last) : undefined)
  if (proofAt !== undefined) {
    const b = out[proofAt]
    const act = text(b.action_posing)
    const already = text(b.camera).toLowerCase() === 'back' && SHOWS_IT.test(act) && !SELFIE_MOVE.test(act)
    const shot = proofShot(i, text(b.line))
    out[proofAt] = already
      ? { ...b, in_frame: shot.in_frame, set_up_first: shot.set_up_first }
      : { ...b, camera: shot.camera, action_posing: shot.action, in_frame: shot.in_frame, set_up_first: shot.set_up_first }
    shown.push(proofAt)
  }
  if (heroInHook(i.goal, i.pick.kind) && first >= 0 && first !== proofAt) {
    const shot = heroShot(i)
    out[first] = { ...out[first], camera: 'front', action_posing: shot.action, in_frame: shot.in_frame, set_up_first: shot.set_up_first }
    shown.unshift(first)
  }
  // More show scenes than the goal wants (outside a teach row, where every
  // step is shown): the extras go back to her face.
  const cap = showScenesFor(i.goal, i.pick.kind)
  if (i.row !== 'teach') {
    for (const k of spoken) {
      if (shown.includes(k)) continue
      const b = out[k]
      if (text(b.camera).toLowerCase() === 'back' && namesProduct(text(b.line), words) && shown.length >= cap) {
        out[k] = { ...b, camera: 'front', action_posing: TALK }
      }
    }
  }
  return { ...base, script: out, shown, camerasFixed, reason: shown.length ? 'shown' : 'not_named' }
}

/**
 * Every spoken beat names ONE camera. Measured 10 Dec: on live-38-3, 22 of 25
 * scripts shipped beats with no camera at all (beats added or rewritten after
 * the camera step). A beat with no camera is her face unless its own action is
 * a back-camera move. Run last, right before the script is saved.
 */
export function fillBeatCameras<T extends ShotBeat>(script: readonly T[]): { script: T[]; filled: number } {
  const spoken = script.map((b, k) => (text(b?.line).trim() ? k : -1)).filter((k) => k >= 0)
  const first = spoken[0] ?? -1, last = spoken[spoken.length - 1] ?? -1
  let filled = 0
  const out = script.map((b, k) => {
    if (!spoken.includes(k)) return b
    const cam = text(b.camera).toLowerCase()
    if (cam === 'front' || cam === 'back') return b
    filled += 1
    const edge = k === first || k === last || FACE_SECTION.test(text(b.section))
    return { ...b, camera: !edge && BACK_MOVE.test(text(b.action_posing)) ? 'back' : 'front' }
  })
  return { script: out, filled }
}
