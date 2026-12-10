/**
 * Create flow v5 (owner decisions 2026-12-09/10): Questions, Pick a direction and
 * Write are three separate screens, in this order, for every account:
 *
 *   Questions → Pick a direction → Write   (only the write is charged)
 *
 * It speaks the server's own two free steps (generate-blueprint, final writer,
 * `flowStepOf` in supabase/functions/_shared/finalWriter.ts):
 *   1. `flow_step: 'questions'`  → a NEEDS_STORY body with its questions, or
 *      `{ flow_step: 'questions', questions: [] }` when there is nothing to ask.
 *   2. `flow_step: 'directions'` → `{ flow_step: 'directions', directions: [...] }`.
 *   3. the same request with `angle` → the script (the only charged step).
 * A request with neither `flow_step` nor `angle` is the old single request (it
 * writes), used only when the server offered no direction to pick.
 *
 * Everything here is a pure reader, so the order is tested without the screen.
 */

/** Request field (client → server) and signal field (server → client). */
export const ANGLE_AFTER_ANSWERS_FIELD = 'angle_after_answers'
/** 409 code: the answers are in, pick a direction; carries `angles`. */
export const PICK_ANGLE_CODE = 'PICK_ANGLE'

export interface FlowAngle { kind: string; label: string; gist: string }
export type FlowStep = 'questions' | 'direction' | 'write'

/** The screens in the order a creator meets them. */
export const FLOW_STEP_FIELD = 'flow_step'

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

/** What the next generate-blueprint request carries about the angle and step. */
export function angleRequestFields(o: {
  twoStep: boolean
  angles: readonly FlowAngle[]
  picked: string | null
  /** The server offered nothing to pick: write without one. */
  declined?: boolean
  /** The question step is over (nothing left to ask, or she skipped). */
  questionsDone?: boolean
}): { angle?: { kind: string; gist: string; offered: string[] }; flow_step?: 'questions' | 'directions' } {
  const a = o.angles.find((x) => x.kind === o.picked)
  if (a) return { angle: { kind: a.kind, gist: a.gist, offered: o.angles.map((x) => x.kind) } }
  if (!o.twoStep || o.declined) return {}
  return { [FLOW_STEP_FIELD]: o.questionsDone ? 'directions' : 'questions' } as { flow_step: 'questions' | 'directions' }
}

export type FlowStepReply =
  | { kind: 'questions'; body: Record<string, unknown> }
  | { kind: 'no_questions' }
  | { kind: 'directions'; angles: FlowAngle[] }

/**
 * A 200 reply to a free step, or null when the reply is a written script.
 * ⚠️ READ BEFORE THE REPLY IS TREATED AS A GENERATION: a step reply has no id,
 * and treating it as a script would send her to /result/undefined.
 */
export function readFlowStepReply(body: unknown): FlowStepReply | null {
  const o = (body ?? {}) as Record<string, unknown>
  if (o[FLOW_STEP_FIELD] === 'questions') {
    const qs = Array.isArray(o.questions) ? o.questions : []
    return qs.length ? { kind: 'questions', body: { ...o, code: 'NEEDS_STORY' } } : { kind: 'no_questions' }
  }
  if (o[FLOW_STEP_FIELD] === 'directions') return { kind: 'directions', angles: readAngles(o.directions) }
  return null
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
