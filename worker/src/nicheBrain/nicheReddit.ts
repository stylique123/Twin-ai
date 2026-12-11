// THE REDDIT RESEARCHER — what real people in each sub-niche ask, complain
// about, argue over and want to buy (owner, 2026-10-04). See nicheRedditParse.ts.
//
// ⚖️ ONE NICHE AT A TIME, WEEKLY, AND PAID ONLY THROUGH THE VENDOR WE HAVE.
// Apify (already the scan's vendor) runs the search; one sub-niche per 10
// minutes at most, each refreshed every 7 days, new ones first. A failed or
// empty read is stamped so it does not retry in a loop.

import { db } from '../db.js'
import { env } from '../env.js'
import { geminiJson } from '../gemini.js'
import { modelForTask } from '../modelRouting.js'
import { apifyDataset } from '../media.js'
import { nicheKey } from './nicheResearchParse.js'
import { REDDIT_SYSTEM, REDDIT_SCHEMA, redditPrompt, cleanRedditItems, threadsFromDataset, redditSearches, SUBREDDIT_SYSTEM, SUBREDDIT_SCHEMA, cleanSubreddits, inCommunities } from './nicheRedditParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void
export const REDDIT_CHECK_MS = 10 * 60 * 1000
// One read per ACTIVE niche per 7 days (learning loops L5, owner brief 10 Dec,
// which replaces the 23 Oct 30-day rule). Only niches with a script in the last
// 30 days are due (0312 niche_reddit_due), so the weekly cost is ~13 reads, not 60.
export const REDDIT_TTL_DAYS = 7
let lastCheck = 0

/**
 * Automated Reddit collection is OFF unless NICHE_REDDIT_ENABLED is exactly
 * 'true' (owner rule, 15 Oct: no automated Reddit until counsel's written
 * conditions). Default off, so a deploy can never restart it by itself.
 */
export function nicheRedditEnabled(v: string | undefined = process.env.NICHE_REDDIT_ENABLED): boolean {
  return String(v ?? '').trim().toLowerCase() === 'true'
}

export async function runNicheReddit(log: Log): Promise<void> {
  if (!nicheRedditEnabled()) return
  if (!env.apifyToken || Date.now() - lastCheck < REDDIT_CHECK_MS) return
  lastCheck = Date.now()
  const due = await nextDueNiche(log)
  if (!due) return
  const key = nicheKey(due.sub_niche) || due.niche_key
  const stamp = (patch: Record<string, unknown>) => db.from('niche_reddit').upsert({
    niche_key: key, sub_niche: due.sub_niche.slice(0, 120), researched_at: new Date().toISOString(), ...patch,
  }, { onConflict: 'niche_key' })
  try {
    const model = modelForTask('search')
    // The niche's own communities first: their top threads of the year are the
    // niche talking; a site-wide search is whatever went viral (first run).
    const subs = cleanSubreddits(await geminiJson(SUBREDDIT_SYSTEM, `Niche: ${due.sub_niche}${due.niche ? ` (part of ${due.niche})` : ''}`, SUBREDDIT_SCHEMA, 30_000, 0, model).catch(() => null))
    const rows = await apifyDataset(env.apifyRedditActor, subs.length
      ? {
          startUrls: subs.map((s) => ({ url: `https://www.reddit.com/r/${s}/top/?t=year` })),
          maxItems: 90, maxPostCount: 10, maxComments: 3, includeNSFW: false, skipComments: false,
        }
      : {
          searches: redditSearches(due.sub_niche, due.niche),
          sort: 'top', time: 'year', type: 'posts',
          maxItems: 120, maxPostCount: 40, maxComments: 4, includeNSFW: false, skipComments: false,
        // Second live run: 2 of 3 niches aborted at 240 s. Apify's synchronous
        // run allows 300 s; the scrape is smaller and gets the full window.
        }, 295_000, 'niche_reddit', 'batch')
    const threads = threadsFromDataset(rows).filter((t) => inCommunities(t, subs))
    if (threads.length < 3) {
      await stamp({ items: [], threads: [], failure: `only ${threads.length} threads` })
      log('info', 'niche_reddit', { event: 'niche_reddit', niche: key, rows: rows.length, threads: threads.length, items: 0 })
      return
    }
    const raw = await geminiJson(REDDIT_SYSTEM, redditPrompt(due.sub_niche, threads), REDDIT_SCHEMA, 90_000, 1024, model)
    const items = cleanRedditItems(raw)
    await stamp({
      items, model, failure: null,
      threads: threads.slice(0, 15).map((t) => ({ title: t.title, url: t.url, upvotes: t.upvotes, community: t.community })),
    })
    log('info', 'niche_reddit', { event: 'niche_reddit', niche: key, subreddits: subs, rows: rows.length, threads: threads.length, items: items.length })
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : String(err)
    await stamp({ failure: msg })
    log('error', 'niche_reddit_failed', { niche: key, error: msg })
  }
}

type DueNiche = { niche_key: string; sub_niche: string; niche: string | null }

/** The next ACTIVE niche due a refresh (0312). Until 0312 is applied the
 *  function is missing, and the old picker (every known niche) answers. */
async function nextDueNiche(log: Log): Promise<DueNiche | undefined> {
  const { data, error } = await db.rpc('niche_reddit_due', { p_ttl_days: REDDIT_TTL_DAYS })
  if (!error) {
    const row = (Array.isArray(data) ? data[0] : null) as DueNiche | null
    return row?.sub_niche ? row : undefined
  }
  log('error', 'niche_reddit_due_rpc_failed', { error: error.message })
  // The sub-niches the researcher already knows are the ones creators brought.
  const { data: known, error: knownErr } = await db.from('niche_research').select('niche_key, sub_niche, niche').limit(500)
  if (knownErr) { log('error', 'niche_reddit_due_failed', { error: knownErr.message }); return undefined }
  const { data: done } = await db.from('niche_reddit').select('niche_key, researched_at').limit(1000)
  const at = new Map((done ?? []).map((r) => [String(r.niche_key), Date.parse(String(r.researched_at))]))
  const stale = Date.now() - REDDIT_TTL_DAYS * 86_400_000
  return (known ?? [])
    .filter((r) => !at.has(String(r.niche_key)) || (at.get(String(r.niche_key)) ?? 0) < stale)
    .sort((a, b) => (at.get(String(a.niche_key)) ?? 0) - (at.get(String(b.niche_key)) ?? 0))[0] as DueNiche | undefined
}
