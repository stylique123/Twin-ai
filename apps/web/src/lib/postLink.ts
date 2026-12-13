// THE POST LINK IS WHAT LETS VIEWS FIND THEIR SCRIPT.
//
// ⚠️ 0 posts have ever had `posts.external_url` saved, so no view count could be
// tied back to the script that made it. The worker matches a post by the
// platform's video id on its next re-scan, so the link must point at ONE
// video, not a profile or the app's home page.
//
// ⚖️ OPTIONAL, AND NEVER GUESSED. An empty box saves no link (null), exactly as
// before. A link we cannot read as a single post on the platform she marked is
// refused with a plain reason rather than stored, because a wrong link would
// attach someone else's views to her script.
import { platformFromUrl } from '@twinai/shared'

/** Patterns that name a single post. Kept in step with the worker's `videoIdOf`. */
const SINGLE_POST: Record<string, RegExp[]> = {
  tiktok: [/tiktok\.com\/@[\w.-]+\/video\/\d+/i, /^https?:\/\/(vm|vt)\.tiktok\.com\/[\w-]+/i],
  instagram: [/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/[\w-]+/i],
  youtube: [/youtube\.com\/shorts\/[\w-]{6,}/i, /youtube\.com\/watch\?(?:.*&)?v=[\w-]{6,}/i, /youtu\.be\/[\w-]{6,}/i],
  linkedin: [/linkedin\.com\/(?:feed\/update|posts)\/[\w:%.-]+/i],
}

const NAME: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn' }

function platformOf(url: URL): string | null {
  const host = url.hostname.toLowerCase()
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return 'linkedin'
  return platformFromUrl(url.href)
}

// Short share links name no video id, so the 1/3/7-day view check could never
// match them (#1492). One rule for the Post screen and the "I posted it" box
// (12 Dec: the two used to disagree).
const SHORT = /^(?:https?:\/\/)?(?:vm|vt)\.tiktok\.com\/|^(?:https?:\/\/)?(?:www\.)?tiktok\.com\/t\/|^(?:https?:\/\/)?instagr\.am\//i
export const SHORT_LINK_REASON = 'That is a share link, so Twin cannot find the video. Open the video and copy its full link (it has /video/ in it).'

export type PostLinkCheck = { ok: true; url: string | null } | { ok: false; reason: string }

/** Check a pasted post link for the platform she is marking as posted. */
export function checkPostLink(raw: string, platform: string): PostLinkCheck {
  let text = raw.trim()
  if (!text) return { ok: true, url: null }
  if (SHORT.test(text)) return { ok: false, reason: SHORT_LINK_REASON }
  if (!/^https?:\/\//i.test(text)) text = 'https://' + text
  let url: URL
  try { url = new URL(text) } catch { return { ok: false, reason: 'That doesn’t look like a link. Paste the link to your post.' } }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, reason: 'Paste the link to your post.' }
  const linkPlatform = platformOf(url)
  const name = NAME[platform] ?? platform
  if (!linkPlatform) return { ok: false, reason: `Paste a ${name} link to your post.` }
  if (linkPlatform !== platform) return { ok: false, reason: `That’s a ${NAME[linkPlatform] ?? linkPlatform} link. Paste the ${name} link to this post.` }
  if (!(SINGLE_POST[platform] ?? []).some((re) => re.test(url.href))) {
    return { ok: false, reason: `That link isn’t one post. Open the post on ${name}, tap Share, and copy its link.` }
  }
  url.protocol = 'https:'
  url.hash = ''
  return { ok: true, url: url.href }
}
