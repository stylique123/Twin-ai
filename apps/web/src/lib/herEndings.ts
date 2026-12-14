// HOW SHE ENDS HER VIDEOS (owner, 12-13 Dec): her own 2-3 endings, read from her
// videos by the scan (`profile.recurring_ctas`), confirmed by her, and picked per
// video in Create. This is the ONE client home for that list. The old typed
// "usual ending" (`pre_script_brief.defaultCta`) is gone: nothing writes or reads it.
import { pickHerCta, isHerAsk } from '@twinai/shared'
import type { FlowGoal } from './createFlowV1'

/** At most three endings, as the server stores and reads them. */
export const MAX_ENDINGS = 3

/** Her list, trimmed, without blanks or repeats (case-insensitive), at most three. */
export function cleanEndings(list: unknown): string[] {
  if (!Array.isArray(list)) return []
  const out: string[] = []
  for (const raw of list) {
    const t = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t)
    if (out.length === MAX_ENDINGS) break
  }
  return out
}

/**
 * The endings Create offers: only real asks. The scan filed advice lines and
 * "[KEYWORD]" templates as CTAs for real creators; `isHerAsk` (the server's own
 * test) keeps those out of the picker.
 */
export function pickableEndings(list: unknown): string[] {
  return cleanEndings(list).filter((e) => isHerAsk(e))
}

/**
 * The writer goal the server uses for a Create goal.
 * ⚠️ MIRRORS `MAP` in supabase/functions/_shared/createFlowV1.ts; a test reads that
 * file and fails if the two drift. "Let Twin decide" has none: the server picks
 * the goal, so it also picks the ending.
 */
export const WRITER_GOAL: Readonly<Record<Exclude<FlowGoal, 'decide'>, string>> = {
  sell: 'sell',
  leads: 'leads',
  teach: 'educate',
  story: 'personal_brand',
  conversation: 'conversations',
}

/**
 * The ending Create preselects: the same `pickHerCta` the server runs, so the
 * "Best fit" she sees is the one it would have used. Null when none of hers fits
 * this goal, or the goal is "Let Twin decide" / not chosen yet.
 */
export function bestEnding(goal: FlowGoal | null, endings: readonly string[], topic: string): string | null {
  if (!goal || goal === 'decide' || endings.length === 0) return null
  return pickHerCta(WRITER_GOAL[goal], { recurring: endings, topic })?.text ?? null
}

/**
 * What Create sends as `cta`: her pick (a string), `null` for "No ask", or
 * `undefined` (left out) so the server picks. She has not touched the row ⇒ the
 * preselect stands: the best fit, or "No ask" when none fits; "Let Twin decide"
 * leaves it to the server.
 */
export function chosenEnding(o: {
  goal: FlowGoal | null
  endings: readonly string[]
  topic: string
  picked: string | null | undefined
}): string | null | undefined {
  if (o.endings.length === 0) return undefined
  if (o.picked !== undefined) return o.picked
  if (!o.goal || o.goal === 'decide') return undefined
  return bestEnding(o.goal, o.endings, o.topic)
}
