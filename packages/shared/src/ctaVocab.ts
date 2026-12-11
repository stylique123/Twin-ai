// One map between the three CTA word lists (clash map B4).
// Truth = CTA_MECHANISMS (cta.ts). The corpus deep read stores cta_type from
// worker/src/learning/deepReadParse.ts CTA_TYPES; the writer's allocation uses CtaJob.
// Readers of a niche playbook's CTA type go through ctaMechanismOf, never the raw string.
import type { CtaMechanism } from './cta.js'
import type { CtaJob } from './script/ctaAllocation.js'

/** Corpus cta_type → mechanism. 'watch_next' and 'none' have no mechanism. */
export const CTA_TYPE_MECHANISM: Readonly<Record<string, CtaMechanism | null>> = {
  follow: 'follow', comment: 'comment', link_or_dm: 'link', buy: 'buy', save_or_share: 'save', watch_next: null, none: null,
}

/** Mechanism → the writer's CTA job. */
export const MECHANISM_JOB: Readonly<Record<CtaMechanism, CtaJob>> = {
  follow: 'follow', comment: 'comment', share: 'save', save: 'save', link: 'lead', book: 'lead', buy: 'shop',
}

export function ctaMechanismOf(ctaType: string | null | undefined): CtaMechanism | null {
  return CTA_TYPE_MECHANISM[String(ctaType ?? '').toLowerCase()] ?? null
}

export function ctaJobOf(ctaType: string | null | undefined): CtaJob | null {
  const m = ctaMechanismOf(ctaType)
  return m ? MECHANISM_JOB[m] : null
}
