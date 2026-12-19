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

