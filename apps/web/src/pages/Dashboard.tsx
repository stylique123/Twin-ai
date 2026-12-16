// Home (/dashboard), built from the Home board (>=768) and MHome (<768).
// Real data only: every number and line comes from the creator's own scripts,
// posts and connections. Pieces the app has no data for are left out (see the
// Part 3a PR's backend list) rather than filled with an example.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, Check, ChevronDown, Trophy, Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import {
  claimQualifier, getDashboardStats, getReferralCode, inviteLink, getBrandStats, listBrandVoices, listConnections, listGenerations, listPosts,
  recordPostStats, validateClaim, resolveFinishedOutputsResult,
  type BrandStats, type DashboardStats, type FinishedOutput, type OutcomeClaim, type PlatformConnection, type Post,
} from '../lib/api'
import type { BrandVoice, Generation } from '../lib/types'
import { draftTitle, estimateDurationSec } from '@twinai/shared'
import { AddYourProductCard } from '../components/AddYourProductCard'
import { OutcomeHistory } from '../components/OutcomeHistory'
import { OPEN_SHELL_MENU } from '../components/AppShell'
import { cn } from '../lib/cn'
import { supabase } from '../lib/supabase'
import { loadMemoryView } from '../lib/herMemoryScreen'
import { videoWord, pipelineCounts, renewLabel, type VideoWord } from '../lib/homeVideos'
import { videosFromCredits } from '../lib/brand'
import { qrSvg } from '../components/FilmOnPhone'
import '../styles/onboarding.css'
import '../styles/app.css'

// Stale-while-revalidate cache (module-scoped, survives route changes) so hopping
// back to Home is INSTANT — it renders last data immediately and refetches in the
// background instead of blanking and re-hitting every endpoint on each visit.
let DASH_CACHE: { stats: DashboardStats | null; gens: Generation[]; posts: Post[]; voices: BrandVoice[] } | null = null

/** Spoken length of a script, from its own lines (the teleprompter's estimate). */
function runtimeSec(g: Generation): number {
  const lines = g.blueprint?.script ?? []
  return Math.round(lines.reduce((t, b) => t + estimateDurationSec(b.line || null), 0))
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const lengthLabel = (s: number) => (s < 60 ? `${s}-second video` : `${mmss(s)} video`)
function greeting(d = new Date()): string {
  const h = d.getHours()
  return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'
}

export default function Dashboard() {
  const { profile } = useAuth()
  const [stats, setStats] = useState<DashboardStats | null>(() => DASH_CACHE?.stats ?? null)
  const [gens, setGens] = useState<Generation[]>(() => DASH_CACHE?.gens ?? [])
  // OUTPUT-1: an editor-v2 render must count as finished, not as a draft.
  const [finished, setFinished] = useState<Map<string, FinishedOutput>>(new Map())
  // An empty `finished` is ambiguous on its own: did the lookup run?
  const [finishedComplete, setFinishedComplete] = useState(true)
  const [posts, setPosts] = useState<Post[]>(() => DASH_CACHE?.posts ?? [])
  const [voices, setVoices] = useState<BrandVoice[]>(() => DASH_CACHE?.voices ?? [])
  const [conns, setConns] = useState<PlatformConnection[] | null>(null)
  const [selectedBrand, setSelectedBrand] = useState('') // '' = all brands
  const [brandStats, setBrandStats] = useState<BrandStats | null>(null)
  const [loading, setLoading] = useState(() => !DASH_CACHE)
  const [error, setError] = useState(false)

  const credits = profile?.credits ?? 0

  // A failed load surfaces a real retry. With cached data present we refetch
  // SILENTLY; only a cold load shows the loading state.
  const load = () => {
    if (!DASH_CACHE) setLoading(true)
    setError(false)
    Promise.all([getDashboardStats(credits), listGenerations(), listPosts(), listBrandVoices().catch(() => [])])
      .then(([s, g, p, vs]) => {
        const readyVoices = (vs as BrandVoice[]).filter((v) => v.status === 'ready')
        setStats(s); setGens(g); setPosts(p); setVoices(readyVoices)
        resolveFinishedOutputsResult(g)
          .then((r) => { setFinished(r.outputs); setFinishedComplete(r.complete) })
          .catch(() => setFinishedComplete(false))
        DASH_CACHE = { stats: s, gens: g, posts: p, voices: readyVoices }
      })
      .catch(() => { if (!DASH_CACHE) setError(true) })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [credits])
  // Whether TikTok is connected decides the Posted line and the Connect card.
  // Fails soft to "unknown" (null), which shows neither claim.
  useEffect(() => { listConnections().then(setConns).catch(() => setConns(null)) }, [])

  // Agency view: scope the headline counts to one client brand.
  useEffect(() => {
    if (!selectedBrand) { setBrandStats(null); return }
    getBrandStats(selectedBrand).then(setBrandStats).catch(() => setBrandStats(null))
  }, [selectedBrand])

  const brand = voices.find((v) => v.is_default) ?? voices[0] ?? null
  const isAgency = profile?.plan === 'agency'
  const scoped = !!(selectedBrand && brandStats)
  // `undefined` means UNKNOWN: a failed readiness lookup makes every video look
  // unfinished, so the counts it feeds are withheld rather than shown wrong.
  const outputsKnown = scoped || (stats?.outputsComplete ?? true)
  const draftsVal = scoped ? brandStats!.drafts : (outputsKnown ? stats?.drafts : undefined)
  const readyVal = scoped ? brandStats!.ready : (outputsKnown ? stats?.ready : undefined)
  const publishedVal = scoped ? brandStats!.published : stats?.published
  const writtenVal = draftsVal !== undefined && readyVal !== undefined && publishedVal !== undefined ? draftsVal + readyVal + publishedVal : undefined
  const streak = postingStreak(posts)
  const formatInsight = useMemo(() => computeFormatInsight(posts, gens), [posts, gens])
  const topId = posts.reduce((best, p) => ((p.views ?? 0) > 0 && (p.views ?? 0) > (posts.find((x) => x.id === best)?.views ?? 0) ? p.id : best), '')

  // Greet with the ACTIVE BRAND VOICE handle first, then a set display name;
  // the email prefix only once voices have loaded, so it never flashes.
  const rawName = (brand?.handle ? `@${brand.handle}` : '')
    || (loading ? '' : (profile?.display_name?.trim() || profile?.email?.split('@')[0] || ''))
  const name = !rawName ? '' : rawName.startsWith('@') ? rawName : rawName.charAt(0).toUpperCase() + rawName.slice(1)
  const initial = (name.replace(/^@/, '')[0] ?? '').toUpperCase()

  const publishedIds = new Set(posts.filter((p) => p.status === 'posted' && p.generation_id).map((p) => p.generation_id))
  const wkWritten = gens.filter((g) => +new Date(g.created_at) > Date.now() - 7 * 24 * 3600 * 1000).length
  // Each video says ONE of four words. Only claimed when the readiness lookup
  // actually ran; a failed lookup withholds the counts it feeds.
  const words = new Map<string, VideoWord>(gens.map((g) => [g.id, videoWord(g, finished, publishedIds, finishedComplete)]))
  const counts = pipelineCounts([...words.values()])
  // Ready to film = written, not recorded. The next one is the newest.
  const toFilm = finishedComplete ? gens.filter((g) => words.get(g.id) === 'Not recorded' && (g.blueprint?.script?.length ?? 0) > 0) : []
  const next = toFilm[0] ?? null
  const tiktok = conns === null ? null : conns.some((c) => c.platform === 'tiktok' && c.status !== 'revoked' && c.status !== 'error')
  const left = videosFromCredits(credits)
  const knownCounts = finishedComplete

  return (
    <main className="page-glow relative min-h-[100dvh] overflow-clip leading-[normal] text-cream">
      <div className="ob-aur ob-drift1 left-[-120px] top-[-160px] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(255,91,123,0.16),rgba(255,91,123,0)_65%)] [animation-duration:16s]" aria-hidden="true" />
      <div className="ob-aur ob-drift2 right-[-140px] top-[240px] hidden h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(101,229,216,0.10),rgba(101,229,216,0)_65%)] [animation-duration:20s] md:block" aria-hidden="true" />

      {/* ONE Home for phone, iPad and laptop: one column on the phone, the numbers across the top and two columns from 1024. */}
      <div className="relative mx-auto flex w-full max-w-[1192px] flex-col gap-5 px-5 pb-10 pt-[max(12px,env(safe-area-inset-top))] md:gap-7 md:px-8 md:py-12 lg:px-10 xl:px-16">
        <header className="pin d1 flex items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="m-0 text-[26px] font-bold tracking-[-0.03em] md:text-[36px]">{greeting()}{name && <>, <span className="ob-grad">{name}</span></>}</h1>
            <p className="m-0 hidden text-[15px] text-sand-muted md:block">{loading ? '' : gens.length === 0 ? 'Make your first script, and it will wait for you here.' : next ? `${toFilm.length} ${toFilm.length === 1 ? 'script is' : 'scripts are'} ready to film.` : 'Nothing waiting to film.'}</p>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/app" className="ob-lift hidden shrink-0 rounded-[10px] bg-cream px-[18px] py-[11px] text-[14px] font-semibold text-ink no-underline md:inline-block">New video</Link>
            <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_SHELL_MENU))} aria-label="Open menu"
              className="-my-1 -mr-1 flex h-11 w-11 items-center justify-center border-0 bg-transparent p-0 md:hidden">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[linear-gradient(135deg,#FFB347,#FF5B7B)] text-[14px] font-extrabold text-ink">{initial}</span>
            </button>
          </div>
        </header>
        {error && !loading && <LoadError onRetry={load} />}
        <div className="empty:hidden"><AddYourProductCard voiceId={brand?.id ?? null} /></div>
        {isAgency && voices.length > 1 && <BrandFilter voices={voices} selectedBrand={selectedBrand} setSelectedBrand={setSelectedBrand} />}

        <section aria-label="Your videos so far" data-testid="home-counts" className="pin d2 grid grid-cols-2 overflow-hidden rounded-[18px] border border-white/[0.1] bg-[#13131A] md:grid-cols-4">
          {([
            ['Written', scoped ? writtenVal : counts.written, wkWritten > 0 ? `+${wkWritten} this week` : ''],
            ['Filmed', knownCounts ? counts.filmed : undefined, ''],
            ['Edited', scoped ? readyVal : knownCounts ? counts.edited : undefined, ''],
            ['Posted', scoped ? publishedVal : counts.posted, tiktok === null ? '' : tiktok ? 'TikTok connected' : ''],
          ] as ReadonlyArray<readonly [string, number | undefined, string]>).map(([label, n, sub], i) => (
            <div key={label} data-testid={`count-${label.toLowerCase()}`} className={cn('flex flex-col gap-[6px] px-[20px] py-4 md:py-5', i % 2 === 0 && 'border-r border-white/[0.06]', i < 2 && 'border-b border-white/[0.06] md:border-b-0', i === 1 && 'md:border-r')}>
              <span className="text-[13px] text-sand-muted">{label}</span>
              <span className="text-[28px] font-bold tracking-[-0.02em] md:text-[30px]">{loading ? '…' : n ?? '…'}</span>
              {sub && <span className="text-[12.5px] text-label">{sub}</span>}
            </div>
          ))}
        </section>

        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">
          <div className="flex min-w-0 flex-grow flex-col gap-5 lg:basis-0">
            {loading ? <Spinner /> : next ? (
              <div className="pin d3 relative overflow-hidden rounded-[20px] p-[1.5px]">
                <Spinner6 size={1200} />
                <section aria-label="Record this next" data-testid="record-next" className="relative flex flex-col gap-3 rounded-[18.5px] bg-[#131318] p-[18px] md:p-7">
                  <span className="text-[12px] font-bold tracking-[.08em] text-amber">RECORD THIS NEXT</span>
                  <p className="m-0 text-[20px] font-semibold leading-[1.28] tracking-[-0.015em] md:text-[26px]">{draftTitle(next.blueprint)}</p>
                  <div className="flex flex-wrap gap-2">
                    {[lengthLabel(runtimeSec(next)), `${next.blueprint.script.length} scenes`].map((c) => (
                      <span key={c} className="rounded-full bg-white/[0.05] px-[11px] py-[5px] text-[13px] text-sand-muted">{c}</span>
                    ))}
                  </div>
                  <div className="mt-[2px] flex flex-wrap items-center gap-3">
                    <Link to={`/record/${next.id}`} className="ob-cta ob-gbtn inline-flex min-h-11 items-center gap-2 rounded-[12px] px-[18px] py-[11px] text-[14.5px] font-bold text-ink no-underline">
                      <span className="app-recdot h-2 w-2 rounded-full bg-ink" />Record
                    </Link>
                    <Link to={`/result/${next.id}`} className="flex min-h-11 items-center text-[14px] font-semibold text-sand no-underline">Open script</Link>
                  </div>
                </section>
              </div>
            ) : gens.length === 0 ? <FirstScript /> : (
              <section aria-label="Nothing waiting to film" data-testid="nothing-to-film" className="flex flex-col items-start gap-3 rounded-[20px] border border-white/[0.1] bg-[#13131A] p-[18px] md:p-7">
                <span className="text-[12px] font-bold tracking-[.08em] text-teal">NOTHING WAITING TO FILM</span>
                <p className="m-0 text-[18px] font-semibold leading-[1.3] md:text-[22px]">Every script you wrote is recorded.</p>
                <Link to="/app" className="ob-cta ob-gbtn inline-flex min-h-11 items-center rounded-[12px] px-[18px] py-[11px] text-[14.5px] font-bold text-ink no-underline">Make a new video</Link>
              </section>
            )}

            <StoriesLeftCard voiceId={brand?.id ?? null} />

            {gens.length > 0 && (
              <section aria-label="Your videos" data-testid="video-list" className="pin d4 flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <h2 className="m-0 text-[17px] font-semibold">Your videos</h2>
                  <Link to="/history" className="text-[13.5px] text-sand-muted no-underline">See all {gens.length}</Link>
                </div>
                <div className="flex flex-col overflow-hidden rounded-[18px] border border-white/[0.1] bg-[#13131A]">
                  {gens.slice(0, 6).map((g, i) => {
                    const w = words.get(g.id) ?? 'Not recorded'
                    return (
                      <Link key={g.id} to={w === 'Not recorded' ? `/record/${g.id}` : `/result/${g.id}`} data-testid={`video-${g.id}`}
                        className={cn('app-row flex min-h-[60px] items-center gap-3 px-4 py-3 text-cream no-underline', i > 0 && 'border-t border-white/[0.06]')}>
                        <span className="min-w-0 flex-grow truncate text-[15px] font-semibold">{draftTitle(g.blueprint)}</span>
                        <span data-testid={`word-${g.id}`} className={cn('shrink-0 rounded-full px-[10px] py-[4px] text-[12.5px] font-semibold',
                          w === 'Posted' ? 'bg-teal/10 text-teal' : w === 'Edited' ? 'bg-[rgba(255,179,71,0.12)] text-amber' : w === 'Recorded' ? 'bg-white/[0.08] text-cream' : 'bg-white/[0.05] text-label')}>{w}</span>
                      </Link>
                    )
                  })}
                </div>
              </section>
            )}

            <Extras isAgency={false} voices={voices} selectedBrand={selectedBrand} setSelectedBrand={setSelectedBrand}
              formatInsight={formatInsight} posts={posts} topId={topId} streak={streak} />
          </div>

          <aside className="grid w-full shrink-0 gap-[14px] md:grid-cols-2 lg:flex lg:w-[340px] lg:flex-col">
            <VideosLeftCard left={left} />
            {tiktok === false && (
              <div className="ob-lift flex flex-col gap-[10px] rounded-[18px] border border-white/[0.1] bg-[#13131A] p-5">
                <span className="text-[15px] font-semibold">Connect TikTok</span>
                <span className="text-[13.5px] leading-[1.55] text-sand-muted">So finished videos go out on their own at the time you pick.</span>
                <Link to="/calendar" className="self-start rounded-[9px] border border-white/[0.12] px-[14px] py-2 text-[13px] font-semibold text-cream no-underline">Connect</Link>
              </div>
            )}
            <InviteCard />
          </aside>
        </div>
      </div>
    </main>
  )
}

/** Videos left, with the day the plan renews when there is one. */
function VideosLeftCard({ left }: { left: number }) {
  const [renews, setRenews] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void supabase.from('subscriptions').select('current_period_end').maybeSingle()
      .then(({ data }) => { if (alive) setRenews(renewLabel((data as { current_period_end?: string | null } | null)?.current_period_end)) })
      .then(undefined, () => {})
    return () => { alive = false }
  }, [])
  return (
    <section aria-label="Videos left" data-testid="videos-left" className="flex flex-col gap-1 rounded-[18px] border border-white/[0.1] bg-[#13131A] p-5">
      <span className="text-[13px] text-sand-muted">Videos left</span>
      <span className="text-[30px] font-bold tracking-[-0.02em]">{left}</span>
      <span className="text-[12.5px] text-label" data-testid="renews">{renews ?? 'A video is used only when Twin writes one.'}</span>
      <Link to="/billing" className="mt-1 self-start text-[13px] font-semibold text-coral-soft no-underline">Plans</Link>
    </section>
  )
}

/** "2 stories left": her unused stories are what scripts are made from. A tap opens the question that adds one. */
function StoriesLeftCard({ voiceId }: { voiceId: string | null }) {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (!voiceId) return
    let alive = true
    loadMemoryView(voiceId).then((v) => { if (alive) setLeft(v.memory.runningLow ? v.memory.unusedStories : null) }).catch(() => {})
    return () => { alive = false }
  }, [voiceId])
  if (left === null) return null
  return (
    <Link to="/brain/knows?ask=1" data-testid="stories-left" className="flex items-center gap-3 rounded-[18px] border border-[rgba(255,179,71,0.3)] bg-[rgba(255,179,71,0.07)] p-4 text-cream no-underline">
      <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
        <b className="text-[16px]">{left} {left === 1 ? 'story' : 'stories'} left</b>
        <span className="text-[13.5px] text-sand-muted">Tell Twin one more, so your next videos are still yours.</span>
      </span>
      <span className="shrink-0 text-[13px] font-bold text-amber">Add one</span>
    </Link>
  )
}

function Spinner() {
  return <div className="flex items-center justify-center py-14 text-stone"><Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" /></div>
}
function Spinner6({ size }: { size: number }) {
  return (
    <div aria-hidden="true" className="app-spin6 absolute left-1/2 top-1/2 bg-[conic-gradient(from_0deg,rgba(255,179,71,0),rgba(255,179,71,0.9),rgba(255,91,123,0.9),rgba(101,229,216,0.8),rgba(255,179,71,0)_40%)]"
      style={{ width: size, height: size, margin: `-${size / 2}px 0 0 -${size / 2}px` }} />
  )
}
function LoadError({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3 rounded-[14px] border border-coral/30 bg-coral/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between', className)}>
      <p className="m-0 text-[14px] text-cream">We couldn't load your home screen just now. Usually a brief connection hiccup.</p>
      <button type="button" onClick={onRetry} className="btn-board-light shrink-0 self-start !px-4 !py-2 !text-[13px] sm:self-auto">Try again</button>
    </div>
  )
}
/** No scripts yet: the Up next frame, pointing at Create. */
function FirstScript({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col items-start gap-3 rounded-[18px] border border-white/[0.07] bg-[#131318] p-[18px] md:px-8 md:py-[30px]', className)}>
      <span className="text-[12px] font-bold tracking-[.08em] text-amber">NOTHING TO FILM YET</span>
      <p className="m-0 text-[20px] font-semibold leading-[1.28] md:text-[28px]">Make your first script.</p>
      <Link to="/app" className="ob-cta ob-gbtn inline-flex min-h-11 items-center rounded-[12px] px-[18px] py-[11px] text-[14.5px] font-bold text-ink no-underline">New script</Link>
    </div>
  )
}
function BrandFilter({ voices, selectedBrand, setSelectedBrand }: { voices: BrandVoice[]; selectedBrand: string; setSelectedBrand: (v: string) => void }) {
  const chip = (on: boolean) => cn('min-h-11 rounded-full border px-[14px] py-[7px] text-[13px] md:min-h-0', on ? 'border-[rgba(255,91,123,0.6)] bg-[rgba(255,91,123,0.12)] text-cream' : 'border-white/10 bg-transparent text-sand-muted')
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[13px] text-label">View:</span>
      <button type="button" onClick={() => setSelectedBrand('')} className={chip(!selectedBrand)}>All brands</button>
      {voices.map((v) => <button key={v.id} type="button" onClick={() => setSelectedBrand(v.id)} className={chip(selectedBrand === v.id)}>@{v.handle}</button>)}
    </div>
  )
}

/** What Home did before the boards and the boards do not show: the agency
 *  filter (phone), the format insight and the publishing log, where views are
 *  entered. Kept, in board styling. */
function Extras({ isAgency, voices, selectedBrand, setSelectedBrand, formatInsight, posts, topId, streak }: {
  isAgency: boolean; voices: BrandVoice[]; selectedBrand: string; setSelectedBrand: (v: string) => void
  formatInsight: FormatInsight | null; posts: Post[]; topId: string; streak: number
}) {
  return (
    <>
      {isAgency && voices.length > 1 && <BrandFilter voices={voices} selectedBrand={selectedBrand} setSelectedBrand={setSelectedBrand} />}
      {formatInsight && (
        <div className="flex flex-col gap-2 rounded-[14px] border border-[rgba(101,229,216,0.2)] bg-[rgba(101,229,216,0.05)] p-5">
          <span className="text-[12px] font-bold tracking-[.12em] text-teal">WHAT'S WORKING FOR YOU</span>
          <p className="m-0 text-[14.5px] leading-[1.5] text-cream">
            Your <b>{formatInsight.format}</b> videos average <b>{formatInsight.avg.toLocaleString()}</b> views, <b className="text-teal">{formatInsight.multiple}×</b> your other formats.
          </p>
          {/* The qualification comes from the contract, so the same claim reads
              the same wherever it is shown, with its N. */}
          <p className="m-0 text-[12.5px] text-label">{claimQualifier(formatInsight.claim)}</p>
          <Link to="/gallery" className="self-start text-[13px] font-semibold text-teal-soft no-underline">Make another →</Link>
        </div>
      )}
      {posts.length > 0 && (
        <section aria-label="Posted" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 text-[17px] font-semibold">Posted</h2>
            {streak > 0 && <span className="text-[13px] text-amber">{streak}-day streak</span>}
          </div>
          <div className="flex flex-col gap-2">
            {posts.slice(0, 6).map((p, i) => <PostRow key={p.id} p={p} isTop={p.id === topId} seq={i + 1} />)}
          </div>
        </section>
      )}
    </>
  )
}

// Viral loop: the two-sided referral, as the Home board's invite card. "2"
// mirrors REFERRAL_REWARD_CREDITS (20 credits = 2 videos) on the edge fn.
function InviteCard() {
  const [code, setCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => { getReferralCode().then(setCode).catch(() => {}) }, [])
  const link = code ? inviteLink(window.location.origin, code) : ''
  const qr = useMemo(() => (link ? qrSvg(link) : ''), [link])
  const copy = async () => {
    if (!link) return
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* clipboard blocked */ }
  }
  return (
    <div id="invite" className="ob-lift flex flex-col gap-[10px] rounded-[18px] border border-white/[0.1] bg-[#13131A] p-5">
      <span className="flex items-center gap-[10px] text-[15px] font-semibold">
        <span className="app-bob flex h-[30px] w-[30px] items-center justify-center rounded-[9px] bg-[rgba(255,179,71,0.14)] text-amber">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="13" rx="2" /><path d="M12 8v13M3 12h18M12 8S10 3 7.5 4 9 8 12 8zM12 8s2-5 4.5-4S15 8 12 8z" /></svg>
        </span>Get 2 more free videos
      </span>
      <span className="text-[13.5px] leading-[1.55] text-sand-muted">Invite a creator. You both get 2 when they join.</span>
      {qr && <div data-testid="invite-qr" aria-label="Scan to join with your link" role="img" className="h-[112px] w-[112px] self-start rounded-[12px] bg-cream p-2 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />}
      <div className="flex gap-2">
        <span className="flex-grow rounded-[9px] border border-white/[0.08] bg-ink px-3 py-2 text-[13.5px] tracking-[0.08em]">{code ?? '········'}</span>
        <button type="button" onClick={copy} disabled={!code} className="btn-board-light !rounded-[9px] !px-[14px] !py-2 !text-[13px] !font-semibold disabled:opacity-50">
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    </div>
  )
}

// A logged post with self-reported performance. The creator enters how it did
// (views) until real platform numbers are pulled in via OAuth later; the top
// performer is badged so they can see which format actually won.
//
// EVERY SAVE IS APPENDED, not just written. This input has been collecting the
// only performance data the product has, and each save overwrote the last one —
// so "views at 24h" and "views at 30d", which is most of the signal, were being
// destroyed by the UI that gathered them. `recordPostStats` keeps the column as
// the cache the dashboard sorts on and adds the reading to §7b's log; the
// history below is that log, read back.
function PostRow({ p, isTop, seq }: { p: Post; isTop: boolean; seq: number }) {
  const [views, setViews] = useState(p.views != null ? String(p.views) : '')
  const [saved, setSaved] = useState(false)
  const [open, setOpen] = useState(false)
  // Bumped on each save so the history re-reads and the creator sees the
  // reading they just entered take its place in the series.
  const [rev, setRev] = useState(0)
  const save = async () => {
    const n = parseInt(views.replace(/[^0-9]/g, ''), 10)
    if (!Number.isFinite(n)) return
    await recordPostStats(p.id, n)
    setRev((r) => r + 1)
    setSaved(true); setTimeout(() => setSaved(false), 1200)
  }
  return (
    <div className={cn('rounded-xl border bg-white/[0.025] transition-colors', isTop ? 'border-amber/40' : 'border-white/[0.06] hover:border-white/[0.12]')}>
      <div className="flex items-center gap-3 p-3">
        <span className="w-14 shrink-0 font-heading text-xs capitalize text-teal">{p.platform}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-cream">{isTop && <Trophy className="mr-1 inline h-3.5 w-3.5 text-amber" />}{p.caption || 'Posted'}</span>
        <div className="flex shrink-0 items-center gap-1">
          <Eye className="h-3 w-3 text-stone" />
          <input
            value={views}
            onChange={(e) => setViews(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            inputMode="numeric"
            placeholder="views"
            aria-label={`Views for post ${seq}`}
            className="w-16 border-b border-white/10 bg-transparent text-right text-xs text-cream outline-none transition-colors placeholder:text-stone/50 focus:border-teal"
          />
          {saved && <Check className="h-3 w-3 text-teal" />}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={open ? 'Hide reading history' : 'Show reading history'}
            className="ml-1 rounded p-0.5 text-stone transition-colors hover:text-cream"
          >
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
          </button>
        </div>
      </div>
      {open && <OutcomeHistory key={rev} postId={p.id} />}
    </div>
  )
}

// Consecutive-day posting streak from logged posts (anchored to today or
// yesterday so a not-yet-posted-today streak still counts).
// Tie outcomes to choices: group the creator's self-reported post views by the
// FORMAT each post was built from (generation.blueprint.reference_read.format_label),
// and return the format that's outperforming — the "lean into X" learning signal.
// Returns null until there's real signal (≥2 formats, the winner has ≥2 posts, and
// it's meaningfully ahead) so it never shows noise.
//
// IT IS A CORRELATION, AND IT NOW SAYS SO. §7b's absolute rule is "never
// conclude 'this hook caused performance' from one successful video", and this
// panel shipped as a causal instruction — "Make more like it" — with the sample
// size computed and then dropped at render. A creator reading it had no way to
// tell three videos from thirty.
//
// So the claim is built through `validateClaim` rather than described as one:
// the n≥2 floor becomes a refusal instead of a convention, and
// `claimQualifier` supplies the wording, so this panel cannot drift from the
// gallery or an export that shows the same claim.
interface FormatInsight { format: string; avg: number; multiple: number; n: number; claim: OutcomeClaim }
function computeFormatInsight(posts: Post[], gens: Generation[]): FormatInsight | null {
  const fmtOf = new Map<string, string>()
  for (const g of gens) {
    const f = g.blueprint?.reference_read?.format_label?.trim()
    if (f) fmtOf.set(g.id, f)
  }
  const byFmt = new Map<string, number[]>()
  for (const p of posts) {
    const v = Number(p.views ?? 0)
    if (!(v > 0) || !p.generation_id) continue
    const f = fmtOf.get(p.generation_id)
    if (!f) continue
    if (!byFmt.has(f)) byFmt.set(f, [])
    byFmt.get(f)!.push(v)
  }
  const stats = [...byFmt.entries()].map(([f, vs]) => ({ f, n: vs.length, avg: vs.reduce((a, b) => a + b, 0) / vs.length }))
  if (stats.length < 2) return null
  stats.sort((a, b) => b.avg - a.avg)
  const top = stats[0]
  if (top.n < 2) return null
  const restAvg = stats.slice(1).reduce((a, s) => a + s.avg, 0) / (stats.length - 1)
  const multiple = restAvg > 0 ? top.avg / restAvg : 0
  if (multiple < 1.2) return null
  const rounded = Math.round(multiple * 10) / 10
  const claim = validateClaim({
    type: 'correlation',
    statement: `${top.f} videos average ${rounded}× the views of your other formats`,
    sampleSize: top.n,
  })
  // n=1 is refused by the contract, not by the `top.n < 2` check above alone.
  // If that check is ever loosened, this returns null rather than rendering a
  // correlation drawn from one video.
  if ('rejected' in claim) return null
  return { format: top.f, avg: Math.round(top.avg), multiple: rounded, n: top.n, claim }
}

function postingStreak(posts: Post[]): number {
  const days = new Set(posts.map((p) => new Date(p.posted_at ?? p.created_at).toDateString()))
  const d = new Date()
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1)
  let streak = 0
  while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1) }
  return streak
}
