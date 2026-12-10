// TWO DRAFTS, KEEP THE BETTER ONE (owner, 11 Dec, idea 7). The writer is called twice on the same brief; each draft goes
// through the SAME check and finish as a single draft would (lesson P2: judge what is delivered, never the raw draft), and one
// blind read picks the one a viewer would watch to the end. The judge never sees which draft is which: the order is shuffled
// by a seed and the drafts are labelled A and B. Any failure keeps draft one, so this can only ever add a choice.

export interface DraftForPick { lines: readonly string[]; /** False when the draft ended thin, stopped or failed its checks. */ ok?: boolean }

export const DRAFT_TWO_SUFFIX = 'SECOND DRAFT: write a genuinely different version of the same script: a different opening line (another concrete moment, number or reaction from the same material) and a different way into the same story. Same plan, same facts, same rules.'

const words = (ls: readonly string[]) => ls.join(' ').split(/\s+/).filter(Boolean).length

/** Shown order for the judge: a stable shuffle from a seed (the run id), so the judge can't learn "A is the first draft". */
export function blindOrder(n: number, seed: string): number[] {
  let h = 2166136261
  for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 }
  const idx = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0; const j = h % (i + 1); [idx[i], idx[j]] = [idx[j]!, idx[i]!] }
  return idx
}

export const PICK_SYSTEM = 'You are a short-form video editor choosing which of two talking-head scripts a creator should film. You do not know who wrote either. You return JSON only.'

/** The judge's brief. Only the delivered lines are shown, numbered as spoken, never the plan or the sources. */
export function pickPrompt(drafts: readonly DraftForPick[], order: readonly number[], ctx: { goal?: string | null; request?: string | null; seconds?: number | null }): string {
  const L = 'ABCDEFGH'
  const shown = order.map((k, i) => `SCRIPT ${L[i]}:\n${drafts[k]!.lines.map((l, j) => `${j + 1}. ${l}`).join('\n')}`).join('\n\n')
  return `GOAL: ${ctx.goal ?? '?'}\nREQUEST: ${ctx.request ?? '?'}\nTARGET: ${ctx.seconds ?? '?'} seconds\n\n${shown}\n\nPick the ONE script a real viewer would stop for, watch to the end and act on. Judge: the first line stops the scroll with something specific; one thread, nothing unrelated; a real moment told in order; the middle pays off the first line and the ending fits the goal; it sounds like one person talking, nothing said twice, long enough to carry the idea. Return {"best":"A or B","why":"one short sentence"}.`
}

/** Reads the judge's answer back to a draft index; anything unreadable is null (the caller keeps draft one). */
export function readPick(answer: unknown, order: readonly number[]): number | null {
  let said = ''
  try { said = String((typeof answer === 'string' ? JSON.parse(answer) : answer as { best?: unknown })?.best ?? '') } catch { said = String(answer ?? '') }
  const m = said.trim().toUpperCase().match(/^(?:SCRIPT\s+)?([A-H])\b/)
  if (!m) return null
  const pos = 'ABCDEFGH'.indexOf(m[1]!)
  return pos >= 0 && pos < order.length ? order[pos]! : null
}

export interface PickResult { picked: number; judged: boolean; reason: 'only_one_ok' | 'judge' | 'judge_failed' | 'none_ok' }

/** Which drafts may be judged at all: a draft that failed its checks never wins over one that passed. */
export function eligibleDrafts(drafts: readonly DraftForPick[], minWords = 1): number[] {
  return drafts.map((d, i) => ({ d, i })).filter(({ d }) => d.ok !== false && words(d.lines) >= minWords).map(({ i }) => i)
}

/** The whole pick: eligibility first, the blind judge only when two drafts are eligible, draft one on any doubt. */
export async function pickDraft(drafts: readonly DraftForPick[], judge: (system: string, user: string) => Promise<unknown>, ctx: { goal?: string | null; request?: string | null; seconds?: number | null; seed: string; minWords?: number }): Promise<PickResult> {
  const ok = eligibleDrafts(drafts, ctx.minWords ?? 1)
  if (!ok.length) return { picked: 0, judged: false, reason: 'none_ok' }
  if (ok.length === 1) return { picked: ok[0]!, judged: false, reason: 'only_one_ok' }
  const order = blindOrder(ok.length, ctx.seed).map((i) => ok[i]!)
  try {
    const ans = await judge(PICK_SYSTEM, pickPrompt(drafts, order, ctx))
    const k = readPick(ans, order)
    return k == null ? { picked: ok[0]!, judged: false, reason: 'judge_failed' } : { picked: k, judged: true, reason: 'judge' }
  } catch { return { picked: ok[0]!, judged: false, reason: 'judge_failed' } }
}
