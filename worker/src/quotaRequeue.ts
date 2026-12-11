// A creator's scan step that dies on Google's DAILY Gemini quota is put back in
// the queue for after the quota resets, instead of failing for good.
//
// ⚠️ WHY (11 Dec, prod): the new Apify key made scans work again, and 2 of the
// first 3 build_voice jobs then failed on "Gemini 429 class=daily" with
// max_attempts 1. Nothing retried them, so those creators kept only caption
// items: the same silent thin-data hole as the 26 Oct scans.
//
// ⚖️ ONE requeue per job chain (payload.quota_requeues < MAX), at the time
// Google names (retryAfterMs) plus a margin. The current job still fails and
// is logged, so the record stays honest. Short-window 429s are handled inline
// by gemini.ts; this is only for the daily class.

export const MAX_QUOTA_REQUEUES = 2
const MARGIN_MS = 10 * 60_000
const MAX_DELAY_MS = 26 * 3600_000

/** The delay before a requeue, or null when the error is not a daily quota refusal. */
export function dailyQuotaDelayMs(err: unknown): number | null {
  const m = err instanceof Error ? err.message : String(err ?? '')
  if (!/Gemini 429 class=daily/.test(m)) return null
  const after = Number(m.match(/retryAfterMs=(\d+)/)?.[1] ?? NaN)
  const base = Number.isFinite(after) && after > 0 ? after : 6 * 3600_000
  return Math.min(base + MARGIN_MS, MAX_DELAY_MS)
}

/** The job row to insert for the requeue, or null when it must not be requeued. */
export function quotaRequeueRow(
  job: { owner_id?: string | null; type: string; payload?: unknown; max_attempts?: number },
  err: unknown, now = Date.now(),
): Record<string, unknown> | null {
  const delay = dailyQuotaDelayMs(err)
  if (delay === null) return null
  const payload = (job.payload && typeof job.payload === 'object' ? job.payload : {}) as Record<string, unknown>
  const done = Number(payload.quota_requeues ?? 0)
  if (!Number.isFinite(done) || done >= MAX_QUOTA_REQUEUES) return null
  return {
    owner_id: job.owner_id ?? null,
    type: job.type,
    status: 'queued',
    max_attempts: job.max_attempts ?? 1,
    run_after: new Date(now + delay).toISOString(),
    payload: { ...payload, quota_requeues: done + 1 },
  }
}
