import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  CalendarDays, Plus, Check, Trash2, ChevronLeft, ChevronRight, Loader2, X,
  Clapperboard, Video, Send, Clock, Link2, AlertTriangle, RefreshCw, HelpCircle, Upload, BarChart3,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import {
  listPosts, listGenerations, schedulePosts, uploadPostMedia, markScheduledPosted, deletePost, resolveFinishedOutputsResult,
  listConnections, startConnect, disconnectPlatform, publishPost,
  type Post, type PlatformConnection,
} from '../lib/api'
import type { Generation, Platform, FinishedOutput } from '../lib/types'
import '../styles/onboarding.css'
import { PostInsightsPanel } from '../components/PostInsights'
import { Reveal } from '../components/motion'
import { POSTING_LIVE } from '../lib/brand'
import { cn } from '../lib/cn'

const PLATFORM_SKIN: Record<string, string> = {
  tiktok: 'bg-cream/15 text-cream',
  instagram: 'bg-coral/15 text-coral',
  youtube: 'bg-[#FF4D4D]/15 text-[#FF6B6B]',
  linkedin: 'bg-[#0A66C2]/20 text-[#4DA3FF]',
}
const ALL_PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin']

/**
 * Finished / still-to-film / we-could-not-check, as one component so the month
 * grid and the schedule picker cannot drift apart on what an absent key means.
 *
 * The third state is the point. `finished.has(id)` is false both when a video
 * has no render and when the lookup that would have found one failed — and the
 * clapperboard is not a neutral glyph, it is an instruction to go and film
 * something. Showing it on a finished video is the OUTPUT-1 complaint in its
 * original words ("the Calendar shows the unfinished icon"), arriving through
 * the error path instead of through `edit_path`.
 *
 * `certain` false draws the neutral question mark and says so on hover, which
 * is the only honest thing available: we do not know, and the creator can find
 * out by opening the video.
 */
function OutputIcon({ known, certain, className }: { known: boolean; certain: boolean; className?: string }) {
  if (known) return <Video className={cn(className, 'text-teal')} aria-label="Finished video" />
  if (!certain) {
    return <HelpCircle className={cn(className, 'text-stone')} aria-label="Couldn't check whether this is finished" />
  }
  return <Clapperboard className={cn(className, 'text-amber')} aria-label="Still to film" />
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// Module-level stale-while-revalidate cache (matches Gallery/Library) so re-opening
// the calendar paints instantly instead of refetching.
let POSTS_CACHE: Post[] | null = null
let GENS_CACHE: Generation[] | null = null

const genTitle = (g: Generation) => g.selected_hook || g.blueprint?.hook_options?.[0] || 'Untitled script'

function ymd(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
function sameDay(a: Date, b: Date) { return ymd(a) === ymd(b) }

export default function Calendar() {
  const { profile } = useAuth()
  const [posts, setPosts] = useState<Post[]>(POSTS_CACHE ?? [])
  const [gens, setGens] = useState<Generation[]>(GENS_CACHE ?? [])
  // OUTPUT-1: the finished/unfinished icon read `edit_path`, so a card for an
  // editor-v2 render showed the "still to film" clapperboard.
  const [finished, setFinished] = useState<Map<string, FinishedOutput>>(new Map())
  // An absent key means "not finished" ONLY if the lookup ran. When it did not,
  // every card would otherwise show the clapperboard — telling a creator that
  // the videos they are about to schedule still need filming.
  const [finishedComplete, setFinishedComplete] = useState(true)
  const [loading, setLoading] = useState(POSTS_CACHE === null)
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [composeFor, setComposeFor] = useState<Date | null>(null)
  const [conns, setConns] = useState<PlatformConnection[]>([])
  const [connBusy, setConnBusy] = useState<string | null>(null)
  const [connMsg, setConnMsg] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [publishingId, setPublishingId] = useState<string | null>(null)
  const [inspect, setInspect] = useState<Post | null>(null)
  const [params, setParams] = useSearchParams()

  // Which platforms this creator makes for (their DNA), else all three.
  const platforms = (profile?.dna?.platforms?.length ? profile.dna.platforms : ALL_PLATFORMS) as Platform[]
  const connOf = (p: string) => conns.find((c) => c.platform === p && c.status === 'connected')

  const load = () => {
    if (POSTS_CACHE === null) setLoading(true)
    setLoadError(false)
    Promise.all([listPosts(), listGenerations().catch(() => [])])
      .then(([p, g]) => {
        POSTS_CACHE = p; GENS_CACHE = g; setPosts(p); setGens(g)
        resolveFinishedOutputsResult(g)
          .then((r) => { setFinished(r.outputs); setFinishedComplete(r.complete) })
          .catch(() => setFinishedComplete(false))
      })
      // A failed listPosts previously escaped as an unhandled rejection and the
      // month rendered as convincingly "empty" — surface it as an error instead.
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false))
    listConnections().then(setConns).catch(() => {})
  }
  useEffect(() => { load() }, [])

  // Surface the OAuth round-trip result (social fn redirects back with these).
  useEffect(() => {
    const ok = params.get('connected')
    const err = params.get('connect_error')
    if (ok) { setConnMsg(`${cap(ok)} connected.`); listConnections().then(setConns).catch(() => {}) }
    else if (err) {
      // Plain words for each failure, never a bare code.
      const why: Record<string, string> = {
        state: 'the sign-in link was already used. Please try again.',
        expired: 'the sign-in took too long. Please try again.',
        denied: 'permission was not granted on the platform.',
        missing: 'the platform did not send the account back. Please try again.',
        no_account: 'no account of that type was found on that login.',
        unconfigured: 'this platform is not set up yet.',
        save_failed: 'the account was approved but could not be saved. Please try again.',
        taken: 'that account is already connected to a different Twin login.',
        connect_failed: 'something went wrong on our side. Please try again.',
      }
      setConnMsg(`Couldn't connect: ${why[err] ?? err}`)
    }
    if (ok || err) { params.delete('connected'); params.delete('connect_error'); setParams(params, { replace: true }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const connect = async (p: string) => {
    setConnBusy(p); setConnMsg(null)
    try {
      const r = await startConnect(p)
      if (r.url) { window.location.href = r.url; return }
      if (r.unconfigured) { setConnMsg(`One-click posting for ${cap(p)} is coming soon.`); return }
      setConnMsg('Could not start the connection. Try again.')
    } catch (e) { setConnMsg(e instanceof Error ? e.message : 'Could not connect.') }
    finally { setConnBusy(null) }
  }
  const disconnect = async (p: string) => {
    setConnBusy(p)
    try { await disconnectPlatform(p); setConns((cs) => cs.filter((c) => c.platform !== p)) }
    catch { /* ignore */ } finally { setConnBusy(null) }
  }
  const postNow = async (postId: string) => {
    setPublishingId(postId); setConnMsg(null)
    try {
      const r = await publishPost(postId)
      if (r.ok) {
        // Be honest about TikTok: until the app clears TikTok's audit, posts land
        // as SELF_ONLY (visible only to the creator), so don't imply it's public.
        const plat = posts.find((x) => x.id === postId)?.platform
        setConnMsg(plat === 'tiktok'
          ? 'Posted to TikTok — visible only to you until your TikTok app is approved for public posting.'
          : 'Posted ✓')
        POSTS_CACHE = null; load()
      } else setConnMsg(r.error ?? 'Could not post.')
    } catch (e) { setConnMsg(e instanceof Error ? e.message : 'Could not post.') }
    finally { setPublishingId(null) }
  }

  // Scheduled posts keyed by day (yyyy-mm-dd) for fast calendar lookup.
  const byDay = useMemo(() => {
    const m = new Map<string, Post[]>()
    for (const p of posts) {
      const when = p.scheduled_for ?? p.posted_at
      if (!when) continue
      const k = ymd(new Date(when))
      m.set(k, [...(m.get(k) ?? []), p])
    }
    return m
  }, [posts])

  const upcoming = useMemo(
    () => posts
      .filter((p) => (p.status === 'scheduled' || p.status === 'outstand_queued') && p.scheduled_for)
      .sort((a, b) => +new Date(a.scheduled_for!) - +new Date(b.scheduled_for!)),
    [posts],
  )
  // Failed posts must be VISIBLE and retryable — previously they dropped out of
  // every list (only 'scheduled' was shown) so a creator never learned a post
  // didn't go out. Surface them with the reason + a Retry.
  const published = useMemo(
    () => posts.filter((p) => p.status === 'posted')
      .sort((a, b) => +new Date(b.posted_at ?? b.created_at) - +new Date(a.posted_at ?? a.created_at)).slice(0, 20),
    [posts],
  )
  const failedPosts = useMemo(
    () => posts.filter((p) => p.status === 'failed'),
    [posts],
  )

  // Build the month grid (leading blanks so the 1st lands on the right weekday).
  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
    const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()
    const lead = first.getDay()
    const out: (Date | null)[] = Array.from({ length: lead }, () => null)
    for (let d = 1; d <= days; d++) out.push(new Date(cursor.getFullYear(), cursor.getMonth(), d))
    return out
  }, [cursor])

  const monthLabel = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const today = new Date()

  const refresh = () => { POSTS_CACHE = null; load() }

  return (
    <main className="page-glow relative min-h-screen overflow-clip leading-[normal] text-cream">
      <div className="relative mx-auto max-w-[1176px] px-5 py-8 md:px-14 md:py-12">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="m-0 text-[30px] font-bold tracking-[-0.03em] md:text-[36px]">Calendar</h1>
              <p className="mt-2 max-w-xl text-[15px] text-sand-muted">
                When each finished video goes out, and where.
              </p>
            </div>
            <button onClick={() => setComposeFor(new Date())} className="btn-gradient min-h-11 rounded-[12px] px-[18px] text-[14px] font-bold">
              <Plus className="h-4 w-4" /> Schedule a post
            </button>
          </div>
        </Reveal>

        {/* Connected accounts — one-click posting. While posting isn't live we show
            a clean "Coming soon" (no dev-key details, no stuck spinners). */}
        <Reveal delay={0.05}>
          <section className="mt-8 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow !text-sand">Connected accounts</p>
              <span className="text-[12px] text-stone">{POSTING_LIVE ? 'Connect an account to post in one click.' : 'One-click posting is coming soon.'}</span>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {ALL_PLATFORMS.map((p) => {
                const c = connOf(p)
                const busy = connBusy === p
                return (
                  <div key={p} className={cn('flex items-center justify-between gap-2 rounded-[14px] border px-4 py-3', c ? 'border-teal/30 bg-teal/[0.05]' : 'border-white/[0.07] bg-[#0E0E12]')}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium text-cream">
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', c ? 'bg-teal' : 'bg-white/25')} />
                        {cap(p)}
                      </div>
                      <div className="mt-0.5 truncate text-[12px] text-stone">{c ? (c.account_label ?? 'Connected') : POSTING_LIVE ? 'Not connected' : 'Coming soon'}</div>
                    </div>
                    {!POSTING_LIVE ? (
                      <span className="shrink-0 rounded-full border border-amber/20 bg-amber/10 px-2.5 py-1 text-[12px] font-medium text-amber">Soon</span>
                    ) : c ? (
                      <button onClick={() => disconnect(p)} disabled={busy} className="shrink-0 text-xs text-stone hover:text-coral disabled:opacity-50">
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Disconnect'}
                      </button>
                    ) : (
                      <button onClick={() => connect(p)} disabled={busy} className="btn-ghost shrink-0 text-xs disabled:opacity-50">
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />} Connect
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            {POSTING_LIVE && connMsg && <p className="mt-2 text-xs text-sand">{connMsg}</p>}
          </section>
        </Reveal>

        {/* Month calendar */}
        <Reveal delay={0.1}>
          <section className="mt-5 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-[22px] font-bold tracking-[-0.02em] text-cream">{monthLabel}</h2>
              <div className="flex items-center gap-1">
                <button aria-label="Previous month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="grid h-11 w-11 place-items-center rounded-[10px] border border-white/10 text-sand hover:text-cream md:h-9 md:w-9"><ChevronLeft className="h-4 w-4" /></button>
                <button onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)) }} className="min-h-11 rounded-[10px] border border-white/10 px-3 text-[14px] text-cream md:min-h-9">Today</button>
                <button aria-label="Next month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="grid h-11 w-11 place-items-center rounded-[10px] border border-white/10 text-sand hover:text-cream md:h-9 md:w-9"><ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-7 gap-1.5">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
                <div key={i} className="pb-1 text-center text-[12px] font-bold uppercase tracking-[.1em] text-stone">{d}</div>
              ))}
              {cells.map((d, i) => {
                if (!d) return <div key={i} />
                const dayPosts = byDay.get(ymd(d)) ?? []
                const isToday = sameDay(d, today)
                const isPast = d < new Date(today.getFullYear(), today.getMonth(), today.getDate())
                return (
                  <button
                    key={i}
                    onClick={() => setComposeFor(d)}
                    className={cn(
                      'group flex min-h-[72px] flex-col rounded-[10px] border p-2 text-left transition-colors sm:min-h-[118px]',
                      isToday ? 'border-amber/50 bg-amber/[0.06]' : 'border-white/[0.06] bg-[#0E0E12] hover:border-white/16',
                      isPast && 'opacity-55',
                    )}
                  >
                    <span className={cn('flex items-center justify-between text-[13px] font-semibold', isToday ? 'text-amber' : 'text-sand')}>{d.getDate()}{isToday && <span className="hidden text-[12px] font-bold uppercase tracking-[.08em] sm:inline">Today</span>}</span>
                    <div className="mt-1 space-y-1">
                      {dayPosts.slice(0, 2).map((p) => (
                        <span key={p.id} className={cn('block truncate rounded-[6px] border-l-[3px] px-[6px] py-[3px] text-[12px] font-medium', p.status === 'posted' ? 'border-teal bg-teal/[0.08] text-teal' : 'border-coral bg-coral/[0.08] text-cream')}>
                          {p.status === 'posted' ? '✓ ' : ''}{(p.scheduled_for ?? p.posted_at) ? new Date((p.scheduled_for ?? p.posted_at)!).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + ' · ' : ''}{cap(p.platform)}
                        </span>
                      ))}
                      {dayPosts.length > 2 && <span className="block px-1 text-[12px] text-stone">+{dayPosts.length - 2} more</span>}
                    </div>
                    <Plus className="mt-auto h-3 w-3 self-end text-stone opacity-0 transition-opacity group-hover:opacity-100" />
                  </button>
                )
              })}
            </div>
          </section>
        </Reveal>

        {/* Upcoming list */}
        <Reveal delay={0.15}>
          <section className="mt-5">
            <h2 className="m-0 text-[18px] font-bold text-cream">Upcoming</h2>
            {loading ? (
              <div className="mt-4 inline-flex items-center gap-2 text-sand"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
            ) : loadError ? (
              <div className="mt-4 grid place-items-center rounded-[18px] border border-white/[0.08] bg-[#131318] p-10 text-center">
                <p className="font-heading">Couldn't load your schedule.</p>
                <p className="mt-1 text-sm text-stone">Check your connection and try again.</p>
                <button onClick={load} className="btn-gradient mt-5">Retry</button>
              </div>
            ) : upcoming.length === 0 ? (
              <div className="mt-4 grid place-items-center rounded-[18px] border border-white/[0.08] bg-[#131318] p-10 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-signature-soft"><CalendarDays className="h-5 w-5 text-cream" /></span>
                <p className="mt-3 font-heading">Nothing scheduled yet.</p>
                <p className="mt-1 text-sm text-stone">Pick a day above, or schedule your first post from a finished video.</p>
                <button onClick={() => setComposeFor(new Date())} className="btn-gradient mt-5"><Plus className="h-4 w-4" /> Schedule a post</button>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {upcoming.map((p) => {
                  const g = gens.find((x) => x.id === p.generation_id)
                  return (
                    <div key={p.id} className="flex items-center gap-3 rounded-[14px] border border-white/[0.07] bg-[#111115] p-3.5">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/5">
                        <OutputIcon known={!!g && finished.has(g.id)} certain={finishedComplete} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-cream">{g ? genTitle(g) : (p.caption ?? 'Scheduled post')}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-stone">
                          <span className={cn('rounded px-1.5 py-0.5 text-[12px] font-semibold', PLATFORM_SKIN[p.platform] ?? 'bg-white/10 text-sand')}>{cap(p.platform)}</span>
                          <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {new Date(p.scheduled_for!).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                          {p.status === 'outstand_queued' && <span className="text-teal">Queued with {cap(p.platform)}</span>}
                        </div>
                      </div>
                      {POSTING_LIVE && connOf(p.platform) && p.status === 'scheduled' && (
                        <button onClick={() => postNow(p.id)} disabled={publishingId !== null} title={`Post to ${cap(p.platform)} now`} className="btn-gradient text-xs disabled:opacity-60">
                          {publishingId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Post now
                        </button>
                      )}
                      <button onClick={async () => { await markScheduledPosted(p.id); refresh() }} title="Mark as posted" className="btn-ghost text-xs"><Check className="h-3.5 w-3.5" /> Posted</button>
                      <button onClick={async () => { await deletePost(p.id); refresh() }} title="Remove" className="grid h-8 w-8 place-items-center rounded-lg text-stone hover:bg-white/5 hover:text-coral"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Published — tap one for its numbers and comments, shaped per platform. */}
            {published.length > 0 && (
              <div className="mt-6" data-testid="published-list">
                <p className="eyebrow !text-sand">Published</p>
                <div className="mt-2.5 space-y-2">
                  {published.map((p) => (
                    <button key={p.id} onClick={() => setInspect(p)} className="flex w-full items-center gap-3 rounded-[14px] border border-white/[0.07] bg-[#111115] p-3 text-left">
                      <span className={cn('rounded px-1.5 py-0.5 text-[12px] font-semibold', PLATFORM_SKIN[p.platform] ?? 'bg-white/10 text-sand')}>{cap(p.platform)}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-cream">{p.title || p.caption || 'Post'}</span>
                      <span className="text-xs text-stone">{typeof p.views === 'number' ? `${p.views.toLocaleString()} views` : ''}</span>
                      <BarChart3 className="h-4 w-4 text-stone" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Failed posts — surfaced (not silently dropped) with the reason + Retry. */}
            {failedPosts.length > 0 && (
              <div className="mt-6">
                <p className="eyebrow !text-coral">Needs attention</p>
                <div className="mt-2.5 space-y-2.5">
                  {failedPosts.map((p) => {
                    const g = gens.find((x) => x.id === p.generation_id)
                    return (
                      <div key={p.id} className="glass flex items-center gap-3 border border-coral/25 p-3.5">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-coral/10"><AlertTriangle className="h-5 w-5 text-coral" /></span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-cream">{g ? genTitle(g) : (p.caption ?? 'Post')}</div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs">
                            <span className={cn('rounded px-1.5 py-0.5 text-[12px] font-semibold', PLATFORM_SKIN[p.platform] ?? 'bg-white/10 text-sand')}>{cap(p.platform)}</span>
                            <span className="truncate text-coral/90">{p.error || 'Publishing failed.'}</span>
                          </div>
                        </div>
                        {POSTING_LIVE && connOf(p.platform) ? (
                          <button onClick={() => postNow(p.id)} disabled={publishingId !== null} title="Try publishing again" className="btn-gradient text-xs disabled:opacity-60">
                            {publishingId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Retry
                          </button>
                        ) : (
                          <span className="text-[12px] text-stone">Reconnect {cap(p.platform)} to retry</span>
                        )}
                        <button onClick={async () => { await deletePost(p.id); refresh() }} title="Remove" className="grid h-8 w-8 place-items-center rounded-lg text-stone hover:bg-white/5 hover:text-coral"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </section>
        </Reveal>
      </div>

      {inspect && <PostInsightsPanel post={inspect} onClose={() => setInspect(null)} />}
      {composeFor && (
        <ScheduleModal
          finished={finished}
          finishedComplete={finishedComplete}
          day={composeFor}
          gens={gens}
          platforms={platforms}
          connected={conns.filter((c) => c.status === 'connected').map((c) => c.platform)}
          onClose={() => setComposeFor(null)}
          onScheduled={() => { setComposeFor(null); refresh() }}
        />
      )}
    </main>
  )
}

/* ─── Schedule modal ─────────────────────────────────────────────────── */

function ScheduleModal({ day, gens, finished, finishedComplete, platforms, connected, onClose, onScheduled }: {
  day: Date
  gens: Generation[]
  /** OUTPUT-1: passed in rather than re-derived, so the picker's finished/
   *  unfinished icon cannot disagree with the month grid's. */
  finished: ReadonlyMap<string, FinishedOutput>
  /** Whether that map came from a lookup that actually ran. */
  finishedComplete: boolean
  platforms: Platform[]
  /** Platforms with a live connection (one-click posting). */
  connected: string[]
  onClose: () => void
  onScheduled: () => void
}) {
  // ⚖️ THE MULTI-CHANNEL COMPOSER (owner's blueprint): one video, several
  // accounts, one post row per platform. The video is a finished Twin render or
  // a file she uploads. YouTube gets its own title field.
  const [source, setSource] = useState<'library' | 'upload'>(gens.length ? 'library' : 'upload')
  const [genId, setGenId] = useState<string>(gens[0]?.id ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [chosen, setChosen] = useState<Platform[]>([platforms[0] ?? 'tiktok'])
  const [date, setDate] = useState(ymd(day))
  const [time, setTime] = useState('18:00')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const selected = source === 'library' ? gens.find((g) => g.id === genId) : undefined
  const scriptCaption = selected?.blueprint?.publish_plan?.find((pp) => chosen.includes(pp.platform as Platform))?.caption
    ?? selected?.blueprint?.publish_plan?.[0]?.caption ?? ''
  const [caption, setCaption] = useState<string | null>(null)
  const captionValue = caption ?? scriptCaption
  const hasYouTube = chosen.includes('youtube')
  const onlyYouTube = hasYouTube && chosen.length === 1
  const toggle = (p: Platform) => setChosen((c) => c.includes(p) ? c.filter((x) => x !== p) : [...c, p])

  const save = async () => {
    if (source === 'library' && !genId) { setErr('Pick a video to schedule.'); return }
    if (source === 'upload' && !file) { setErr('Choose a video file to upload.'); return }
    if (!chosen.length) { setErr('Pick at least one account.'); return }
    if (hasYouTube && !title.trim()) { setErr('YouTube needs a video title.'); return }
    setBusy(true); setErr(null)
    try {
      const scheduledFor = new Date(`${date}T${time}:00`).toISOString()
      const mediaPath = source === 'upload' && file ? await uploadPostMedia(file) : null
      await schedulePosts({
        generationId: source === 'library' ? genId : null, mediaPath,
        platforms: chosen, scheduledFor, caption: captionValue, title: hasYouTube ? title : undefined,
      })
      onScheduled()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not schedule. Try again.')
    } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/85 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="glass relative max-h-[88vh] w-full max-w-lg overflow-y-auto p-6 sm:p-7" onClick={(e) => e.stopPropagation()} data-testid="composer">
        <button aria-label="Close" onClick={onClose} className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-stone hover:bg-white/5 hover:text-cream"><X className="h-4 w-4" /></button>
        <h2 className="font-display text-2xl tracking-tight">Schedule a post</h2>
        <p className="mt-1 text-sm text-stone">One video, as many accounts as you like, one time.</p>

        <div className="mt-5 space-y-4">
          <div className="flex gap-2">
            <button onClick={() => setSource('library')} className={cn('chip', source === 'library' && 'border-coral/60 bg-coral/10 text-cream')}>From your library</button>
            <button onClick={() => setSource('upload')} className={cn('chip', source === 'upload' && 'border-coral/60 bg-coral/10 text-cream')}><Upload className="h-3.5 w-3.5" /> Upload a video</button>
          </div>

          {source === 'library' ? (
            gens.length === 0 ? (
              <div className="rounded-card border border-white/8 bg-white/[0.02] p-6 text-center">
                <p className="text-sm text-sand">You don't have any videos yet.</p>
                <Link to="/app" className="btn-gradient mt-4 inline-flex">Make your first one</Link>
              </div>
            ) : (
              <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-card border border-white/8 bg-ink/30 p-1.5">
                {gens.map((g, i) => (
                  <button
                    key={g.id}
                    onClick={() => setGenId(g.id)}
                    className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors', g.id === genId ? 'bg-white/[0.07]' : 'hover:bg-white/[0.03]')}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/5 text-[12px] font-bold text-stone">{i + 1}</span>
                    <OutputIcon known={finished.has(g.id)} certain={finishedComplete} className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-sm text-cream">{genTitle(g)}</span>
                    {g.id === genId && <Check className="h-4 w-4 shrink-0 text-teal" />}
                  </button>
                ))}
              </div>
            )
          ) : (
            <label
              className="block cursor-pointer rounded-card border border-dashed border-white/15 bg-white/[0.02] p-5 text-center text-sm text-sand hover:border-white/25"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) setFile(f) }}
            >
              <Upload className="mx-auto h-5 w-5 text-stone" />
              <span className="mt-2 block">{file ? file.name : 'Drag a video here, or tap to choose'}</span>
              <input type="file" accept="video/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          )}

          <div>
            <label className="eyebrow mb-1.5 block">Accounts</label>
            <div className="flex flex-wrap gap-2">
              {ALL_PLATFORMS.map((p) => (
                <button key={p} onClick={() => toggle(p)} aria-pressed={chosen.includes(p)}
                  className={cn('chip capitalize', chosen.includes(p) ? 'border-coral/60 bg-coral/10 text-cream' : 'hover:border-white/20 hover:text-cream', !connected.includes(p) && 'opacity-60')}>
                  {chosen.includes(p) && <Check className="h-3.5 w-3.5 text-coral" />} {cap(p)}
                </button>
              ))}
            </div>
            {chosen.some((p) => !connected.includes(p)) && (
              <p className="mt-1.5 text-[12px] text-stone">Not connected yet: it goes on your calendar, and posts automatically once you connect.</p>
            )}
          </div>

          {hasYouTube && (
            <div>
              <label className="eyebrow mb-1.5 block">YouTube video title</label>
              <input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} className="field" placeholder="What the video is called on YouTube" data-testid="youtube-title" />
            </div>
          )}

          <div>
            <label className="eyebrow mb-1.5 block">{onlyYouTube ? 'YouTube description' : 'Caption'}</label>
            <textarea value={captionValue} onChange={(e) => setCaption(e.target.value)} rows={3} className="field" placeholder="What goes under the video" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="eyebrow mb-1.5 block">Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="field" />
            </div>
            <div>
              <label className="eyebrow mb-1.5 block">Time</label>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="field" />
            </div>
          </div>

          {err && <p className="rounded-lg bg-coral/10 px-3 py-2 text-sm text-coral">{err}</p>}

          <div className="flex gap-2">
            <button onClick={save} disabled={busy} className="btn-gradient flex-1">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Schedule{chosen.length > 1 ? ` on ${chosen.length} accounts` : ''}
            </button>
            <button onClick={onClose} className="btn-ghost">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  )
}
