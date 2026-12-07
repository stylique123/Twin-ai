// GENERATED FROM packages/shared/src/script/blueprintCharge.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// BLUEPRINT CHARGE RULE (owner, billing trace, 2026-12-06). Final-writer path only.
//
// 1. Asking is free: a 409 question or stop never reaches the spend.
// 2. Ten credits are reserved before the writer runs and KEPT only when a script
//    is delivered; every other ending returns them. So the net charge happens
//    once, at delivery.
// 3. A delivered script below the thin bar (40 spoken words and 3 sentences) is
//    not charged: it is refunded through the existing quality reason. Above the
//    bar, a short script with a note is charged.
// 4. A thin stop after the check (no usable words) is refunded through the
//    existing `facts_only_thin` reason, as before.
// 5. One request is charged at most once. The server decides what "the same
//    request" is: same creator, same request text, mode, angle and answers,
//    within a short window, with a CHARGED script already delivered. That
//    request gets the delivered script back and is not charged. A failed or
//    refunded request leaves no charged row, so a retry is a fresh request.
//    "Make a new version" (regenerate) is never replayed: new script, new charge.
//
// The edge mirror is generated: edit this file, then run
// `node scripts/ci/generate_shared_pilot_core.mjs`.

/** How long a delivered, charged script answers a repeat of the same request. */
export const SAME_REQUEST_WINDOW_MS = 10 * 60_000

/** The existing refund reasons this rule uses. No new reason is added. */
export const REFUND_UNDER_BAR = 'blueprint_refund_quality'
export const REFUND_THIN_STOP = 'facts_only_thin'

/** Body fields that never make two requests different: the per-click key and the regenerate flag. */
// `transcript_id`: the ingest clones the cached transcript for every build, so
// the same link gets a NEW id on every click (`reference_url` names the link).
export const NOT_PART_OF_REQUEST: ReadonlySet<string> = new Set(['idempotency_key', 'regenerate', 'transcript_id'])
// `angle.offered` is the list the page was shown, rebuilt on each visit; the
// pick (kind, gist) is the request.
const NOT_PART_OF_ANGLE: ReadonlySet<string> = new Set(['offered'])

const canon = (v: unknown): unknown => {
  if (v === null || v === undefined) return null
  if (typeof v === 'string') { const t = v.replace(/\s+/g, ' ').trim().toLowerCase(); return t === '' ? null : t }
  if (Array.isArray(v)) return v.map(canon)
  if (typeof v === 'object') {
    const out: Array<[string, unknown]> = []
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      const c = canon((v as Record<string, unknown>)[k])
      if (c !== null) out.push([k, c])
    }
    return out
  }
  return v
}

// FNV-1a, twice with different seeds: deterministic and synchronous, so the
// edge and the tests compute the same key without crypto.subtle.
const fnv = (s: string, seed: number): string => {
  let h = seed >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/**
 * The server's key for "the same request": EVERY field of the request body
 * (text, link, goal, mode, angle, answers, length, knowledge picks, door, …)
 * except the per-click key and the regenerate flag. Case, spacing, key order
 * and empty fields do not matter. Any other difference is a different request.
 * The creator is not in the key: the lookup is always scoped to her own rows.
 */
export function requestFingerprint(body: Record<string, unknown>): string {
  const kept: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(body ?? {})) {
    if (NOT_PART_OF_REQUEST.has(k)) continue
    if (k === 'angle' && v && typeof v === 'object' && !Array.isArray(v)) {
      kept[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([ak]) => !NOT_PART_OF_ANGLE.has(ak)))
    } else if (/_ids$/.test(k) && Array.isArray(v)) {
      // A set of ids: the order it was gathered in is not part of the request.
      kept[k] = [...new Set(v.map((x) => String(x)))].sort()
    } else kept[k] = v
  }
  const c = JSON.stringify(canon(kept))
  return `rq3:${fnv(c, 0x811c9dc5)}${fnv(c, 0x01000193 ^ 0x5bd1e995)}`
}

/** "Make a new version" asks for a new script on purpose: never replayed. */
export const isRegenerate = (body: Record<string, unknown> | null | undefined): boolean => body?.regenerate === true

export interface PriorRow {
  created_at?: unknown
  credits_spent?: unknown
  request_fp?: unknown
}

/** The delivered, charged script that answers this request again, if any. */
export function sameRequestPrior<T extends PriorRow>(rows: ReadonlyArray<T>, fp: string, nowMs: number, windowMs = SAME_REQUEST_WINDOW_MS): T | null {
  for (const r of rows) {
    if (r.request_fp !== fp) continue
    if (!(Number(r.credits_spent) > 0)) continue
    const at = Date.parse(String(r.created_at ?? ''))
    if (!Number.isFinite(at) || nowMs - at > windowMs || at - nowMs > 60_000) continue
    return r
  }
  return null
}

/**
 * The overlap check, just before this request saves its script: a CHARGED row
 * for the same request, by the same creator, saved after this request STARTED,
 * means another submit (with another key) finished first. The earliest one
 * wins; this request is refunded as the duplicate and returns it. A request
 * that saved first never sees a later one here, so it is never the one refunded.
 */
export function overlapWinner<T extends PriorRow>(rows: ReadonlyArray<T>, fp: string, startedAtMs: number): T | null {
  let best: T | null = null
  let bestAt = Infinity
  for (const r of rows) {
    if (r.request_fp !== fp || !(Number(r.credits_spent) > 0)) continue
    const at = Date.parse(String(r.created_at ?? ''))
    if (!Number.isFinite(at) || at < startedAtMs) continue
    if (at < bestAt) { best = r; bestAt = at }
  }
  return best
}

export type DeliveryCharge =
  | { keep: true; refund: null; why: 'delivered' }
  | { keep: false; refund: typeof REFUND_UNDER_BAR; why: 'under_thin_bar' }
  | { keep: false; refund: null; why: 'not_billed' }

/**
 * What happens to the reserved credits when a final-path script is delivered.
 * `thin` is `finalScriptThin(script)`: under 40 spoken words or 3 sentences.
 * A script with no spoken word is never delivered (it is a thin stop).
 */
export function deliveryCharge(i: { thin: { thin: boolean; words: number }; notBilled?: boolean }): DeliveryCharge {
  if (i.notBilled) return { keep: false, refund: null, why: 'not_billed' }
  if (i.thin.thin) return { keep: false, refund: REFUND_UNDER_BAR, why: 'under_thin_bar' }
  return { keep: true, refund: null, why: 'delivered' }
}

export type SameRequestLookup = 'replay' | 'overlap'

/**
 * A same-request lookup that errors (a returned error or a throw) changes
 * nothing: the build goes on and charges as before. It must not be silent:
 * this is the log line and the ops_events warning row the edge writes.
 * The error message only; never the request body or the script.
 */
export function lookupFailure(which: SameRequestLookup, err: unknown, userId: string) {
  const message = String((err as { message?: unknown } | null)?.message ?? err ?? 'unknown').slice(0, 300)
  return {
    log: { event: 'same_request_lookup_failed', lookup: which, error: message },
    ops: { kind: 'same_request_lookup_failed', severity: 'warn', user_id: userId,
      detail: { fn: 'generate-blueprint', lookup: which, error: message } },
  }
}
