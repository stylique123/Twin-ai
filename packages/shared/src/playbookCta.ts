// The niche playbooks (worker deep read, 0315) record a video's CTA in their own
// words; the writer's CTA layer speaks CTA_MECHANISMS. This is the one map
// between them (clash map B4), so a playbook reader never guesses.
//
// ⚠️ THE PLAYBOOK LIST IS THE WORKER'S. It lives in
// worker/src/learning/deepReadParse.ts (CTA_TYPES); the parity test below this
// file's tests reads that file and fails if the two lists drift.
import type { CtaMechanism } from './cta.js'

export const PLAYBOOK_CTA_TYPES = ['follow', 'comment', 'link_or_dm', 'buy', 'save_or_share', 'watch_next', 'none'] as const
export type PlaybookCtaType = (typeof PLAYBOOK_CTA_TYPES)[number]

/** Each playbook CTA as the writer's mechanisms, most likely first. `[]` means
 *  the video asked for nothing the writer can ask for (watch_next, none). */
export const PLAYBOOK_CTA_TO_MECHANISMS: Readonly<Record<PlaybookCtaType, readonly CtaMechanism[]>> = {
  follow: ['follow'],
  comment: ['comment'],
  link_or_dm: ['link', 'book'],
  buy: ['buy'],
  save_or_share: ['save', 'share'],
  watch_next: [],
  none: [],
}

export function mechanismsForPlaybookCta(cta: unknown): readonly CtaMechanism[] {
  return typeof cta === 'string' && cta in PLAYBOOK_CTA_TO_MECHANISMS
    ? PLAYBOOK_CTA_TO_MECHANISMS[cta as PlaybookCtaType]
    : []
}
