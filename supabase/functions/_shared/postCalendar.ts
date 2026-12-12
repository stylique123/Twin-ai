// GENERATED FROM packages/shared/src/postCalendar.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// CALENDAR + RESULTS — the pure part behind two screens.
//
// A "post" on the calendar is one video going to one or more platforms. The
// database keeps one `posts` row per platform (0246), so this groups rows that
// carry the same video and the same planned time, and gives each platform its
// own state. Moving a post moves every row of the group, and only while no
// platform has started publishing or finished.
//
// Results (T22): views come back on `posts.views` already (social stats sync).
// Retention is the average watch time over the video's length. Only Instagram
// (native Graph API, `ig_reels_avg_watch_time`) and possibly Outstand report
// a watch time; TikTok's Display API (`video.list`) does not, so TikTok rows
// carry views with retention left null — never estimated.

export type PlatformState = 'scheduled' | 'publishing' | 'posted' | 'failed'

export interface PostRow {
  id: string
  platform: string
  status: string
  scheduled_for: string | null
  posted_at?: string | null
  caption?: string | null
  title?: string | null
  error?: string | null
  external_url?: string | null
  generation_id?: string | null
  edit_project_id?: string | null
  output_asset_id?: string | null
  media_path?: string | null
  created_at?: string | null
  views?: number | null
  likes?: number | null
  comments?: number | null
  avg_watch_seconds?: number | null
  retention_pct?: number | null
  stats_synced_at?: string | null
}

/** One platform's state for a post. `outstand_queued` is handed to the
 *  platform's queue: still scheduled until its time passes, then publishing. */
export function platformState(status: string, scheduledForIso: string | null | undefined, nowMs = Date.now()): PlatformState {
  switch (status) {
    case 'posted': return 'posted'
    case 'failed': return 'failed'
    case 'posting': return 'publishing'
    case 'outstand_queued': {
      const t = Date.parse(String(scheduledForIso ?? ''))
      return Number.isFinite(t) && t > nowMs ? 'scheduled' : 'publishing'
    }
    default: return 'scheduled'
  }
}

/** Rows of the same video at the same planned time are one calendar post. */
export function groupKey(r: PostRow): string {
  const video = r.output_asset_id ?? r.edit_project_id ?? r.media_path ?? r.generation_id ?? `post:${r.id}`
  return `${video}|${r.scheduled_for ?? r.posted_at ?? r.created_at ?? r.id}`
}

export interface CalendarPlatform {
  post_id: string
  platform: string
  state: PlatformState
  error: string | null
  external_url: string | null
  posted_at: string | null
}

export interface CalendarPost {
  key: string
  post_ids: string[]
  scheduled_for: string | null
  caption: string | null
  title: string | null
  generation_id: string | null
  /** The whole post: failed if any platform failed, else the least-advanced state. */
  state: PlatformState
  movable: boolean
  platforms: CalendarPlatform[]
}

const ORDER: Record<PlatformState, number> = { scheduled: 0, publishing: 1, posted: 2, failed: 3 }

export function calendarPosts(rows: readonly PostRow[], nowMs = Date.now()): CalendarPost[] {
  const groups = new Map<string, PostRow[]>()
  for (const r of rows) {
    const k = groupKey(r)
    const g = groups.get(k)
    if (g) g.push(r); else groups.set(k, [r])
  }
  const out: CalendarPost[] = []
  for (const [key, g] of groups) {
    g.sort((a, b) => a.platform.localeCompare(b.platform))
    const platforms = g.map((r) => ({
      post_id: r.id, platform: r.platform, state: platformState(r.status, r.scheduled_for, nowMs),
      error: r.error ?? null, external_url: r.external_url ?? null, posted_at: r.posted_at ?? null,
    }))
    const states = platforms.map((p) => p.state)
    const state: PlatformState = states.includes('failed') ? 'failed'
      : states.reduce((a, b) => (ORDER[b] < ORDER[a] ? b : a), 'posted' as PlatformState)
    const first = g[0]
    out.push({
      key, post_ids: g.map((r) => r.id), scheduled_for: first.scheduled_for ?? first.posted_at ?? null,
      caption: first.caption ?? null, title: first.title ?? null, generation_id: first.generation_id ?? null,
      state, movable: g.every((r) => moveRefusal(r, nowMs) === null), platforms,
    })
  }
  return out.sort((a, b) => String(a.scheduled_for ?? '').localeCompare(String(b.scheduled_for ?? '')))
}

/** Statuses a move may change. `failed` goes back to `scheduled` for a retry. */
export const MOVABLE_STATUSES: readonly string[] = Object.freeze(['scheduled', 'failed'])

export type MoveRefusal = 'already_posted' | 'publishing' | 'handed_to_platform'

/** Why this row cannot move, or null if it can. */
export function moveRefusal(r: Pick<PostRow, 'status' | 'scheduled_for'>, nowMs = Date.now()): MoveRefusal | null {
  if (r.status === 'posted') return 'already_posted'
  if (r.status === 'posting') return 'publishing'
  // Already handed to Outstand with its own scheduledAt: Twin cannot change
  // the time there without an API it does not have, so it must not pretend to.
  if (r.status === 'outstand_queued') return platformState(r.status, r.scheduled_for, nowMs) === 'publishing' ? 'publishing' : 'handed_to_platform'
  return MOVABLE_STATUSES.includes(r.status) ? null : 'publishing'
}

/** The earliest a post may be moved to: a couple of minutes out, so the cron does not race the move. */
export const MOVE_MIN_LEAD_MS = 2 * 60_000
export const MOVE_MAX_AHEAD_MS = 365 * 86_400_000

export type MoveCheck =
  | { ok: true; scheduled_for: string }
  | { ok: false; code: 'BAD_TIME' | 'NOT_MOVABLE' | 'NOT_FOUND'; error: string; refused?: Array<{ post_id: string; platform: string; reason: MoveRefusal }> }

/** Decide a move for a whole group. All rows move, or none do. */
export function checkMove(
  rows: Readonly<Pick<PostRow, 'id' | 'platform' | 'status' | 'scheduled_for'>>[], requestedIds: readonly string[], newIso: unknown, nowMs = Date.now(),
): MoveCheck {
  const t = typeof newIso === 'string' ? Date.parse(newIso) : NaN
  if (!Number.isFinite(t)) return { ok: false, code: 'BAD_TIME', error: 'scheduled_for must be an ISO date-time' }
  if (t < nowMs + MOVE_MIN_LEAD_MS) return { ok: false, code: 'BAD_TIME', error: 'Pick a time at least 2 minutes from now' }
  if (t > nowMs + MOVE_MAX_AHEAD_MS) return { ok: false, code: 'BAD_TIME', error: 'Pick a time within a year' }
  if (!requestedIds.length || rows.length !== new Set(requestedIds).size) return { ok: false, code: 'NOT_FOUND', error: 'Post not found' }
  const refused = rows.flatMap((r) => { const why = moveRefusal(r, nowMs); return why ? [{ post_id: r.id, platform: r.platform, reason: why }] : [] })
  if (refused.length) {
    const msg = refused.some((x) => x.reason === 'already_posted') ? 'This post is already live and cannot be moved'
      : refused.some((x) => x.reason === 'publishing') ? 'This post is publishing right now and cannot be moved'
      : 'This post is already in the platform\'s queue and cannot be moved'
    return { ok: false, code: 'NOT_MOVABLE', error: msg, refused }
  }
  return { ok: true, scheduled_for: new Date(t).toISOString() }
}

// ---- RESULTS (T22) ---------------------------------------------------------

/** Retention as % of the video watched on average, 0–100, one decimal. Null if either side is unknown. */
export function retentionPct(avgWatchSeconds: number | null | undefined, videoSeconds: number | null | undefined): number | null {
  const a = Number(avgWatchSeconds), v = Number(videoSeconds)
  if (avgWatchSeconds == null || videoSeconds == null || !Number.isFinite(a) || !Number.isFinite(v) || a < 0 || v <= 0) return null
  return Math.round(Math.min(100, (a / v) * 100) * 10) / 10
}

/** Instagram media insights → views + average watch seconds (`ig_reels_avg_watch_time` is in ms). */
export function igInsights(resp: unknown): { views: number | null; avg_watch_seconds: number | null } {
  const data = (resp && typeof resp === 'object' && Array.isArray((resp as { data?: unknown }).data)) ? (resp as { data: unknown[] }).data : []
  const val = (name: string): number | null => {
    const m = data.find((d) => (d as { name?: string })?.name === name) as { values?: Array<{ value?: unknown }>; total_value?: { value?: unknown } } | undefined
    const v = m?.values?.[0]?.value ?? m?.total_value?.value
    const n = typeof v === 'string' ? Number(v) : v
    return typeof n === 'number' && Number.isFinite(n) ? n : null
  }
  const ms = val('ig_reels_avg_watch_time')
  return { views: val('views'), avg_watch_seconds: ms === null ? null : Math.round(ms / 100) / 10 }
}

/** Average watch seconds from an Outstand analytics response, if it reports one (keys tolerated, else null). */
export function outstandAvgWatchSeconds(resp: unknown): number | null {
  const seen: Record<string, unknown>[] = []
  const walk = (v: unknown, depth: number) => {
    if (!v || typeof v !== 'object' || depth > 6) return
    if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return }
    seen.push(v as Record<string, unknown>)
    for (const x of Object.values(v as Record<string, unknown>)) walk(x, depth + 1)
  }
  walk(resp, 0)
  for (const o of seen) {
    for (const [k, unit] of [['average_watch_time', 1], ['averageWatchTime', 1], ['avg_watch_time', 1], ['avgWatchTime', 1], ['average_time_watched', 1], ['ig_reels_avg_watch_time', 0.001], ['avg_watch_time_ms', 0.001]] as const) {
      const n = typeof o[k] === 'string' ? Number(o[k]) : o[k]
      if (typeof n === 'number' && Number.isFinite(n) && n >= 0) return Math.round(n * unit * 10) / 10
    }
  }
  return null
}

/** Which platforms can give retention at all, with the integrations Twin has. */
export function retentionSupported(platform: string, provider: string | null | undefined): boolean {
  if (platform === 'instagram') return true
  return provider === 'outstand' // only if Outstand reports a watch time; null otherwise
}

export interface ResultVideo {
  post_id: string
  platform: string
  posted_at: string | null
  external_url: string | null
  caption: string | null
  generation_id: string | null
  views: number | null
  likes: number | null
  comments: number | null
  avg_watch_seconds: number | null
  retention_pct: number | null
  /** false = this platform cannot report retention here, so null is expected, not missing. */
  retention_available: boolean
  synced_at: string | null
}

export function resultVideos(rows: readonly PostRow[], providerByPlatform: Readonly<Record<string, string | null>> = {}): ResultVideo[] {
  return rows.filter((r) => r.status === 'posted').map((r) => ({
    post_id: r.id, platform: r.platform, posted_at: r.posted_at ?? null, external_url: r.external_url ?? null,
    caption: r.caption ?? null, generation_id: r.generation_id ?? null,
    views: r.views ?? null, likes: r.likes ?? null, comments: r.comments ?? null,
    avg_watch_seconds: r.avg_watch_seconds ?? null, retention_pct: r.retention_pct ?? null,
    retention_available: retentionSupported(r.platform, providerByPlatform[r.platform]),
    synced_at: r.stats_synced_at ?? null,
  })).sort((a, b) => String(b.posted_at ?? '').localeCompare(String(a.posted_at ?? '')))
}
