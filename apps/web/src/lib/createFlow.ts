/**
 * Create flow v5 (owner decisions 2026-12-09): Questions, Pick a direction and
 * Write are three separate screens. Their ORDER is the one switch below.
 *
 *   two-step (server says it can):   Questions → Pick a direction → Write
 *   today (server has not said so):  Pick a direction → Write → (NEEDS_STORY) Questions → Write
 *
 * The contract is written up in design-handoff/specs/create-flow-v5-two-step.md.
 * Everything here is a pure reader or a tiny per-account memory, so both orders
 * are tested without rendering the screen.
 */

/** Request field (client → server) and signal field (server → client). */
export const ANGLE_AFTER_ANSWERS_FIELD = 'angle_after_answers'
/** 409 code: the answers are in, pick a direction; carries `angles`. */
export const PICK_ANGLE_CODE = 'PICK_ANGLE'

export interface FlowAngle { kind: string; label: string; gist: string }
export type FlowStep = 'questions' | 'direction' | 'write'

/** The screens in the order a creator meets them. */
export function flowOrder(twoStep: boolean): FlowStep[] {
  return twoStep ? ['questions', 'direction', 'write'] : ['direction', 'write', 'questions', 'write']
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** true / false when the body says, null when it says nothing (no change). */
export function readTwoStepSignal(body: unknown): boolean | null {
  const v = (body as Record<string, unknown> | null | undefined)?.[ANGLE_AFTER_ANSWERS_FIELD]
  return typeof v === 'boolean' ? v : null
}

export function readAngles(v: unknown): FlowAngle[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((a) => {
    const o = (a ?? {}) as Record<string, unknown>
    const kind = str(o.kind); const gist = str(o.gist)
    if (!kind || !gist) return []
    return [{ kind, gist, label: str(o.label) || kind }]
  }).slice(0, 3)
}

/** A PICK_ANGLE 409 body → the directions to show. Null for any other body. */
export function readPickAngle(body: unknown): { angles: FlowAngle[]; lead: string } | null {
  const o = (body ?? {}) as Record<string, unknown>
  if (o.code !== PICK_ANGLE_CODE) return null
  return { angles: readAngles(o.angles), lead: str(o.error) }
}

/** What the next generate-blueprint request carries about the angle. */
export function angleRequestFields(o: {
  twoStep: boolean
  angles: readonly FlowAngle[]
  picked: string | null
  /** The server asked for a pick and offered nothing: write without one. */
  declined?: boolean
}): { angle?: { kind: string; gist: string; offered: string[] }; angle_after_answers?: boolean } {
  const a = o.angles.find((x) => x.kind === o.picked)
  if (a) return { angle: { kind: a.kind, gist: a.gist, offered: o.angles.map((x) => x.kind) } }
  if (o.twoStep) return { [ANGLE_AFTER_ANSWERS_FIELD]: !o.declined }
  return {}
}

// ── memory, per account (like the final-writer flag in qeV2.ts) ─────────────
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const safe = <T>(f: () => T, d: T): T => { try { return f() } catch { return d } }
const local = (): Store | null => safe(() => (typeof localStorage === 'undefined' ? null : localStorage), null)
const session = (): Store | null => safe(() => (typeof sessionStorage === 'undefined' ? null : sessionStorage), null)

/** The switch. Only an explicit `angle_after_answers` from the server moves it. */
export function rememberTwoStep(userId: string | null | undefined, v: boolean | null, s: Store | null = local()): void {
  if (!userId || !s || v === null) return
  safe(() => (v ? s.setItem(`twin.twoStep.${userId}`, '1') : s.removeItem(`twin.twoStep.${userId}`)), undefined)
}
export function twoStepKnown(userId: string | null | undefined, s: Store | null = local()): boolean {
  if (!userId || !s) return false
  return safe(() => s.getItem(`twin.twoStep.${userId}`) === '1', false)
}

/** Per build: the direction screen was answered, so a re-run does not show it again. */
export function rememberDirection(buildKey: string, s: Store | null = session()): void {
  if (s) safe(() => s.setItem(`twin.direction.${buildKey}`, '1'), undefined)
}
export function directionChosen(buildKey: string, s: Store | null = session()): boolean {
  return !!s && safe(() => s.getItem(`twin.direction.${buildKey}`) === '1', false)
}

// ── question screen ──────────────────────────────────────────────────────────

/** A yes/no question is marked by the server's `quick: ['Yes', 'No']`
 *  (supabase/functions/_shared/finalWriter.ts). Nothing is read from wording. */
export function isYesNo(q: { quick?: readonly string[] | null }): boolean {
  const quick = (q.quick ?? []).map((x) => x.trim().toLowerCase())
  return quick.length === 2 && quick.includes('yes') && quick.includes('no')
}

const COUNT = ['', 'One', 'Two', 'Three'] as const

/** The intro, counting the questions on screen (max 3). The server's own
 *  count phrase ("A few specific questions first.") is replaced; the rest of
 *  its sentence is kept. */
export function questionCountLead(n: number, lead: string): string {
  const k = Math.max(1, Math.min(3, Math.floor(n) || 1))
  const noun = k === 1 ? 'question' : 'questions'
  const t = (lead ?? '').trim()
  if (!t) return `${COUNT[k]} ${noun}.`
  const m = /^(?:a few|a couple of|one|two|three|\d+)((?:\s+specific)?)\s+questions?\b/i.exec(t)
  let out = m ? `${COUNT[k]}${m[1]} ${noun}${t.slice(m[0].length)}` : `${COUNT[k]} ${noun}. ${t}`
  out = k === 1 ? out.replace(/\bskip them\b/g, 'skip it') : out.replace(/\bskip it\b/g, 'skip them')
  return out
}

/** The skip button always reads "Skip", whatever label the server sent. */
export const SKIP_BUTTON_LABEL = 'Skip'
