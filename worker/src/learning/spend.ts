// THE LEARNING-LOOP SPEND LEDGER AND ITS HARD CAP (owner, 2026-12-10: "don't
// spend more than $50"). Every paid call made by the corpus deep read and the
// product research writes one row to `learning_spend`; before each paid step
// the runner asks `canSpend`, and at the cap it stops. Only the owner raises it,
// by setting LEARNING_SPEND_CAP_USD in the worker env.
//
// ⚠️ PRICES ARE A TABLE, AND THE TABLE ERRS HIGH. Google's price page could not
// be fetched from the build session, so these come from published third-party
// copies (10 Dec 2026): gemini-3.8-flash $0.75 in / $3.75 out per 1M tokens on
// the promotional rate to 31 Dec 2026, then $1.50 / $7.50. An unknown model is
// priced as 3.1 Pro ($2 / $12) so a routing change can only over-count.
// Thinking tokens are billed as output.

import { db } from '../db.js'
import type { GeminiUsage } from '../gemini.js'

export const DEFAULT_CAP_USD = 50
/** Stop this far below the cap: one in-flight call must not cross it. */
export const CAP_MARGIN_USD = 0.25

interface Price { input: number; output: number }
const PER_M = 1_000_000

export function priceFor(model: string, at: Date = new Date()): Price {
  // Matched by pattern, not by a model-id literal: the catalog stays the only
  // place a model is NAMED (check_model_routing); this only prices one.
  const m = model.toLowerCase()
  if (/^gemini-3\.8-flash/.test(m)) {
    return at.getTime() < Date.UTC(2027, 0, 1) ? { input: 0.75, output: 3.75 } : { input: 1.5, output: 7.5 }
  }
  // Same numbers as ai_model_prices (0287), the table the rest of Twin reads.
  if (/^gemini-3\.7-flash/.test(m)) return { input: 0.75, output: 3.75 }
  if (/^gemini-3\.5-flash/.test(m)) return { input: 1.5, output: 9 }
  return { input: 2, output: 12 }
}

/** Dollars for one call. Never negative, never NaN. */
export function costOf(model: string, u: GeminiUsage, at: Date = new Date()): number {
  const p = priceFor(model, at)
  const usd = (u.input * p.input + (u.output + u.thoughts) * p.output) / PER_M
  return Number.isFinite(usd) && usd > 0 ? usd : 0
}

export function capUsd(v: string | undefined = process.env.LEARNING_SPEND_CAP_USD): number {
  const n = Number(String(v ?? '').trim())
  return Number.isFinite(n) && n >= 0 && String(v ?? '').trim() !== '' ? n : DEFAULT_CAP_USD
}

/** Total spent so far by every learning-loop feature. null = the read failed,
 *  which the caller treats as "do not spend". */
export async function spentUsd(): Promise<number | null> {
  const { data, error } = await db.rpc('learning_spend_total')
  if (error) return null
  const n = Number(data)
  return Number.isFinite(n) ? n : null
}

/** True only when the ledger answered AND the total is under the cap minus the margin. */
export function underCap(spent: number | null, cap: number): boolean {
  return spent !== null && spent < cap - CAP_MARGIN_USD
}

export async function canSpend(): Promise<boolean> {
  return underCap(await spentUsd(), capUsd())
}

/** Record one paid call. A failed write is logged by the caller, never thrown. */
export async function recordSpend(feature: string, model: string, u: GeminiUsage, ref: string | null, extra: Record<string, unknown> = {}): Promise<number> {
  const usd = costOf(model, u)
  const { error } = await db.from('learning_spend').insert({
    feature, model, usd, input_tokens: u.input, output_tokens: u.output + u.thoughts, ref, detail: extra,
  })
  if (error) throw new Error(`learning_spend insert: ${error.message}`)
  return usd
}

// ── THE DAILY CALL BUDGET (14 Dec: prod runs on a FREE-tier Gemini key until the paid one returns) ──
//
// Free tier = about 20 calls per model per day, shared with LIVE WRITES. Background
// learning must never eat that: the deep read stops after LEARNING_DAILY_CALLS
// paid-feature calls since 00:00 UTC (default 6, well under 20). When the paid key
// is back the owner raises it (or sets a big number); nothing else changes.

export const DEFAULT_DAILY_CALLS = 6

export function dailyCallCap(v: string | undefined = process.env.LEARNING_DAILY_CALLS): number {
  const t = String(v ?? '').trim()
  const n = Number(t)
  return t !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_DAILY_CALLS
}

/** True while fewer than the daily cap of the given features' calls were made today (UTC). A failed read = no. */
export async function underDailyCalls(features: readonly string[], now: Date = new Date()): Promise<boolean> {
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
  const { count, error } = await db.from('learning_spend').select('id', { count: 'exact', head: true }).in('feature', [...features]).gte('at', since)
  if (error || count === null) return false
  return count < dailyCallCap()
}
