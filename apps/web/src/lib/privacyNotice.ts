/**
 * PRIVACY NOTICE, CONSENT RECORD AND DATA DELETION (Task D item 8).
 *
 * ⚖️ BEHIND A FLAG THAT DEFAULTS OFF: only `VITE_PRIVACY_NOTICE=1` shows it.
 * The tables and the RPC it calls are in migration 0296, which is a FILE ONLY
 * (not applied) until counsel signs off on the wording below. With the flag
 * off nothing renders and nothing is called.
 *
 * The notice text is a draft for counsel (docs/legal/consent-and-deletion.md).
 */
import { supabase } from './supabase'

/** Bump on any change to NOTICE_SECTIONS; a new version asks again. */
export const PRIVACY_NOTICE_VERSION = '2026-12-10'

export function privacyNoticeOn(flag: unknown = import.meta.env.VITE_PRIVACY_NOTICE): boolean {
  return String(flag ?? '').trim() === '1'
}

export const NOTICE_SECTIONS: ReadonlyArray<{ title: string; body: string }> = [
  { title: 'What Twin keeps about you', body: 'Your account, the answers you give, your products and brands, the scripts Twin writes for you, the videos you upload, and the posts on accounts you connect. Twin also reads your own public videos, captions and comments from the handles you give it, even if you don’t connect the account. It keeps records of how you use the app and what each AI step cost.' },
  { title: 'Public sources Twin reads', body: 'To learn what works in your niche, Twin reads public posts and their captions or transcripts from YouTube, TikTok and Instagram, public web pages you or Twin look up, and public Reddit threads. These shape your scripts and are not shown to other users.' },
  { title: 'Who processes it', body: 'Your data is stored with Supabase (database and files), and the app runs on Vercel and our own server. Google Gemini reads your material to write scripts. Apify and the YouTube Data API fetch public posts. Reddit provides public threads. Outstand publishes to accounts you connect. Lemon Squeezy handles payments. Your data is not sold and is not used to train these providers’ models.' },
  { title: 'Your choices', body: 'You can switch off any fact Twin holds about you. You can ask for your data to be deleted, and it is deleted within 30 days, including your uploaded files. We keep billing, tax and spending records (amounts, not your content), your consent record and the deletion request itself, as the law requires.' },
]

export type ConsentResult = { ok: true } | { ok: false; reason: 'not_signed_in' | 'unavailable' }

export async function recordConsent(ownerId: string | null | undefined): Promise<ConsentResult> {
  if (!ownerId) return { ok: false, reason: 'not_signed_in' }
  const { error } = await supabase.from('consent_records')
    .insert({ owner_id: ownerId, kind: 'privacy_notice', notice_version: PRIVACY_NOTICE_VERSION })
  return error ? { ok: false, reason: 'unavailable' } : { ok: true }
}

export type DeletionResult = { ok: true; requestId: string } | { ok: false; reason: 'unavailable' }

export async function requestDataDeletion(): Promise<DeletionResult> {
  const { data, error } = await supabase.rpc('request_data_deletion')
  if (error || typeof data !== 'string') return { ok: false, reason: 'unavailable' }
  return { ok: true, requestId: data }
}
