/**
 * PRACTICE VIEWER SCORING SHEET (Lane C, step 0: MEASURING ONLY).
 *
 * Scores a finished script on four things the owner's blind read names:
 * hook strength, shape, message ladder, and whether every line traces to her
 * material. Offline and deterministic: no model call, no I/O. It steers
 * nothing until it agrees with the owner's blind read (r >= 0.5 and mean
 * absolute gap <= 0.5, on both sets); scripts/ops/viewerAgreement.mjs checks.
 *
 * Reuse, not copies:
 *  - hook strength: hookJudge.scoreHook (1..5);
 *  - shape: craftJudge.craftFeatures (proof placement, one thread, one CTA last);
 *  - trace: per-line support is computed by the caller with
 *    panelBlindPack.supportScore (the same overlap the blind pack reports) and
 *    passed in, so there is one support measure in the repo.
 * New here: only the message-ladder read (rise, turn, pay-off, close).
 */
import { scoreHook } from './hookJudge.js'
import { craftFeatures, contentWords } from './craftJudge.js'

export interface ViewerInput {
  /** Spoken lines, in order. */
  lines: readonly string[]
  /** Per-line support 0..1 against her material (null = not measurable). Same length as lines. */
  support?: ReadonlyArray<number | null>
}

export interface ViewerSheet {
  /** Each 0..1. */
  hook: number
  shape: number
  ladder: number
  trace: number
  /** 1..5, the owner's blind-read scale, rounded to 0.5. */
  overall: number
  /** Unrounded, for agreement. */
  raw: number
  ladder_parts: { rise: boolean; turn: boolean; payoff: boolean; close: boolean }
}

/** Fixed, not fitted to the owner's scores (so the agreement check is honest). */
export const VIEWER_WEIGHTS = { hook: 0.3, shape: 0.25, ladder: 0.25, trace: 0.2 } as const
/** Lines at or above this support count as traced to her material. */
export const TRACE_MIN = 0.5

const TURN = /\b(but|until|then|so|that's when|turns out|instead|except|now|which is why|because)\b/i
const RISE = /\?|\b(problem|mistake|wrong|hard|stuck|nobody|never|lost|cost|worried|scared|almost)\b|\d/i
const CTA = /\b(link|bio|comment|follow|save|share|dm|order|shop|book|sign up|try it|get yours)\b/i

const overlap = (a: Set<string>, b: Set<string>): boolean => { for (const x of a) if (b.has(x)) return true; return false }

/** Rise (an open problem/number/question early), turn (a change in the middle),
 *  pay-off (a line after the turn that answers the opening), close (ends on CTA or her line). */
export function ladderParts(lines: readonly string[]): ViewerSheet['ladder_parts'] {
  const L = lines.map((l) => l.trim()).filter(Boolean)
  const n = L.length
  if (n < 3) return { rise: false, turn: false, payoff: false, close: false }
  const third = Math.max(1, Math.floor(n / 3))
  const rise = L.slice(0, third + 1).some((l) => RISE.test(l))
  const turnAt = L.findIndex((l, i) => i >= 1 && i < n - 1 && TURN.test(l))
  const turn = turnAt >= 0
  const open = contentWords(L.slice(0, Math.min(2, n)).join(' '))
  const payoff = turn && L.slice(turnAt + 1, n).some((l) => overlap(contentWords(l), open))
  const close = CTA.test(L[n - 1]!) || overlap(contentWords(L[n - 1]!), open)
  return { rise, turn, payoff, close }
}

export function viewerSheet(input: ViewerInput): ViewerSheet {
  const lines = input.lines.map((l) => String(l ?? '').trim()).filter(Boolean)
  if (!lines.length) return { hook: 0, shape: 0, ladder: 0, trace: 0, overall: 1, raw: 1, ladder_parts: { rise: false, turn: false, payoff: false, close: false } }
  const hook = (scoreHook(lines[0]!).raw - 1) / 4
  const f = craftFeatures(lines)
  const shape = (f.proof + f.one_thread + f.cta) / 3
  const lp = ladderParts(lines)
  const ladder = [lp.rise, lp.turn, lp.payoff, lp.close].filter(Boolean).length / 4
  const sup = (input.support ?? []).filter((x): x is number => typeof x === 'number')
  const trace = sup.length ? sup.filter((x) => x >= TRACE_MIN).length / sup.length : 0.5
  const W = VIEWER_WEIGHTS
  const raw = 1 + 4 * (W.hook * hook + W.shape * shape + W.ladder * ladder + W.trace * trace)
  return { hook, shape, ladder, trace, raw, overall: Math.round(raw * 2) / 2, ladder_parts: lp }
}
