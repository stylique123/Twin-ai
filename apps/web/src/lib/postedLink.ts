// The "I posted it" link: one video with its id, so #1492's view checks can match it.
import { platformFromUrl } from '@twinai/shared'
import { checkPostLink } from './postLink'

const NAMED = new Set(['tiktok', 'instagram', 'youtube'])
// Short share links name no video id, so the 1/3/7-day view check could never
// match them (#1492). The Post screen's checker allows them; this box does not.
const SHORT = /^(?:https?:\/\/)?(?:vm|vt)\.tiktok\.com\/|^(?:https?:\/\/)?(?:www\.)?tiktok\.com\/t\/|^(?:https?:\/\/)?instagr\.am\//i

/** One video on TikTok, Instagram or YouTube, with its id; else a plain reason. */
export function readPostedLink(raw: string): { ok: true; platform: string; url: string } | { ok: false; reason: string | null } {
  const t = raw.trim()
  if (!t) return { ok: false, reason: null }
  if (SHORT.test(t)) return { ok: false, reason: 'That is a share link, so Twin cannot find the video. Open the video and copy its full link (it has /video/ in it).' }
  const platform = platformFromUrl(/^https?:\/\//i.test(t) ? t : `https://${t}`)
  if (!platform || !NAMED.has(platform)) return { ok: false, reason: 'Paste the link to the one video on TikTok, Instagram or YouTube.' }
  const c = checkPostLink(t, platform)
  if (!c.ok) return { ok: false, reason: c.reason }
  return c.url ? { ok: true, platform, url: c.url } : { ok: false, reason: null }
}
