// Which jobs are BACKGROUND work (nobody is waiting on them), so their Apify
// reads go through the batch caps instead of the never-refused creator tier.
//
// ⚠️ WHY (12 Dec, prod): $61.75 of Apify reservations in one day against an
// ~$11 average. 217 paid transcript reads ran on the CREATOR tier, which has no
// cap by design (a creator's own onboarding must never be refused), but none
// of them had a creator waiting:
//   - assess_reference with no owner (gallery / corpus deep looks, the 0176
//     trigger): 107 reads, $26.75
//   - the monthly account re-scan (scrape_dna with a `reason`, priority -10)
//     and the build_voice it queues: 10 paid transcripts per re-scanned voice
// So: background jobs keep running, but under APIFY_BATCH_DAILY_USD /
// APIFY_BATCH_CYCLE_USD, and a refusal is a normal logged stop.
//
// Pure (no db import) so tests need no env.

export interface JobLike { type: string; owner_id?: string | null; priority?: number | null; payload?: unknown }

export function isBackgroundJob(job: JobLike): boolean {
  const p = (job.payload && typeof job.payload === 'object' ? job.payload : {}) as Record<string, unknown>
  if (p.background === true) return true
  switch (job.type) {
    // A reference with no owner was queued by the gallery / corpus, not by a creator.
    case 'assess_reference': return !job.owner_id
    // The account re-scan (accountRescanParse.rescanJob) sets a reason and priority -10.
    case 'scrape_dna': return typeof p.reason === 'string' && p.reason.length > 0
    case 'remine_knowledge': return true
    default: return false
  }
}
