/**
 * QE v2 — the app side of docs/notes/qe-v2-contract.md.
 *
 * Pure readers of generate-blueprint's responses (field names from main at
 * 9aa1a852) and the small per-build / per-account memory the question step
 * needs. No rendering here, so the contract test can run every fixture
 * through the same code the screens use.
 */

export const QE_MAX_QUESTIONS = 3
export const QE_DEFAULT_SKIP_LABEL = 'Skip and write now'
/** The server stops waiting for the writing call at ~110 s (FINAL_DELIVER_BY_MS). */
export const QE_DELIVER_BY_MS = 110_000
/** A question round that cannot render in this long is skipped, never stuck (design §11). */
export const QE_RENDER_FALLBACK_MS = 10_000

export interface QeQuestion { field: string; question: string; kind?: string; quick?: string[] }
export interface QeNextStep { kind: string; suggestion: string; where: { path: string; label: string } }

/** What a NEEDS_STORY 409 asks the app to show. */
export type QeNeeds =
  | { view: 'questions'; questions: QeQuestion[]; skipLabel: string; canSkip: boolean; askedSoFar: number | null; maxQuestions: number; lead: string }
  | { view: 'message'; message: string; steps: QeNextStep[]; missing: string[]; retryAsks: boolean; retryQuestions: QeQuestion[] }

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [])

export function readQuestions(v: unknown): QeQuestion[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((q) => {
    const o = (q ?? {}) as Record<string, unknown>
    const field = str(o.field); const question = str(o.question)
    if (!field || !question) return []
    const quick = strs(o.quick).slice(0, 4)
    return [{ field, question, ...(str(o.kind) ? { kind: str(o.kind) } : {}), ...(quick.length ? { quick } : {}) }]
  })
}

export function readSteps(v: unknown): QeNextStep[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((s) => {
    const o = (s ?? {}) as { kind?: unknown; suggestion?: unknown; where?: { path?: unknown; label?: unknown } }
    const suggestion = str(o.suggestion)
    if (!suggestion) return []
    const path = str(o.where?.path)
    return [{ kind: str(o.kind) || 'other', suggestion, where: { path: path.startsWith('/') ? path : '/v2', label: str(o.where?.label) || 'Create' } }]
  })
}

/** Reads a NEEDS_STORY body (the raw 409 JSON) into what the screen shows.
 *  Never returns a view with no way forward: a message always carries at
 *  least the in-place answer box (the screen's job) and any steps sent. */
export function readNeedsStory(body: Record<string, unknown>): QeNeeds {
  const questions = readQuestions(body.questions).slice(0, QE_MAX_QUESTIONS)
  const asked = typeof body.asked_so_far === 'number' && Number.isFinite(body.asked_so_far) ? body.asked_so_far : null
  const max = typeof body.max_questions === 'number' && body.max_questions > 0 ? body.max_questions : QE_MAX_QUESTIONS
  if (questions.length) {
    return {
      view: 'questions', questions, canSkip: body.can_skip === true,
      skipLabel: str(body.skip_label) || QE_DEFAULT_SKIP_LABEL,
      askedSoFar: asked, maxQuestions: max, lead: str(body.error),
    }
  }
  // Card stop (3.L): with retry_asks, the kind:'question' steps that carry a
  // question key are asked here; every other step stays a link.
  const retryAsks = body.retry_asks === true
  const rawSteps = Array.isArray(body.next_steps) ? body.next_steps as Array<Record<string, unknown>> : []
  const isAsk = (s: Record<string, unknown>) => retryAsks && s?.kind === 'question' && !!str(s.field) && !!str(s.suggestion)
  const retryQuestions = readQuestions(rawSteps.filter(isAsk).map((s) => ({ field: s.field, question: s.suggestion, kind: 'question', quick: s.quick }))).slice(0, QE_MAX_QUESTIONS)
  return {
    view: 'message',
    message: str(body.error) || 'Not enough of your own material for this request yet.',
    steps: readSteps(rawSteps.filter((s) => !isAsk(s))), missing: strs(body.missing), retryAsks, retryQuestions,
  }
}

/** blueprint.final_note (IDX:18823). A string there is the worker's request note, not this. */
export interface QeFinalNote { short: boolean; underBar: boolean; missing: string[]; offTopic: boolean }
export function readFinalNote(blueprint: unknown): QeFinalNote | null {
  const n = (blueprint as { final_note?: unknown } | null | undefined)?.final_note
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null
  const o = n as Record<string, unknown>
  const missing = strs(o.missing)
  if (o.short !== true && !missing.length) return null
  return { short: o.short === true, underBar: o.under_bar === true, missing, offTopic: o.off_topic === true }
}

/** final_writer from a 200 (blueprint.facts_only.final_writer) or a 409 body (top level). */
export function readFinalWriter(x: unknown): boolean | null {
  const o = (x ?? {}) as Record<string, unknown>
  if (typeof o.final_writer === 'boolean') return o.final_writer
  const fo = (o.blueprint as { facts_only?: { final_writer?: unknown } } | undefined)?.facts_only
  if (fo && typeof fo.final_writer === 'boolean') return fo.final_writer
  return null
}

// ── memory ────────────────────────────────────────────────────────────────
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const safe = <T>(f: () => T, d: T): T => { try { return f() } catch { return d } }
const local = (): Store | null => safe(() => (typeof localStorage === 'undefined' ? null : localStorage), null)
const session = (): Store | null => safe(() => (typeof sessionStorage === 'undefined' ? null : sessionStorage), null)

/** 3.E-1: remember the writer path per account. A response without the field clears it. */
export function rememberFinalWriter(userId: string | null | undefined, v: boolean | null, s: Store | null = local()): void {
  if (!userId || !s) return
  safe(() => (v === true ? s.setItem(`twin.finalWriter.${userId}`, '1') : s.removeItem(`twin.finalWriter.${userId}`)), undefined)
}
export function finalWriterKnown(userId: string | null | undefined, s: Store | null = local()): boolean {
  if (!userId || !s) return false
  return safe(() => s.getItem(`twin.finalWriter.${userId}`) === '1', false)
}

/** The count the server sent, kept per build so a reclaimed tab still sends it. */
export function rememberAskedSoFar(buildKey: string, n: number | null, s: Store | null = session()): void {
  if (!s) return
  safe(() => (n === null ? s.removeItem(`twin.foAsked.${buildKey}`) : s.setItem(`twin.foAsked.${buildKey}`, String(Math.max(0, Math.min(9, Math.floor(n)))))), undefined)
}
export function recallAskedSoFar(buildKey: string, s: Store | null = session()): number {
  if (!s) return 0
  const n = Number(safe(() => s.getItem(`twin.foAsked.${buildKey}`), null))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** Request fields for the next call of the same build. */
export function echoFields(askedSoFar: number): { fo_asked?: number } {
  return askedSoFar > 0 ? { fo_asked: askedSoFar } : {}
}

/** Loading bar: a clock up to the 110 s guard, then held until the script arrives. */
export function progressAt(elapsedMs: number): number {
  if (!(elapsedMs > 0)) return 6
  const t = Math.min(1, elapsedMs / QE_DELIVER_BY_MS)
  // Fast at first, slower near the guard; never claims done.
  return Math.round(6 + 89 * (1 - Math.pow(1 - t, 2)))
}
