// VIEWS 1, 3 AND 7 DAYS AFTER SHE POSTS (owner, 10 Dec 2026: "go home data").
//
// ⚠️ MEASURED IN PRODUCTION, 10 Dec: 0 posts ever had a view count. The post
// link is saved since #1459, and post_views_from_scrapes (0315) ties a scraped
// play count to the post by video id, but the only re-read of her account was
// monthly (0311). Home's "your last video: N views" needs a read on day 1, 3
// and 7. This is that read.
//
// ⚖️ HOW: post_views_due (0319) names each post due a check and the voice to
// read. One read of her LATEST posts (scrapeProfile: free first on TikTok, then
// Apify, creator tier, ~12 results) serves every due post of that voice. The
// rows go to scraped_posts with observed_at = now, then post_views_from_scrapes
// writes posts.views / likes and generation_outcomes.views_24h / views_7d, and
// this records one post_view_checks row and one post_stat_snapshots row per post.
//
// ⚖️ ONE TRY PER CHECK DAY. A failed read records the failure, so a dead
// account cannot spend again and again; the next check day tries afresh.
// NULL views means "not read", never 0.

import { db } from '../db.js'
import { scrapeProfile, type ScrapedPost } from '../media.js'
import { scrapedPostRows } from '../scrapedPostRows.js'
import { findPost, groupByVoice, type DuePostView } from './postViewsParse.js'
import { apifyOwnerScope } from '../apifyGuard.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void

export const POST_VIEWS_INTERVAL_MS = 30 * 60 * 1000
/** Her latest posts per read. A creator rarely posts more than this in 10 days. */
export const POST_VIEWS_READ_LIMIT = 12
let last = 0

async function record(d: DuePostView, hit: ScrapedPost | null, failure: string | null, log: Log): Promise<void> {
  const views = hit?.plays ?? null
  const likes = hit?.likes ?? null
  const { error } = await db.from('post_view_checks').upsert({
    post_id: d.post_id, owner_id: d.owner_id, day: d.day, checked_at: new Date().toISOString(),
    views, likes, failure: failure ?? (hit ? (views === null ? 'views_not_returned' : null) : 'not_in_latest_posts'),
  }, { onConflict: 'post_id,day' })
  if (error) log('error', 'post_view_check_save_failed', { post: d.post_id, error: error.message })
  if (views !== null) {
    const { error: sErr } = await db.from('post_stat_snapshots')
      .insert({ post_id: d.post_id, owner_id: d.owner_id, views, likes })
    if (sErr) log('error', 'post_view_snapshot_failed', { post: d.post_id, error: sErr.message })
  }
}

export async function runPostViewsCheck(log: Log): Promise<void> {
  if (Date.now() - last < POST_VIEWS_INTERVAL_MS) return
  last = Date.now()
  const { data, error } = await db.rpc('post_views_due', { p_limit: 10 })
  // Before 0319 is applied the function is missing: logged, nothing read.
  if (error) { log('error', 'post_views_due_failed', { error: error.message }); return }
  const due = (Array.isArray(data) ? data : []) as DuePostView[]
  if (due.length === 0) return
  let read = 0, found = 0, failed = 0
  for (const group of groupByVoice(due)) {
    const v = group[0]
    let posts: ScrapedPost[] = []
    let failure: string | null = null
    try {
      const out = await apifyOwnerScope.run({ ownerId: v.owner_id, testOwner: false },
        () => scrapeProfile(v.handle, v.platform, POST_VIEWS_READ_LIMIT))
      posts = out.posts
      read += 1
    } catch (err) {
      failure = (err instanceof Error ? err.message : String(err)).slice(0, 200)
    }
    if (!failure && posts.length) {
      const now = new Date().toISOString()
      // observed_at is set here on purpose: the upsert would otherwise keep the
      // first observation's time, and views_24h / views_7d are decided by it.
      const rows = scrapedPostRows({ ownerId: v.owner_id, voiceId: v.voice_id, platform: v.platform, handle: v.handle, posts })
        .map((r) => ({ ...r, observed_at: now }))
      if (rows.length) {
        const { error: upErr } = await db.from('scraped_posts').upsert(rows, { onConflict: 'owner_id,url' })
        if (upErr) failure = `scraped_posts: ${upErr.message}`.slice(0, 200)
      }
      if (!failure) {
        const { error: linkErr } = await db.rpc('post_views_from_scrapes')
        if (linkErr) log('error', 'post_views_link_failed', { error: linkErr.message })
      }
    }
    for (const d of group) {
      const hit = failure ? null : findPost(d.external_url, posts)
      if (hit?.plays != null) found += 1
      await record(d, hit, failure, log)
    }
    if (failure) { failed += 1; log('error', 'post_views_read_failed', { voice: v.voice_id, platform: v.platform, error: failure }) }
  }
  log('info', 'post_views', { event: 'post_views', due: due.length, voices_read: read, posts_with_views: found, failed })
}
