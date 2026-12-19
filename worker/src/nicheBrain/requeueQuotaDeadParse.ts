// Pure parts of the quota requeue sweep (no db import, so tests run without env).
export const MAX_QUOTA_REQUEUES = 2
/** True when a stored job error reads as a quota/spending refusal. */
export function isQuotaError(err: unknown): boolean {
  const s = String(err ?? '')
  return /429|RESOURCE_EXHAUSTED|spending cap|exceeded its monthly|quota/i.test(s)
}

/** The payload for the next try, or null when the job has used its goes. */
export function nextQuotaPayload(payload: unknown, nowIso: string): Record<string, unknown> | null {
  const p = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
  const n = Number(p.quota_requeues ?? 0)
  if (!Number.isFinite(n) || n >= MAX_QUOTA_REQUEUES) return null
  return { ...p, quota_requeues: n + 1, quota_requeued_at: nowIso }
}


/** Gemini's daily quota resets at midnight Pacific = 08:00 UTC in winter (07:00 in summer; 08:00 is the later, safe one). */
export const QUOTA_RESET_UTC_HOUR = 8

/** True once the first reset after `failedAtIso` has passed, so a retry cannot hit the same day's wall. */
export function quotaResetPassed(failedAtIso: string, now: Date): boolean {
  const t = new Date(failedAtIso)
  if (Number.isNaN(t.getTime())) return false
  const next = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), QUOTA_RESET_UTC_HOUR))
  if (next.getTime() <= t.getTime()) next.setUTCDate(next.getUTCDate() + 1)
  return now.getTime() >= next.getTime()
}
