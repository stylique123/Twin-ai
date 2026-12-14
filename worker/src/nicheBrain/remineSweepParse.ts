// Pure part of remineSweep.ts (no db import), so tests need no env.

/** On unless REMINE_SWEEP is exactly 'false' (any case, trimmed). */
export function remineSweepEnabled(v: string | undefined = process.env.REMINE_SWEEP): boolean {
  return String(v ?? '').trim().toLowerCase() !== 'false'
}

export interface RemineCandidate { id: string; owner_id: string; handle: string | null; platform: string | null }

/** Voices to re-read this round.
 *
 *  ⚠️ WHY NOT `enqueue_stale_knowledge_remine` ALONE (12 Dec, prod): it picks the
 *  OLDEST stale voices every time. A voice whose re-read finds nothing new (no
 *  own transcripts for this voice, or 400 characters of them) stays "stale"
 *  forever, so the same voices were re-queued every 30 minutes (104 jobs in a
 *  day, four voices) and the rest never came up. A voice that already had a
 *  re-read at this version in the last `days` days is skipped. */
export function pickRemineVoices(
  voices: readonly RemineCandidate[],
  opts: { fresh: ReadonlySet<string>; ownersWithTranscripts: ReadonlySet<string>; recentlyTried: ReadonlySet<string>; limit: number },
): RemineCandidate[] {
  return voices
    .filter((v) => !opts.fresh.has(v.id) && opts.ownersWithTranscripts.has(v.owner_id) && !opts.recentlyTried.has(v.id))
    .slice(0, Math.max(0, opts.limit))
}

export function remineJob(v: RemineCandidate, belowVersion: number): Record<string, unknown> {
  return {
    owner_id: v.owner_id,
    type: 'remine_knowledge',
    payload: { brand_voice_id: v.id, handle: v.handle, platform: v.platform, below_version: belowVersion },
  }
}
