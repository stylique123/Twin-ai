// Pure parts of postViews.ts (no database), so they can be tested.
import type { ScrapedPost } from '../media.js'
import { videoIdOf } from '../creatorReadCache.js'

export interface DuePostView {
  post_id: string; owner_id: string; platform: string; external_url: string; day: number
  voice_id: string; handle: string
}

/** One read per voice: group the due posts by the voice that will be read. */
export function groupByVoice(due: readonly DuePostView[]): DuePostView[][] {
  const by = new Map<string, DuePostView[]>()
  for (const d of due) {
    const k = d.voice_id
    by.set(k, [...(by.get(k) ?? []), d])
  }
  return [...by.values()]
}

/** The post's numbers in what the read returned, matched by video id.
 *  null when the post was not among her latest posts. */
export function findPost(url: string, posts: readonly ScrapedPost[]): ScrapedPost | null {
  const id = videoIdOf(url)
  return posts.find((p) => p.url && videoIdOf(p.url) === id) ?? null
}

