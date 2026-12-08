import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, Loader2, X, Clapperboard, Video, Send, HelpCircle, Upload } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import {
  listPosts, listGenerations, schedulePosts, uploadPostMedia, markScheduledPosted, deletePost, resolveFinishedOutputsResult,
  listConnections, startConnect, publishPost,
  type Post, type PlatformConnection,
} from '../lib/api'
import type { Generation, Platform, FinishedOutput } from '../lib/types'
import '../styles/onboarding.css'
import '../styles/app.css'
import { PostInsightsPanel } from '../components/PostInsights'
import { POSTING_LIVE } from '../lib/brand'
import { cn } from '../lib/cn'

const ALL_PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin']
/** The board's names for each platform in the selected-post panel. */
const PLATFORM_NAME: Record<string, string> = {
  instagram: 'Instagram Reels', tiktok: 'TikTok', youtube: 'YouTube Shorts', linkedin: 'LinkedIn',
}
const SHORT_NAME: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' }

/**
 * Finished / still-to-film / we-could-not-check, as one component so the
 * schedule picker cannot drift on what an absent key means.
 *
 * The third state is the point. `finished.has(id)` is false both when a video
 * has no render and when the lookup that would have found one failed — and the
 * clapperboard is not a neutral glyph, it is an instruction to go and film
 * something. Showing it on a finished video is the OUTPUT-1 complaint in its
 * original words ("the Calendar shows the unfinished icon"), arriving through
 * the error path instead of through `edit_path`.
 */
function OutputIcon({ known, certain, className }: { known: boolean; certain: boolean; className?: string }) {
  if (known) return <Video className={cn(className, 'text-teal')} aria-label="Finished video" />
  if (!certain) {
    return <HelpCircle className={cn(className, 'text-stone')} aria-label="Couldn't check whether this is finished" />
  }
  return <Clapperboard className={cn(className, 'text-amber')} aria-label="Still to film" />
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const nameOf = (p: string) => SHORT_NAME[p] ?? cap(p)

// Module-level stale-while-revalidate cache (matches Gallery/Library) so re-opening
// the calendar paints instantly instead of refetching.
let POSTS_CACHE: Post[] | null = null
let GENS_CACHE: Generation[] | null = null

const genTitle = (g: Generation) => g.selected_hook || g.blueprint?.hook_options?.[0] || 'Untitled script'

function ymd(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DOWS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
/** "7:30 pm", the board's clock. */
function clock(d: Date) {
  const h = d.getHours(); const m = d.getMinutes()
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}
/** "1.8K", the board's view counts. Real numbers only. */
function compact(n: number) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const startOfWeek = (d: Date) => addDays(d, -d.getDay())

// The board's thumbnail tints. Decoration only: there is no poster frame for a
// post yet, so no picture is shown rather than a made-up one.
const TINTS = ['#3A2A22', '#2A2230', '#1F2A2A', '#33262A', '#2B2620']
const tint = (i: number) => `linear-gradient(165deg,${TINTS[i % 5]},#121216)`

type Status = 'posted' | 'sched' | 'wait' | 'failed'
const ST: Record<Status, { c: string; label: string }> = {
  posted: { c: '#65E5D8', label: 'POSTED' },
  sched: { c: '#FF5B7B', label: 'SCHEDULED' },
  wait: { c: '#FFB347', label: 'WAITING' },
  failed: { c: '#FF5B7B', label: 'NEEDS ATTENTION' },
}

/** One video going out at one time, on one or more platforms (one post row each). */
interface Group {
  key: string
  when: Date
  posts: Post[]
  status: Status
  title: string
  genId: string | null
  views: number | null
  waitingFor: string[]
  tintIdx: number
}

export default function Calendar() {
  const { profile } = useAuth()
  const [posts, setPosts] = useState<Post[]>(POSTS_CACHE ?? [])
  const [gens, setGens] = useState<Generation[]>(GENS_CACHE ?? [])
  // OUTPUT-1: the finished/unfinished icon read `edit_path`, so a card for an
  // editor-v2 render showed the "still to film" clapperboard.
  const [finished, setFinished] = useState<Map<string, FinishedOutput>>(new Map())
  // An absent key means "not finished" ONLY if the lookup ran.
  const [finishedComplete, setFinishedComplete] = useState(true)
  const [loading, setLoading] = useState(POSTS_CACHE === null)
  const [view, setView] = useState<'month' | 'week'>('month')
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()) })
  const [composeFor, setComposeFor] = useState<{ day: Date; genId?: string } | null>(null)
  const [conns, setConns] = useState<PlatformConnection[]>([])
  const [connBusy, setConnBusy] = useState<string | null>(null)
  const [connMsg, setConnMsg] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [publishingId, setPublishingId] = useState<string | null>(null)
  const [inspect, setInspect] = useState<Post | null>(null)
  const [sel, setSel] = useState<string | null | undefined>(undefined)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [mDay, setMDay] = useState<Date>(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()) })
  const [params, setParams] = useSearchParams()

  // Which platforms this creator makes for (their DNA), else all of them.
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
  const refresh = () => { POSTS_CACHE = null; load() }

  // One chip per video per time: the composer writes one post row per platform.
  const groups = useMemo(() => {
    const m = new Map<string, Post[]>()
    for (const p of posts) {
      const when = p.scheduled_for ?? p.posted_at
      if (!when) continue
      const k = `${p.generation_id ?? p.media_path ?? p.id}|${when}`
      m.set(k, [...(m.get(k) ?? []), p])
    }
    const out: Group[] = []
    let i = 0
    for (const [key, ps] of m) {
      const when = new Date(ps[0].scheduled_for ?? ps[0].posted_at!)
      const g = gens.find((x) => x.id === ps[0].generation_id)
      const pending = ps.filter((p) => p.status !== 'posted')
      const waitingFor = pending.filter((p) => p.status !== 'failed' && !connOf(p.platform)).map((p) => p.platform)
      const status: Status = ps.some((p) => p.status === 'failed') ? 'failed'
        : pending.length === 0 ? 'posted'
          : waitingFor.length ? 'wait' : 'sched'
      const views = ps.reduce<number | null>((a, p) => (typeof p.views === 'number' ? (a ?? 0) + p.views : a), null)
      const yt = ps.find((p) => p.title)?.title
      out.push({
        key, when, posts: ps, status, waitingFor, views, tintIdx: i++,
        genId: ps[0].generation_id,
        title: g ? genTitle(g) : (yt || ps[0].caption || 'Your video'),
      })
    }
    return out.sort((a, b) => +a.when - +b.when)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts, gens, conns])

  const byDay = useMemo(() => {
    const m = new Map<string, Group[]>()
    for (const g of groups) { const k = ymd(g.when); m.set(k, [...(m.get(k) ?? []), g]) }
    return m
  }, [groups])

  const today = new Date()
  const todayKey = ymd(today)

  // Selected post: the next one going out by default, like the board.
  const nextUp = groups.find((g) => g.status !== 'posted' && +g.when >= +new Date(today.getFullYear(), today.getMonth(), today.getDate()))
  const selKey = sel === undefined ? nextUp?.key ?? null : sel
  const selected = groups.find((g) => g.key === selKey) ?? null

  // Banner: videos waiting on a platform that isn't connected yet.
  const waitingGroups = groups.filter((g) => g.status === 'wait')
  const waitPlatforms = [...new Set(waitingGroups.flatMap((g) => g.waitingFor))]
  const waitPlat = waitPlatforms[0]
  const waitN = waitingGroups.length
  const waitWhere = waitPlatforms.map(nameOf).join(' and ')
  // "Connect TikTok and YouTube": every platform she makes for that isn't connected.
  const unconnected = [...new Set([...waitPlatforms, ...platforms.filter((p) => !connOf(p))])].map(nameOf).join(' and ')

  // Ready to post: finished videos with no post yet. Only from a lookup that ran.
  const postedGens = new Set(posts.map((p) => p.generation_id).filter(Boolean))
  const ready = gens.filter((g) => finished.has(g.id) && !postedGens.has(g.id))
  const toFilm = finishedComplete ? gens.filter((g) => !finished.has(g.id) && !postedGens.has(g.id)).length : 0

  // Month grid: whole weeks, the neighbouring months' days dimmed.
  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const cells = useMemo(() => {
    const first = startOfWeek(monthStart)
    const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0)
    const end = addDays(last, 6 - last.getDay())
    const out: Date[] = []
    for (let d = first; d <= end; d = addDays(d, 1)) out.push(d)
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor.getFullYear(), cursor.getMonth()])
  const weekStart = startOfWeek(cursor)
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const weekEnd = week[6]

  const inMonth = groups.filter((g) => g.when.getFullYear() === cursor.getFullYear() && g.when.getMonth() === cursor.getMonth())
  const outN = inMonth.filter((g) => g.status === 'posted').length
  const heading = view === 'month'
    ? cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : `${MONTHS[weekStart.getMonth()]} ${weekStart.getDate()} – ${weekEnd.getMonth() !== weekStart.getMonth() ? MONTHS[weekEnd.getMonth()] + ' ' : ''}${weekEnd.getDate()}`
  const sub = `${inMonth.length} ${inMonth.length === 1 ? 'post' : 'posts'} this month · ${outN} already out`

  const step = (dir: number) => setCursor(view === 'month'
    ? new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1)
    : addDays(cursor, 7 * dir))
  const goToday = () => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), d.getDate())) }

  const chipTime = (g: Group) => g.status === 'posted'
    ? `✓ ${g.views !== null ? `${compact(g.views)} views` : 'Posted'}`
    : g.status === 'failed' ? "Didn't post" : clock(g.when)
  const chipPlat = (g: Group) => {
    const names = g.posts.map((p) => nameOf(p.platform))
    if (g.status === 'wait') return [...g.posts.filter((p) => !g.waitingFor.includes(p.platform)).map((p) => nameOf(p.platform)), ...g.waitingFor.map((p) => `${nameOf(p)} waiting`)].join(' · ')
    return names.join(' · ')
  }

  const openGroup = (g: Group) => { setSel(g.key); setSheetOpen(true) }

  /* ─── pieces ─── */

  const banner = waitN > 0 && waitPlat && (
    <>
      <div className="hidden items-center gap-[14px] rounded-[14px] border border-[rgba(255,179,71,0.22)] bg-[rgba(255,179,71,0.07)] px-4 py-3 md:flex">
        <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[rgba(255,179,71,0.14)] text-amber">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 3v10.5a3.5 3.5 0 1 1-3.5-3.5M15 3c.5 2.5 2.3 4 5 4" /></svg>
        </span>
        <span className="flex-grow text-[14px] leading-[1.45]">
          <b>{waitN} {waitN === 1 ? 'video is' : 'videos are'} waiting to go to {waitWhere}.</b>{' '}
          <span className="text-sand-muted">Connect {unconnected} and every video posts everywhere by itself.</span>
        </span>
        {POSTING_LIVE ? (
          <button type="button" onClick={() => connect(waitPlat)} disabled={connBusy !== null} className="cal-btn shrink-0 rounded-[10px] bg-cream px-[14px] py-[9px] text-[13.5px] font-bold text-ink disabled:opacity-60">
            {connBusy === waitPlat ? <Loader2 className="h-4 w-4 animate-spin" /> : `Connect ${nameOf(waitPlat)}`}
          </button>
        ) : (
          <Link to="/settings" className="cal-btn shrink-0 rounded-[10px] bg-cream px-[14px] py-[9px] text-[13.5px] font-bold text-ink no-underline">Connect {nameOf(waitPlat)}</Link>
        )}
        <Link to="/settings" className="shrink-0 text-[13px] text-sand-muted underline">All accounts</Link>
      </div>
      <Link to="/settings" onClick={(e) => { if (POSTING_LIVE) { e.preventDefault(); void connect(waitPlat) } }}
        className="mx-4 mt-[14px] flex items-center gap-[10px] rounded-[13px] border border-[rgba(255,179,71,0.22)] bg-[rgba(255,179,71,0.08)] px-[13px] py-[11px] text-cream no-underline md:hidden">
        <span className="flex-grow text-[13px] leading-[1.4]"><b>{waitN} {waitN === 1 ? 'video' : 'videos'} waiting for {waitWhere}</b><br /><span className="text-sand-muted">Connect it and it posts by itself</span></span>
        <span className="shrink-0 rounded-[9px] bg-cream px-[11px] py-[7px] text-[12.5px] font-bold text-ink">Connect</span>
      </Link>
    </>
  )

  const panel = (g: Group) => {
    const st = ST[g.status]
    const out = g.posts.find((p) => p.status === 'posted')
    const fin = g.genId ? finished.get(g.genId) : undefined
    const editTo = fin?.editProjectId ? `/edit/${fin.editProjectId}/review` : g.genId ? `/result/${g.genId}` : null
    const caption = g.posts.find((p) => p.caption)?.caption
    const when = `${MONTHS[g.when.getMonth()]} ${g.when.getDate()}, ${clock(g.when)}${g.status === 'posted' && g.views !== null ? ` · ${g.views.toLocaleString()} views` : ''}`
    const rowFor = (plat: string) => {
      const p = g.posts.find((x) => x.platform === plat)
      if (!p) return { s: 'Off', c: '#8D8475', p: null }
      if (p.status === 'posted') return { s: 'Posted ✓', c: '#8FEDE3', p }
      if (p.status === 'failed') return { s: p.error || "Didn't post", c: '#FF8FA4', p }
      if (p.status === 'posting') return { s: 'Posting…', c: '#FF8FA4', p }
      if (!connOf(plat)) return { s: 'Waiting, not connected', c: '#FFCB85', p }
      return { s: p.status === 'outstand_queued' ? `Queued with ${nameOf(plat)}` : 'Scheduled', c: '#FF8FA4', p }
    }
    const shown = [...new Set([...g.posts.map((p) => p.platform), ...platforms])]
    return (
      <section data-testid="selected-post" className="ob-pop flex flex-col gap-3 rounded-[18px] border border-[rgba(255,91,123,0.3)] bg-[#131318] p-4 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)]">
        <div className="flex items-center justify-between">
          <span className="rounded-full px-[9px] py-[3px] text-[12px] font-bold tracking-[0.05em]" style={{ background: st.c + '22', color: st.c }}>
            {g.status === 'wait' ? `WAITING FOR ${g.waitingFor.map((p) => nameOf(p).toUpperCase()).join(' AND ')}` : st.label}
          </span>
          <button type="button" onClick={() => { setSel(null); setSheetOpen(false) }} aria-label="Close" className="cal-btn -mr-3 flex h-11 w-11 items-center justify-center text-[18px] text-label">×</button>
        </div>
        <div className="flex gap-3">
          <span className="h-[110px] w-16 shrink-0 rounded-[10px]" style={{ background: tint(g.tintIdx) }} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[15px] font-semibold leading-[1.35]">{g.title}</span>
            <span className="text-[12.5px] text-sand-muted">{when}</span>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          {shown.map((plat) => {
            const r = rowFor(plat)
            return (
              <span key={plat} className="flex items-center justify-between gap-2 rounded-[9px] bg-ink px-[10px] py-2 text-[13px]">
                {PLATFORM_NAME[plat] ?? cap(plat)}
                <span className="min-w-0 truncate text-right text-[12px]" style={{ color: r.c }}>{r.s}</span>
              </span>
            )
          })}
        </div>
        {caption && (
          <span className="rounded-[9px] bg-ink px-[11px] py-[9px] text-[12.5px] leading-[1.45] text-sand-soft">
            <span className="mb-[3px] block text-[12px] text-label">Caption, written in your voice</span>{caption}
          </span>
        )}
        <div className="flex gap-2">
          {g.status === 'posted' && out ? (
            <button type="button" onClick={() => setInspect(out)} className="cal-btn flex-grow rounded-[10px] bg-cream p-[10px] text-center text-[13.5px] font-bold text-ink">See how it did</button>
          ) : editTo ? (
            <Link to={editTo} className="cal-btn flex-grow rounded-[10px] bg-cream p-[10px] text-center text-[13.5px] font-bold text-ink no-underline">Edit post</Link>
          ) : null}
        </div>
        {g.status !== 'posted' && (
          <div className="flex flex-col gap-1 text-[12px] text-label">
            {g.posts.filter((p) => p.status !== 'posted').map((p) => (
              <span key={p.id} className="flex flex-wrap items-center gap-x-3">
                <span className="min-w-[72px] text-sand-muted">{nameOf(p.platform)}</span>
                {POSTING_LIVE && connOf(p.platform) && (p.status === 'scheduled' || p.status === 'failed') && (
                  <button type="button" onClick={() => postNow(p.id)} disabled={publishingId !== null} className="cal-btn bg-transparent underline disabled:opacity-60">
                    {publishingId === p.id ? 'Posting…' : p.status === 'failed' ? 'Retry' : 'Post now'}
                  </button>
                )}
                {p.status !== 'failed' && (
                  <button type="button" onClick={async () => { await markScheduledPosted(p.id); refresh() }} className="cal-btn bg-transparent underline">Mark as posted</button>
                )}
                <button type="button" onClick={async () => { await deletePost(p.id); setSel(undefined); refresh() }} className="cal-btn bg-transparent underline">Remove</button>
              </span>
            ))}
          </div>
        )}
      </section>
    )
  }

  const readyCard = (mobile: boolean) => (
    <section className={cn('flex flex-col', mobile ? 'mx-4 mt-[22px] gap-2' : 'pin d4 gap-[10px] rounded-[18px] border border-white/[0.07] bg-[#111115] p-4')}>
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 text-[15px] font-bold">Ready to post</h2>
        <span className="text-[12px] text-label">{mobile ? `${ready.length} edited` : 'edited, not scheduled yet'}</span>
      </div>
      {ready.map((g, i) => (
        <div key={g.id} className={cn('flex items-center gap-[10px] rounded-[12px] p-[9px]', mobile ? 'bg-[#111115]' : 'ob-lift border border-white/[0.06] bg-ink')}>
          <span className={cn('shrink-0 rounded-[7px]', mobile ? 'h-12 w-[30px]' : 'h-[52px] w-8')} style={{ background: tint(i + 3) }} />
          <span className={cn('min-w-0 flex-grow font-semibold leading-[1.3]', mobile ? 'text-[13.5px]' : 'text-[13px]')}>{genTitle(g)}</span>
          <button type="button" onClick={() => setComposeFor({ day: new Date(), genId: g.id })} className="cal-btn min-h-11 shrink-0 rounded-[8px] bg-cream px-[10px] text-[12px] font-bold text-ink md:min-h-0 md:py-[7px]">Schedule</button>
        </div>
      ))}
      {ready.length === 0 && !loading && <span className="ob-pop text-[13px] text-teal-soft">All scheduled. Film the next one?</span>}
      {toFilm > 0 && <Link to="/history" className="text-[12.5px] text-label underline">+ {toFilm} {toFilm === 1 ? 'script' : 'scripts'} still to film</Link>}
    </section>
  )

  const errorOrLoading = loading ? (
    <div className="inline-flex items-center gap-2 text-[13px] text-sand-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
  ) : loadError ? (
    <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(255,91,123,0.3)] bg-[#131318] px-4 py-3 text-[14px]">
      <span>Couldn't load your schedule. <span className="text-sand-muted">Check your connection and try again.</span></span>
      <button type="button" onClick={load} className="cal-btn min-h-11 shrink-0 rounded-[10px] bg-cream px-[14px] text-[13.5px] font-bold text-ink">Retry</button>
    </div>
  ) : null

  // Phone: two weeks from the start of the selected day's week.
  const stripStart = startOfWeek(mDay)
  const strip = Array.from({ length: 14 }, (_, i) => addDays(stripStart, i))
  const mGroups = byDay.get(ymd(mDay)) ?? []
  const mLabel = `${MONTHS[mDay.getMonth()].toUpperCase()} ${mDay.getDate()}${ymd(mDay) === todayKey ? ' · TODAY' : ''}`

  return (
    <div className="page-glow relative min-h-[100dvh] overflow-clip leading-[normal] text-cream">
      {/* ─── Phone (MCalendar) ─── */}
      <div className="pb-7 md:hidden">
        <header className="pin d1 flex items-center justify-between px-5 pt-[10px]">
          <h1 className="m-0 text-[28px] font-bold tracking-[-0.03em]">Calendar</h1>
          <span className="text-[13.5px] font-semibold text-sand-muted">{mDay.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
        </header>
        {banner}
        {connMsg && <p className="mx-4 mt-2 text-[12px] text-sand">{connMsg}</p>}
        <div className="pin d3 mx-3 mt-4 grid grid-cols-7 gap-1">
          {strip.map((d) => {
            const k = ymd(d); const on = k === ymd(mDay); const isT = k === todayKey
            const first = byDay.get(k)?.[0]
            const other = d.getMonth() !== mDay.getMonth()
            return (
              <button key={k} type="button" onClick={() => setMDay(d)} aria-pressed={on} aria-label={d.toDateString()}
                className="cal-btn flex flex-col items-center gap-[3px] rounded-[12px] border pb-2 pt-[7px]"
                style={{
                  background: on ? '#F6F1E9' : isT ? 'rgba(255,179,71,0.08)' : '#111115',
                  color: on ? '#07070A' : other ? '#6E675C' : '#F6F1E9',
                  borderColor: isT && !on ? 'rgba(255,179,71,0.4)' : 'transparent',
                }}>
                <span className="text-[12px] font-bold tracking-[0.06em] opacity-65">{DOWS[d.getDay()][0]}</span>
                <span className="text-[16px] font-bold">{d.getDate()}</span>
                <span className="h-[5px] w-[5px] rounded-[9px]" style={{ background: first ? ST[first.status].c : 'transparent' }} />
              </button>
            )
          })}
        </div>
        <section className="pin d4 mx-4 mt-[18px] flex flex-col gap-2">
          <span className="text-[12px] font-bold tracking-[0.08em] text-label">{mLabel}</span>
          {errorOrLoading}
          {mGroups.map((g) => (
            <button key={g.key} type="button" onClick={() => openGroup(g)} className="cal-btn ob-pop flex gap-3 rounded-[14px] border border-white/[0.07] bg-[#111115] p-[10px] text-left text-cream" style={{ borderLeft: `3px solid ${ST[g.status].c}` }}>
              <span className="h-20 w-12 shrink-0 rounded-[9px]" style={{ background: tint(g.tintIdx) }} />
              <span className="flex min-w-0 flex-grow flex-col gap-1">
                <span className="text-[12px] font-bold tracking-[0.05em]" style={{ color: ST[g.status].c }}>{ST[g.status].label} · {clock(g.when)}</span>
                <span className="text-[14.5px] font-semibold leading-[1.35]">{g.title}</span>
                <span className="text-[12px] text-label">{chipPlat(g)}{g.status === 'posted' && g.views !== null ? ` · ${compact(g.views)} views` : ''}</span>
              </span>
            </button>
          ))}
          {!loading && !loadError && mGroups.length === 0 && (
            <div className="ob-pop flex items-center justify-between gap-[10px] rounded-[14px] border border-dashed border-[rgba(101,229,216,0.35)] p-[14px]">
              <span className="text-[13.5px] leading-[1.4]">Nothing planned.</span>
              <button type="button" onClick={() => setComposeFor({ day: mDay })} className="cal-btn min-h-11 shrink-0 rounded-[9px] bg-teal px-3 text-[12.5px] font-bold text-ink">Schedule</button>
            </div>
          )}
        </section>
        {readyCard(true)}
      </div>

      {/* ─── iPad / desktop (Calendar board) ─── */}
      <div className="relative hidden justify-center px-8 py-12 md:flex xl:px-14">
        <div className="ob-aur ob-drift1 left-[-120px] top-[-160px] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(255,91,123,0.15),rgba(255,91,123,0)_65%)]" aria-hidden="true" />
        <div className="ob-aur ob-drift2 right-[-140px] top-[300px] h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(101,229,216,0.09),rgba(101,229,216,0)_65%)]" aria-hidden="true" />
        <div className="relative z-[1] flex w-full max-w-[1120px] flex-col gap-[18px]">
          <div className="pin d1 flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <h1 className="m-0 text-[34px] font-bold tracking-[-0.03em]">Calendar</h1>
              <p className="m-0 text-[15px] text-sand-muted">When each finished video goes out, and where.</p>
            </div>
            <div className="flex items-center gap-[10px]">
              <div className="flex gap-[3px] rounded-[10px] border border-white/[0.06] bg-[#131318] p-[3px]" role="radiogroup" aria-label="View">
                {(['month', 'week'] as const).map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
                    className={cn('cal-btn rounded-[8px] px-[14px] py-2 text-[13.5px] font-semibold', view === v ? 'bg-cream text-ink' : 'bg-transparent text-sand-muted')}>
                    {v === 'month' ? 'Month' : 'Week'}
                  </button>
                ))}
              </div>
              <Link to="/app" className="ob-cta ob-gbtn cal-btn rounded-[11px] px-[18px] py-[11px] text-[14px] font-bold text-ink no-underline">+ New video</Link>
            </div>
          </div>

          {banner && <div className="pin d2">{banner}</div>}
          {connMsg && <p className="m-0 text-[13px] text-sand">{connMsg}</p>}
          {errorOrLoading}

          <div className="flex flex-col gap-[22px] xl:flex-row xl:items-start">
            <section className="pin d3 flex min-w-0 flex-grow flex-col gap-3 rounded-[18px] border border-white/[0.07] bg-[#111115] p-[18px]">
              <div className="flex items-center justify-between">
                <div className="flex items-baseline gap-3">
                  <span className="text-[20px] font-bold">{heading}</span>
                  <span className="text-[13px] text-label">{sub}</span>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" aria-label="Previous" onClick={() => step(-1)} className="cal-btn h-[34px] w-[34px] rounded-[9px] border border-white/10 bg-transparent text-cream">‹</button>
                  <button type="button" onClick={goToday} className="cal-btn h-[34px] rounded-[9px] border border-white/10 bg-transparent px-3 text-[13px] text-cream">Today</button>
                  <button type="button" aria-label="Next" onClick={() => step(1)} className="cal-btn h-[34px] w-[34px] rounded-[9px] border border-white/10 bg-transparent text-cream">›</button>
                </div>
              </div>

              {view === 'month' ? (
                <div className="ob-pop flex flex-col gap-1.5">
                  <div className="grid grid-cols-7 gap-1.5 text-center text-[12px] font-bold tracking-[0.08em] text-stone-dim">
                    {DOWS.map((d) => <span key={d}>{d}</span>)}
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {cells.map((d) => {
                      const k = ymd(d); const isT = k === todayKey; const cur = d.getMonth() === cursor.getMonth()
                      const dayGroups = byDay.get(k) ?? []
                      return (
                        <div key={k} onClick={() => setComposeFor({ day: d })}
                          className="flex min-h-[112px] min-w-0 cursor-pointer flex-col gap-[5px] rounded-[11px] border p-[7px]"
                          style={{ background: isT ? 'rgba(255,179,71,0.07)' : '#0E0E12', borderColor: isT ? 'rgba(255,179,71,0.4)' : 'rgba(255,255,255,0.05)', opacity: cur ? 1 : 0.55 }}>
                          <span className="flex items-center justify-between text-[12px] font-semibold" style={{ color: isT ? '#FFB347' : cur ? '#D8CFC2' : '#6E675C' }}>
                            <button type="button" onClick={(e) => { e.stopPropagation(); setComposeFor({ day: d }) }} aria-label={`Schedule a post on ${d.toDateString()}`} className="cal-btn bg-transparent p-0 font-semibold" style={{ color: 'inherit' }}>{d.getDate()}</button>
                            {isT && <span className="text-[12px] font-bold tracking-[0.06em] text-amber">TODAY</span>}
                          </span>
                          {dayGroups.map((g) => {
                            const c = ST[g.status].c; const on = g.key === selKey
                            return (
                              <button key={g.key} type="button" onClick={(e) => { e.stopPropagation(); openGroup(g) }}
                                className="cal-btn flex min-w-0 flex-col gap-0.5 rounded-[7px] border px-[7px] py-[5px] text-left text-cream"
                                style={{ borderColor: on ? c : 'rgba(255,255,255,0.06)', borderLeft: `3px solid ${c}`, background: on ? c + '1F' : '#07070A' }}>
                                <span className="truncate text-[12px] font-bold" style={{ color: c }}>{chipTime(g)}</span>
                                <span className="line-clamp-2 text-[12px] leading-[1.25]">{g.title}</span>
                              </button>
                            )
                          })}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="ob-pop grid grid-cols-7 gap-2">
                  {week.map((d) => {
                    const k = ymd(d); const isT = k === todayKey
                    return (
                      <div key={k} className="flex min-h-[560px] min-w-0 flex-col gap-2 rounded-[12px] border px-2 py-[10px]"
                        style={{ background: isT ? 'rgba(255,179,71,0.06)' : '#0E0E12', borderColor: isT ? 'rgba(255,179,71,0.4)' : 'rgba(255,255,255,0.05)' }}>
                        <button type="button" onClick={() => setComposeFor({ day: d })} aria-label={`Schedule a post on ${d.toDateString()}`} className="cal-btn flex flex-col items-center gap-0.5 border-b border-white/[0.06] bg-transparent pb-2">
                          <span className="text-[12px] font-bold tracking-[0.08em] text-stone-dim">{DOWS[d.getDay()]}</span>
                          <span className="text-[20px] font-bold" style={{ color: isT ? '#FFB347' : '#F6F1E9' }}>{d.getDate()}</span>
                        </button>
                        {(byDay.get(k) ?? []).map((g) => {
                          const c = ST[g.status].c; const on = g.key === selKey
                          return (
                            <button key={g.key} type="button" onClick={() => openGroup(g)} className="cal-btn overflow-hidden rounded-[10px] border p-0 text-left text-cream"
                              style={{ borderColor: on ? c : 'rgba(255,255,255,0.06)', background: on ? c + '1F' : '#07070A' }}>
                              <span className="block h-24" style={{ background: tint(g.tintIdx) }} />
                              <span className="flex flex-col gap-[3px] px-2 py-[7px]">
                                <span className="text-[12px] font-bold" style={{ color: c }}>{chipTime(g)}</span>
                                <span className="text-[12px] leading-[1.3]">{g.title}</span>
                                <span className="text-[12px] text-label">{chipPlat(g)}</span>
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="flex flex-wrap gap-4 text-[12px] text-label">
                <span><span className="mr-[5px] inline-block h-2 w-2 rounded-full bg-teal" />Posted</span>
                <span><span className="mr-[5px] inline-block h-2 w-2 rounded-full bg-coral" />Scheduled</span>
                <span><span className="mr-[5px] inline-block h-2 w-2 rounded-full bg-amber" />Waiting for you to connect</span>
              </div>
            </section>

            <aside className="grid shrink-0 grid-cols-1 items-start gap-[14px] md:grid-cols-2 xl:flex xl:w-[300px] xl:flex-col">
              {selected && panel(selected)}
              {readyCard(false)}
            </aside>
          </div>
        </div>
      </div>

      {/* Phone: the selected post as a bottom sheet. */}
      {selected && sheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-ink/80 md:hidden" onClick={() => setSheetOpen(false)}>
          <div className="max-h-[88dvh] w-full overflow-y-auto rounded-t-[22px] bg-[#0E0E12] p-3 pb-[max(12px,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Post">
            {panel(selected)}
          </div>
        </div>
      )}

      {inspect && <PostInsightsPanel post={inspect} onClose={() => setInspect(null)} />}
      {composeFor && (
        <ScheduleModal
          finished={finished}
          finishedComplete={finishedComplete}
          day={composeFor.day}
          initialGenId={composeFor.genId}
          gens={gens}
          platforms={platforms}
          connected={conns.filter((c) => c.status === 'connected').map((c) => c.platform)}
          onClose={() => setComposeFor(null)}
          onScheduled={() => { setComposeFor(null); setSel(undefined); refresh() }}
        />
      )}
    </div>
  )
}

/* ─── Schedule modal ─────────────────────────────────────────────────── */

function ScheduleModal({ day, initialGenId, gens, finished, finishedComplete, platforms, connected, onClose, onScheduled }: {
  day: Date
  /** Preselects a video (from "Ready to post"). */
  initialGenId?: string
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
  const [genId, setGenId] = useState<string>(initialGenId ?? gens[0]?.id ?? '')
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
