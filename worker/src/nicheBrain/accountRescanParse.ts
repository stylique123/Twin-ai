// Pure parts of accountRescan.ts (no db import), so tests need no env.

/** On unless ACCOUNT_RESCAN is exactly 'false' (any case, trimmed). */
export function accountRescanEnabled(v: string | undefined = process.env.ACCOUNT_RESCAN): boolean {
  return String(v ?? '').trim().toLowerCase() !== 'false'
}

export interface RescanDue { brand_voice_id: string; owner_id: string; handle: string; platform: string; reason: string }

/** The job row a due voice becomes. Pure, so the payload shape is pinned by a test. */
export function rescanJob(d: RescanDue): Record<string, unknown> {
  return {
    owner_id: d.owner_id,
    type: 'scrape_dna',
    status: 'queued',
    // Background re-read: never ahead of a creator (0254 keeps an explicit priority).
    priority: -10,
    max_attempts: 3,
    payload: {
      brand_voice_id: d.brand_voice_id, handle: d.handle, platform: d.platform, owner_id: d.owner_id,
      keep_profile: true, reason: d.reason,
    },
  }
}
