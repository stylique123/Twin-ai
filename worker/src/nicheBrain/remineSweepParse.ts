// Pure part of remineSweep.ts (no db import), so tests need no env.

/** On unless REMINE_SWEEP is exactly 'false' (any case, trimmed). */
export function remineSweepEnabled(v: string | undefined = process.env.REMINE_SWEEP): boolean {
  return String(v ?? '').trim().toLowerCase() !== 'false'
}
