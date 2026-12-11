// GENERATED FROM packages/shared/src/script/scanQuestions.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// QUESTIONS AFTER THE SCAN, FROM HER OWN POSTS (owner, 10 Dec night): "the first generic questions should be before
// the scan; after that should be the realistic questions."
//
// Before this, the step after the scan asked three fixed bank questions with her niche word swapped in ("What is
// something you learned the expensive way?"). Nothing came from what the scan had just read. Now each question
// starts from one thing she actually posted (a story, a result, a view) and asks for the part a post can't hold:
// what happened, the number, what made her think it. The wording goes through the same no-invented-facts check as
// the Create questions (questionSharpen). With fewer than 2 safe questions the caller keeps the bank three.

import { sharpenQuestions, type SharpenCtx, type SharpenQuestion } from './questionSharpen.ts'

export interface ScanRow { id: string; kind: string; text: string; source?: string | null; times_seen?: number | null }

/** One question the onboarding step can render and save like a bank question (id = what "already asked" keys on). */
export interface ScanQuestion { id: string; ask: string; kind: 'experience' | 'claim' | 'opinion' | 'framework'; hint: string; from: string }

const HAS_NUMBER = /\d/
const SLOTS: Array<{ want: (r: ScanRow) => boolean; piece: string; kind: ScanQuestion['kind']; hint: string }> = [
  // A story she posted: the rest of it (the problem, the moment).
  { want: (r) => r.kind === 'experience' || r.kind === 'example', piece: 'more', kind: 'experience', hint: 'What happened, in the order it happened. A sentence or two is plenty.' },
  // A result or number she posted: the proof behind it.
  { want: (r) => (r.kind === 'claim' || r.kind === 'fact' || r.kind === 'experience' || r.kind === 'example') && HAS_NUMBER.test(r.text), piece: 'result', kind: 'claim', hint: 'The real figure and what it changed for you or a client.' },
  // A view she posted: the moment that made her believe it (the payoff).
  { want: (r) => r.kind === 'opinion' || r.kind === 'framework', piece: 'why', kind: 'experience', hint: 'The moment or person that made you think this.' },
]

/** Up to 3 of her scanned lines, one per slot, best first (said most often, spoken before written, longest). */
export function pickScanAnchors(rows: readonly ScanRow[]): Array<{ row: ScanRow; slot: (typeof SLOTS)[number] }> {
  const usable = rows.filter((r) => r.id && typeof r.text === 'string' && r.text.trim().length >= 40)
  const rank = (r: ScanRow) => (r.times_seen ?? 1) * 10 + (/transcript|speech|video/.test(String(r.source ?? '')) ? 5 : 0) + Math.min(r.text.length, 240) / 60
  const sorted = [...usable].sort((a, b) => rank(b) - rank(a))
  const used = new Set<string>()
  const out: Array<{ row: ScanRow; slot: (typeof SLOTS)[number] }> = []
  for (const slot of SLOTS) {
    const row = sorted.find((r) => !used.has(r.id) && slot.want(r))
    if (row) { used.add(row.id); out.push({ row, slot }) }
  }
  return out
}

/** Stable id for a scan question: same post + same slot = same id, so it is never asked twice. */
export const scanQuestionId = (rowId: string, piece: string) => `scan_${rowId.replace(/[^a-f0-9]/gi, '').slice(0, 12).toLowerCase()}_${piece}`

/** Build the post-scan questions. Returns [] when fewer than 2 pass the check (the caller keeps the bank three). */
export async function scanQuestions(
  rows: readonly ScanRow[],
  ctx: { niche?: string | null },
  call: (system: string, prompt: string, schema: unknown) => Promise<string>,
  opts: { timeoutMs?: number; alreadyAsked?: readonly string[] } = {},
): Promise<{ questions: ScanQuestion[]; log: { anchors: number; sharpened: number; reasons: Record<string, number>; failed: boolean } }> {
  const asked = new Set(opts.alreadyAsked ?? [])
  const anchors = pickScanAnchors(rows).filter((a) => !asked.has(scanQuestionId(a.row.id, a.slot.piece)))
  const qs: SharpenQuestion[] = anchors.map((a) => ({ key: `mn:fo:piece:${a.row.id}:${a.slot.piece}`, kind: a.slot.kind, question: `In your post "${a.row.text.slice(0, 60)}…", what happened?` }))
  const sctx: SharpenCtx = { note: '', stories: anchors.map((a) => ({ id: a.row.id, text: a.row.text })), niche: ctx.niche ?? null }
  const ingredient = (q: SharpenQuestion) => (q.key.endsWith(':result') ? 'proof' : q.key.endsWith(':why') ? 'payoff' : 'problem')
  const r = await sharpenQuestions(qs, sctx, ingredient, call, { timeoutMs: opts.timeoutMs ?? 12000 })
  const out: ScanQuestion[] = []
  r.questions.forEach((q, i) => {
    if (q.question === qs[i]!.question) return // not rewritten safely: dropped, never the template
    const a = anchors[i]!
    out.push({ id: scanQuestionId(a.row.id, a.slot.piece), ask: q.question, kind: a.slot.kind, hint: a.slot.hint, from: a.row.text.slice(0, 160) })
  })
  const log = { anchors: anchors.length, sharpened: out.length, reasons: r.log.reasons, failed: r.log.failed }
  return { questions: out.length >= 2 ? out : [], log }
}
