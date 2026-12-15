// THE CREATE FLOW CONTRACT, CLIENT SIDE (server contract v1, 10 Dec 2026).
//
// Spec: /mnt/project-files/spec/create-flow-final.md, "## Contract (server, v1)".
// One endpoint (generate-blueprint), the same body on every step, and only
// `flow_step` moves: questions → directions → write. Nothing is charged before
// `write`; a write is charged once per `idempotency_key`.
//
// Everything here is pure (no React, no network), so the whole order is tested
// without the screen. The call itself is `callFlow` at the bottom.
import { supabase } from './supabase'

export type FlowStart = 'idea' | 'reference' | 'gallery' | 'product'
export type FlowGoal = 'sell' | 'leads' | 'teach' | 'story' | 'conversation' | 'decide'
export type FlowLength = 30 | 60 | 90 | 'same'
export type FlowStepName = 'questions' | 'directions' | 'write'
export type Ingredient = 'hook' | 'problem' | 'proof' | 'payoff'

/** What the Create screen hands the flow screen (router state). */
export interface FlowSetup {
  start: FlowStart
  reference_note?: string
  reference_url?: string
  selected_product_id?: string | null
  goal: FlowGoal
  target_seconds: FlowLength
  /** "Make a new version" of a link she already used: a new script on purpose, never a replay. */
  regenerate?: boolean
  /** How this video ends (Create's "End this video with"): her ending's text, `null` = "No ask",
   *  left out = the server picks her best fit. Rides every step, like the goal. */
  cta?: string | null
}

export const GOALS_NEEDING_PRODUCT: ReadonlySet<FlowGoal> = new Set(['sell', 'leads'])

/**
 * The pop-up she sees when she taps Skip (owner, 15 Dec). The server sends it
 * on a question as `skip_note` (#1563); a question without one gets
 * DEFAULT_SKIP_NOTE. "Write anyway" always goes on to write.
 */
export interface SkipNote { title: string; body: string; answer: string; writeAnyway: string }
export const DEFAULT_SKIP_NOTE: SkipNote = {
  title: 'This is the part only you can tell',
  body: 'Twin asks only when your real moment is what makes viewers stop and trust you. Without it, your script will be more general.',
  answer: 'Go back and answer',
  writeAnyway: 'Write anyway',
}
export interface FlowQuestion { key: string; ingredient: Ingredient | null; question: string; canSkip: boolean; skipNote: SkipNote }
export interface FlowDirection {
  kind: string
  label: string
  gist: string
  hook: string | null
  uses: Array<{ id: string; text: string }>
  needs: string[]
}

export type FlowReply =
  | { step: 'questions'; questions: FlowQuestion[]; goalResolved: string | null }
  | { step: 'directions'; directions: FlowDirection[]; goalResolved: string | null }
  | { step: 'write'; id: string; body: Record<string, unknown> }
  | { step: 'stop'; reason: string; missing: string[]; questions: FlowQuestion[]; refunded: boolean }

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const INGREDIENTS: readonly string[] = ['hook', 'problem', 'proof', 'payoff']

/** A setup the server would refuse with a 400 is refused here first, in her words. */
export const isLinkStart = (s: FlowSetup): boolean => s.start === 'reference' || s.start === 'gallery'

export function setupProblem(s: FlowSetup): string | null {
  if (s.start === 'idea' && !str(s.reference_note)) return 'Your idea is missing.'
  if ((s.start === 'reference' || s.start === 'gallery') && !str(s.reference_url)) return 'The video link is missing.'
  if (s.start === 'product' && !str(s.selected_product_id ?? '')) return 'Pick a product.'
  if (GOALS_NEEDING_PRODUCT.has(s.goal) && !str(s.selected_product_id ?? '')) return 'Pick a product for this goal.'
  if (s.target_seconds === 'same' && s.start !== 'reference' && s.start !== 'gallery') return '“Same as theirs” needs a video you liked.'
  return null
}

/** The request body for one step. Every answer so far rides every step. */
export function flowBody(o: {
  setup: FlowSetup
  step: FlowStepName
  answers: Record<string, string>
  skip: boolean
  direction?: { kind: string; gist: string } | null
  idempotencyKey?: string
  /** From ingest-reference; required whenever reference_url is sent. */
  transcriptId?: string | null
}): Record<string, unknown> {
  const s = o.setup
  const body: Record<string, unknown> = {
    start: s.start,
    goal: s.goal,
    target_seconds: s.target_seconds,
    flow_step: o.step,
    readiness_answers: { ...o.answers },
    skip_questions: o.skip,
  }
  if (str(s.reference_note)) body.reference_note = str(s.reference_note)
  if (str(s.reference_url)) {
    body.reference_url = str(s.reference_url)
    if (str(o.transcriptId ?? '')) body.transcript_id = str(o.transcriptId ?? '')
  }
  body.selected_product_id = str(s.selected_product_id ?? '') || null
  if (s.cta === null) body.cta = null
  else if (str(s.cta ?? '')) body.cta = str(s.cta ?? '')
  if (o.step === 'write') {
    if (!o.direction) throw new Error('A write needs a direction')
    body.direction = { kind: o.direction.kind, gist: o.direction.gist }
    if (!o.idempotencyKey) throw new Error('A write needs an idempotency key')
    body.idempotency_key = o.idempotencyKey
    if (s.regenerate) body.regenerate = true
  }
  return body
}

function readSkipNote(v: unknown): SkipNote {
  const o = (v ?? {}) as Record<string, unknown>
  return {
    title: str(o.title) || DEFAULT_SKIP_NOTE.title,
    body: str(o.body) || DEFAULT_SKIP_NOTE.body,
    answer: str(o.answer) || DEFAULT_SKIP_NOTE.answer,
    writeAnyway: str(o.writeAnyway) || DEFAULT_SKIP_NOTE.writeAnyway,
  }
}

function readQuestions(v: unknown): FlowQuestion[] {
  return arr(v).flatMap((q) => {
    const o = (q ?? {}) as Record<string, unknown>
    // Older bodies name the key `field`.
    const key = str(o.key) || str(o.field); const question = str(o.question)
    if (!key || !question) return []
    const ing = str(o.ingredient)
    return [{ key, question, ingredient: INGREDIENTS.includes(ing) ? (ing as Ingredient) : null, canSkip: o.can_skip !== false, skipNote: readSkipNote(o.skip_note) }]
  }).slice(0, 3)
}

function readDirections(v: unknown): FlowDirection[] {
  return arr(v).flatMap((d) => {
    const o = (d ?? {}) as Record<string, unknown>
    const kind = str(o.kind); const gist = str(o.gist)
    if (!kind || !gist) return []
    return [{
      kind, gist,
      label: str(o.label) || kind,
      hook: str(o.hook) || null,
      uses: arr(o.uses).flatMap((u) => {
        const x = (u ?? {}) as Record<string, unknown>
        return str(x.text) ? [{ id: str(x.id), text: str(x.text) }] : []
      }),
      needs: arr(o.needs).map(str).filter(Boolean),
    }]
  }).slice(0, 3)
}

/** A 200 body → what the screen does next. Null for a body it does not understand. */
export function readFlowReply(body: unknown): FlowReply | null {
  const o = (body ?? {}) as Record<string, unknown>
  const goalResolved = str(o.goal_resolved) || null
  switch (o.flow_step) {
    case 'questions': return { step: 'questions', questions: readQuestions(o.questions), goalResolved }
    case 'directions': return { step: 'directions', directions: readDirections(o.directions), goalResolved }
    case 'write': return str(o.id) ? { step: 'write', id: str(o.id), body: o } : null
    case 'stop': return {
      step: 'stop', reason: str(o.reason) || 'no_material',
      missing: arr(o.missing).map(str).filter(Boolean),
      questions: readQuestions(o.questions),
      refunded: o.refunded === true,
    }
    default: break
  }
  // ⚠️ THE LIVE EDGE (10 Dec) DOES NOT LABEL EVERY REPLY. A successful write is
  // the saved row with no `flow_step`, and a question or stop raised DURING the
  // write comes back in the older 409 shapes. Read those the same way, so a
  // written script is never shown as an error.
  if (str(o.id) && (o.blueprint !== undefined || o.final_writer === true)) return { step: 'write', id: str(o.id), body: o }
  if (o.code === 'NEEDS_STORY' && arr(o.questions).length > 0) {
    return { step: 'questions', questions: readQuestions(arr(o.questions).map((q) => ({ can_skip: o.can_skip, ...(q as object) }))), goalResolved }
  }
  if (typeof o.stop_reason === 'string' || o.code === 'NEEDS_STORY') {
    const missing = arr(o.missing).map(str).filter(Boolean)
    const remedies = arr(o.remedies).map(str).filter(Boolean)
    return { step: 'stop', reason: str(o.stop_reason) || 'no_material', missing: missing.length ? missing : remedies.slice(0, 3), questions: [], refunded: true }
  }
  return null
}

/** Plain words for a non-200 status. */
export function errorText(status: number, body: unknown): string {
  const msg = str((body as Record<string, unknown> | null)?.error)
  if (status === 402) return 'You’ve used your videos. Pick a plan to keep going.'
  if (status === 429) return 'Twin is busy right now. Wait a minute and try again.'
  if (status === 401) return 'Please sign in again.'
  return msg || 'Something went wrong. Nothing was charged. Try again.'
}

export type FlowCall = { ok: true; reply: FlowReply } | { ok: false; status: number; text: string }

/** One step against the server. Never throws: a network loss is status 0. */
export async function callFlow(body: Record<string, unknown>): Promise<FlowCall> {
  const { data, error } = await supabase.functions.invoke('generate-blueprint', { body })
  if (!error) {
    const reply = readFlowReply(data)
    return reply ? { ok: true, reply } : { ok: false, status: 200, text: errorText(500, null) }
  }
  const ctx = (error as { context?: Response }).context
  let status = 0
  let parsed: unknown = null
  if (ctx && typeof ctx.status === 'number') {
    status = ctx.status
    try { parsed = await ctx.json() } catch { parsed = null }
  }
  // A question or a stop arrives as a 409 from the write path; read it the same way.
  const late = status === 409 ? readFlowReply(parsed) : null
  if (late && (late.step === 'stop' || late.step === 'questions')) return { ok: true, reply: late }
  return { ok: false, status, text: status === 0 ? 'Lost connection.' : errorText(status, parsed) }
}
