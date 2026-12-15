// The "I posted it" link: one video with its id, so #1492's view checks can match it.
import { platformFromUrl } from '@twinai/shared'
import { checkPostLink } from './postLink'

const NAMED = new Set(['tiktok', 'instagram', 'youtube'])

/** One video on TikTok, Instagram or YouTube, with its id; else a plain reason. */
export function readPostedLink(raw: string): { ok: true; platform: string; url: string } | { ok: false; reason: string | null } {
  const t = raw.trim()
  if (!t) return { ok: false, reason: null }
  const platform = platformFromUrl(/^https?:\/\//i.test(t) ? t : `https://${t}`)
  if (!platform || !NAMED.has(platform)) return { ok: false, reason: 'Paste the link to the one video on TikTok, Instagram or YouTube.' }
  const c = checkPostLink(t, platform)
  if (!c.ok) return { ok: false, reason: c.reason }
  return c.url ? { ok: true, platform, url: c.url } : { ok: false, reason: null }
}
