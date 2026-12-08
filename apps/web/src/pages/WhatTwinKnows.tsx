// WHAT TWIN KNOWS — the library map of the niche brain, for the creator.
//
// ⚖️ READ-ONLY AND ADDITIVE. It shows what the brain has filed that is relevant
// to her: patterns from HER OWN posts (private notes), the strongest patterns
// in her niche, today's world moments for her niche, and the ideas written for
// her. Everything here is already what her scripts are built from, so the page
// is an honest window, not a separate feature. RLS decides what she can see.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { listBrandVoices, nicheBucket, isPrivate } from '@twinai/shared'
import { supabase } from '../lib/supabase'
import { LearnedFromYou } from '../components/LearnedFromYou'
import { MyTwinSection, RailGrid } from '../components/MyTwinSection'
import { cn } from '../lib/cn'
import '../styles/onboarding.css'

interface Note {
  id: string; kind: string; title: string; body: string | null; sub_niche: string | null; sources?: unknown
  times_seen: number; total_views: number | string; owner_id: string | null
}
interface Moment { name?: string; when?: string | null; angle?: string | null }
interface Topic { text: string; times_seen: number; covered: boolean }
interface OpenQuestion { id: string; kind: string; text: string; times_asked: number; likes: number; post_url: string | null }
interface MyProduct { id: string; name: string | null }
interface Mention { id: string; kind: string; title: string; outlet: string; url: string }
interface Shift { id: string; summary: string; earlier_text: string; later_text: string; earlier_at: string; later_at: string }

// ── YOUR TOPIC MAP (24-ideas #6): what she keeps coming back to, with how many
// of her videos said it, and whether she has already made the video. Read from
// her own knowledge (RLS: only her rows). A count is how many videos, never a
// score.
export function topicMap(rows: ReadonlyArray<{ kind: string; text: string; times_seen: number | null }>): Topic[] {
  const covered = rows.filter((r) => r.kind === 'covered').map((r) => r.text.toLowerCase())
  const seen = new Map<string, Topic>()
  for (const r of rows) {
    if (r.kind !== 'topic') continue
    const key = r.text.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    const words = key.split(/\s+/).filter((w) => w.length > 3)
    // ⚠️ AUDIT 2026-09-30: two near-identical "what you talk about" topics
    // showed side by side. A topic sharing most of its words with one already
    // listed is the same topic; the higher count stands.
    const twin = [...seen.values()].find((t) => {
      const tw = new Set(t.text.toLowerCase().split(/\s+/).filter((w) => w.length > 3))
      const shared = words.filter((w) => tw.has(w)).length
      return shared > 0 && shared / Math.min(words.length || 1, tw.size || 1) >= 0.6
    })
    if (twin) { twin.times_seen = Math.max(twin.times_seen, Math.max(1, Number(r.times_seen) || 1)); continue }
    seen.set(key, {
      text: r.text.trim(), times_seen: Math.max(1, Number(r.times_seen) || 1),
      covered: covered.some((c) => words.length > 0 && words.filter((w) => c.includes(w)).length >= Math.ceil(words.length / 2)),
    })
  }
  return [...seen.values()].sort((a, b) => b.times_seen - a.times_seen).slice(0, 16)
}

const KIND_LABEL: Record<string, string> = {
  topic: 'Topics', hook: 'Openings that work', angle: 'How the argument runs',
  proof: 'Proof viewers believe', objection: 'Objections to answer', cta: 'How to close',
}
const KINDS = ['topic', 'hook', 'angle', 'proof', 'objection', 'cta'] as const
// The board's colour per kind of pattern (and per "happening now" card).
const KIND_COLOR = ['text-amber', 'text-coral', 'text-teal', 'text-amber', 'text-coral', 'text-teal'] as const
const DOT_COLOR = ['bg-amber', 'bg-coral', 'bg-teal', 'bg-amber', 'bg-coral', 'bg-teal'] as const

function views(v: number | string): string {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return ''
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M views` : n >= 1e3 ? `${Math.round(n / 1e3)}K views` : `${n} views`
}

// A 44px tap area around a small text button, without moving the layout.
const HIT = "relative after:absolute after:-inset-x-2 after:-inset-y-[14px] after:content-['']"
const CARD = 'rounded-[14px] border border-white/[0.07] bg-card md:rounded-[16px]'
const RAIL_ITEM = 'shrink-0 snap-start md:w-auto'
const BTN_LIGHT = 'min-h-11 cursor-pointer touch-manipulation rounded-[9px] border-0 bg-cream font-[inherit] text-[13px] font-bold text-ink md:min-h-0'
const BTN_GHOST = 'min-h-11 cursor-pointer touch-manipulation rounded-[9px] border border-white/[0.12] bg-transparent font-[inherit] text-[13px] text-sand-soft md:min-h-0'
const UNDO = cn(HIT, 'cursor-pointer touch-manipulation border-0 bg-transparent p-0 font-[inherit] text-[12px]')

type Pick = 'y' | 'n'
const UNDO_MS = 6000

// ⚖️ HER "YES" / "NO" CAN BE UNDONE. The board shows each answer with an Undo,
// so the decision is held for a few seconds and only then sent; leaving the
// page sends whatever is still waiting. The RPCs are the same as before.
function useHeldDecisions() {
  const [picks, setPicks] = useState<Record<string, Pick>>({})
  const waiting = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; send: () => void }>())
  useEffect(() => {
    const map = waiting.current
    const flush = () => { for (const [, w] of map) { clearTimeout(w.timer); w.send() } map.clear() }
    window.addEventListener('pagehide', flush)
    return () => { window.removeEventListener('pagehide', flush); flush() }
  }, [])
  const pick = (key: string, p: Pick, send: () => void) => {
    setPicks((m) => ({ ...m, [key]: p }))
    const timer = setTimeout(() => { waiting.current.delete(key); send() }, UNDO_MS)
    waiting.current.set(key, { timer, send })
  }
  const undo = (key: string) => {
    const w = waiting.current.get(key)
    if (w) { clearTimeout(w.timer); waiting.current.delete(key) }
    setPicks((m) => { const n = { ...m }; delete n[key]; return n })
  }
  return { picks, pick, undo }
}

export default function WhatTwinKnows({ view = 'you' }: { view?: 'you' | 'niche' }) {
  const [products, setProducts] = useState<MyProduct[]>([])
  const [drafts, setDrafts] = useState<Record<string, { answer: string; product: string }>>({})
  const [openQ, setOpenQ] = useState<string | null>(null)
  const [bucket, setBucket] = useState<string | null>(null)
  const [subNiche, setSubNiche] = useState<string | null>(null)
  const [mine, setMine] = useState<Note[]>([])
  const [niche, setNiche] = useState<Note[]>([])
  const [captions, setCaptions] = useState<Record<string, string>>({})
  const [moments, setMoments] = useState<Moment[]>([])
  const [loaded, setLoaded] = useState(false)
  const [topics, setTopics] = useState<Topic[]>([])
  const [asked, setAsked] = useState<OpenQuestion[]>([])
  const [mentions, setMentions] = useState<Mention[]>([])
  const [shifts, setShifts] = useState<Shift[]>([])
  const [lessons, setLessons] = useState<number | null>(null)
  const onLessons = useCallback((n: number) => setLessons(n), [])
  const { picks, pick, undo } = useHeldDecisions()

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const voices = await listBrandVoices()
        const v = voices.find((x) => x.is_default) ?? voices[0]
        const p = (v?.profile ?? {}) as { niche?: string; sub_niche?: string }
        const b = nicheBucket(p.niche ?? '')
        if (!alive) return
        setBucket(b); setSubNiche(p.sub_niche ?? null)
        const [own, shared, mom, know, qs, men, sh] = await Promise.all([
          supabase.from('brain_notes').select('id, kind, title, body, sub_niche, times_seen, total_views, owner_id, sources')
            .not('owner_id', 'is', null).order('total_views', { ascending: false }).limit(60),
          b ? supabase.from('brain_notes').select('id, kind, title, body, sub_niche, times_seen, total_views, owner_id')
            .is('owner_id', null).eq('bucket', b).order('times_seen', { ascending: false }).limit(90)
            : Promise.resolve({ data: [] as Note[] }),
          b ? supabase.from('brain_moments').select('moments, day').eq('bucket', b).order('day', { ascending: false }).limit(1)
            : Promise.resolve({ data: [] as { moments: Moment[] }[] }),
          supabase.from('creator_knowledge').select('kind, text, times_seen')
            .in('kind', ['topic', 'covered']).order('times_seen', { ascending: false }).limit(200),
          // ⚖️ OWNER BRIEF 2026-10-01: real comments under her posts, as CANDIDATES.
          // Nothing here reaches a script until she says it is real.
          supabase.from('comment_candidates').select('id, kind, text, times_asked, likes, post_url')
            .eq('status', 'found').order('times_asked', { ascending: false }).order('likes', { ascending: false }).limit(12),
          supabase.from('creator_mentions').select('id, kind, title, outlet, url')
            .eq('status', 'found').order('created_at', { ascending: false }).limit(6),
          supabase.from('creator_shifts').select('id, summary, earlier_text, later_text, earlier_at, later_at')
            .eq('status', 'found').order('created_at', { ascending: false }).limit(4),
        ])
        if (!alive) return
        // Private matter she marked off-limits is never listed as something to answer.
        setMine(((own.data ?? []) as Note[]).filter((n) => !isPrivate(`${n.title} ${n.body ?? ''}`)))
        // ⚠️ HER REAL WORDS, NOT ONLY THE PATTERN. A note like "[Thrifted/cheap
        // material] 🤝 [aesthetic upgrade]" read as invented; it came from her
        // caption "thrifted tiles 🤝 coffeebar backsplash". Show that caption.
        const ids = [...new Set(((own.data ?? []) as Note[]).flatMap((n) =>
          Array.isArray(n.sources) ? (n.sources as unknown[]).map(String) : []))].slice(0, 120)
        if (ids.length) {
          const { data: posts } = await supabase.from('scraped_posts').select('id, caption').in('id', ids)
          if (alive) setCaptions(Object.fromEntries(((posts ?? []) as Array<{ id: string; caption: string | null }>)
            .map((p) => [p.id, (p.caption ?? '').replace(/https?:\/\/\S+|www\.\S+/gi, '').replace(/#\S+/g, '').replace(/\s+/g, ' ').trim()])
            .filter(([, c]) => c)))
        }
        setNiche((shared.data ?? []) as Note[])
        const m = (mom.data ?? [])[0] as { moments?: Moment[] } | undefined
        setMoments(Array.isArray(m?.moments) ? m!.moments : [])
        setTopics(topicMap((know.data ?? []) as Array<{ kind: string; text: string; times_seen: number | null }>))
        setAsked((qs.data ?? []) as OpenQuestion[])
        if ((qs.data ?? []).length) {
          const { data: ps } = await supabase.from('product_entities').select('id, name').is('archived_at', null).limit(40)
          if (alive) setProducts(((ps ?? []) as MyProduct[]).filter((p) => p.name))
        }
        setMentions((men.data ?? []) as Mention[])
        setShifts((sh.data ?? []) as Shift[])
      } catch { /* an empty map is an honest answer */ }
      if (alive) setLoaded(true)
    })()
    return () => { alive = false }
  }, [])

  // One page now ("My Twin"); the old /brain/niche link lands on its second half.
  useEffect(() => {
    if (view === 'niche' && loaded) document.getElementById('around-you')?.scrollIntoView({ block: 'start' })
  }, [view, loaded])

  // She decides whether each one is her. Only a "yes" ever reaches a script.
  const decide = (id: string, isMe: boolean) =>
    pick(`m:${id}`, isMe ? 'y' : 'n', () => { void supabase.rpc('decide_mention', { p_id: id, p_is_me: isMe }) })

  // She decides; only a "use it" is ever filed, with her answer and product if given.
  // "Answer it" opens her answer box under the question; "Skip" files a no.
  const decideComment = async (id: string, use: boolean) => {
    const d = drafts[id] ?? { answer: '', product: '' }
    setAsked((m) => m.filter((x) => x.id !== id))
    setOpenQ(null)
    await supabase.rpc('decide_comment', { p_id: id, p_use: use, p_product: d.product || null, p_answer: d.answer.trim() || null })
  }
  const skipComment = (id: string) => { setOpenQ(null); pick(`q:${id}`, 'n', () => { void supabase.rpc('decide_comment', { p_id: id, p_use: false, p_product: null, p_answer: null }) }) }

  const decideShift = (id: string, isReal: boolean) =>
    pick(`s:${id}`, isReal ? 'y' : 'n', () => { void supabase.rpc('decide_shift', { p_id: id, p_is_real: isReal }) })
  const month = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
  const story = (x: Shift) => `I used to think ${x.earlier_text.charAt(0).toLowerCase()}${x.earlier_text.slice(1).replace(/\.$/, '')}. Now: ${x.later_text}`

  const byKind = useMemo(() => {
    const g = (rows: Note[]) => Object.fromEntries(KINDS.map((k) => [k, rows.filter((r) => r.kind === k)]))
    return { mine: g(mine), niche: g(niche) }
  }, [mine, niche])

  // ⚠️ AUDIT 2026-09-30: one caption was quoted as proof for six patterns,
  // each labelled "your post". A pattern now says how many of her posts it
  // rests on, and a caption is quoted under one pattern only.
  const postCount = (n: Note) => (Array.isArray(n.sources) ? new Set((n.sources as unknown[]).map(String)).size : 0)
  const postsLabel = (n: Note) => {
    const c = postCount(n)
    return c > 1 ? `from ${c} of your posts` : 'from 1 post'
  }
  const quoteFor = useMemo(() => {
    const used = new Set<string>()
    const out: Record<string, string> = {}
    for (const n of mine) {
      const ids = Array.isArray(n.sources) ? (n.sources as unknown[]).map(String) : []
      const id = ids.find((x) => captions[x] && !used.has(captions[x]!))
      if (id) { used.add(captions[id]!); out[n.id] = captions[id]! }
    }
    return out
  }, [mine, captions])

  const patterns = (rows: Record<string, Note[]>) =>
    KINDS.flatMap((k, i) => (rows[k] ?? []).slice(0, 6).map((n) => ({ n, k, i })))
  const minePats = patterns(byKind.mine)
  const nichePats = patterns(byKind.niche)
  const place = subNiche ?? (bucket ? bucket.replace('_', ' & ') : null)
  const around = moments.length > 0 || nichePats.length > 0

  const index: Array<[string, string, string, boolean]> = [
    ['1', 'What Twin learned', 'twin-learned', lessons !== null],
    ['2', 'What you talk about', 'twin-topics', topics.length > 0],
    ['3', 'Asked, not answered', 'twin-asked', asked.length > 0],
    ['4', 'Did your view change?', 'twin-views', shifts.length > 0],
    ['5', 'Is this you?', 'twin-mentions', mentions.length > 0],
    ['6', 'Your patterns', 'twin-patterns', minePats.length > 0],
    ['7', 'Happening now', 'twin-now', moments.length > 0],
    ['8', 'What works for others', 'twin-others', nichePats.length > 0],
  ]
  const ready = loaded && lessons !== null
  const empty = ready && (lessons ?? 0) === 0 && index.slice(1).every((x) => !x[3])

  return (
    <div className="relative min-h-[100dvh] w-full overflow-clip leading-[normal] text-cream">
      <div className="ob-aur ob-drift1 hidden h-[560px] w-[560px] rounded-full md:block" aria-hidden="true" style={{ left: -120, top: -160, background: 'radial-gradient(circle, rgba(255,91,123,0.15), rgba(255,91,123,0) 65%)' }} />
      <div className="ob-aur ob-drift2 hidden h-[620px] w-[620px] rounded-full md:block" aria-hidden="true" style={{ right: -140, top: 300, background: 'radial-gradient(circle, rgba(101,229,216,0.09), rgba(101,229,216,0) 65%)' }} />
      <div className="ob-aur ob-drift1 h-[440px] w-[440px] rounded-full md:hidden" aria-hidden="true" style={{ left: -160, top: -160, background: 'radial-gradient(circle, rgba(255,179,71,0.15), rgba(255,179,71,0) 65%)' }} />
      <div className="relative z-[1] mx-auto flex w-full max-w-[1192px] flex-col gap-[30px] px-5 pb-[30px] pt-[calc(14px+env(safe-area-inset-top))] md:gap-11 md:px-14 md:py-12">

        <header className="flex flex-col gap-2 md:gap-[14px]">
          <span className="flex items-center justify-between">
            <span className="text-[12px] font-bold tracking-[0.12em] text-label">WHAT TWIN KNOWS</span>
            <Link to="/settings" className={cn(HIT, 'text-[12.5px] text-sand-muted md:hidden')}>Edit voice</Link>
          </span>
          <h1 className="m-0 text-[32px] font-bold tracking-[-0.03em] md:-mt-1 md:text-[44px] md:tracking-[-0.035em]">My Twin</h1>
          <p className="m-0 text-[14px] leading-[1.5] text-sand-muted md:hidden">
            First, what Twin learned from your own posts and answers — <span className="text-cream">this is you.</span> Further down, what’s happening around you: <span className="text-cream">ideas, never facts about you.</span>
          </p>
          <p className="m-0 hidden max-w-[760px] text-[16.5px] leading-[1.55] text-sand-muted md:block">
            First, what Twin learned from your own posts and answers — <span className="text-cream">this is you.</span> Then, further down, what is happening around you: <span className="text-cream">ideas from other creators, never facts about you.</span>
          </p>
          {ready && !empty && (
            <nav aria-label="On this page" className="mt-[6px] hidden flex-wrap gap-[6px] md:flex">
              {index.filter((x) => x[3]).map(([n, t, id]) => (
                <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
                  className="inline-flex touch-manipulation items-center gap-[7px] rounded-full border border-white/[0.07] bg-white/[0.03] px-[11px] py-[7px] text-[12.5px] text-sand-soft no-underline">
                  <b className={Number(n) <= 6 ? 'text-teal-soft' : 'text-amber-soft'}>{n}</b>{t}
                </a>
              ))}
            </nav>
          )}
        </header>

        {!ready && (
          <div className="ob-pop flex flex-col gap-[10px] md:gap-[14px]" aria-live="polite">
            <span className="flex items-center gap-[10px] text-[14px] text-sand-muted md:text-[15px]">
              <span className="ob-dots hidden gap-1 md:inline-flex" aria-hidden="true"><span /><span /><span /></span>Loading…
            </span>
            <div className="grid gap-[10px] md:grid-cols-2 md:gap-3">
              {[0.6, 0.5, 0.4, 0.3].map((o, i) => (
                <div key={i} className={cn('h-[120px] rounded-[14px] border border-white/[0.07] bg-card md:h-[150px] md:rounded-[16px]', i === 3 && 'hidden md:block')} style={{ opacity: o }} />
              ))}
            </div>
          </div>
        )}

        {empty && (
          <div className="ob-pop flex flex-col items-center gap-[10px] rounded-[14px] border border-white/[0.07] bg-card px-5 py-[30px] text-center md:gap-[14px] md:rounded-[16px] md:p-12">
            <span className="ob-dots inline-flex gap-[5px]" aria-hidden="true"><span /><span /><span /></span>
            <h2 className="m-0 text-[20px] font-bold md:text-[24px]">Twin is still reading.</h2>
            <p className="m-0 text-[14px] text-sand-muted md:text-[15px]">Check back soon — or make a script now.</p>
            <Link to="/v2" className="ob-cta ob-gbtn mt-1 inline-flex min-h-11 touch-manipulation items-center rounded-[12px] px-5 py-3 text-[14.5px] font-bold text-ink no-underline md:mt-[6px] md:px-[22px]">Make a script now</Link>
          </div>
        )}

        <div className={cn('flex flex-col gap-[30px] md:gap-11', (!ready || empty) && 'hidden')}>
          {/* ⚠️ TWO KINDS OF KNOWLEDGE, NOW VISIBLY APART. Everything in "About
              you" is read from her own posts and answers; "Around you" is other
              creators and the calendar — ideas, never facts about her. */}
          {index.slice(0, 6).some((x) => x[3]) && (
            <div className="flex items-center gap-[10px] md:gap-[14px]">
              <span className="text-[12px] font-extrabold tracking-[0.14em] text-teal-soft">PART 1 · ABOUT YOU</span>
              <span className="h-px flex-1 bg-[linear-gradient(90deg,rgba(101,229,216,0.4),rgba(101,229,216,0))]" />
              <span className="hidden text-[12.5px] text-label md:inline">Only from your own posts and answers</span>
            </div>
          )}

          <LearnedFromYou onLoaded={onLessons} />

          {topics.length > 0 && (
            <MyTwinSection id="twin-topics" n={2} tone="about" testId="topic-map" title="What you talk about"
              sub="Topics from your own videos. Near-duplicates are merged."
              mobileSub={['From your own videos.', 'Steers ideas toward your topics, away from repeats.']}
              uses="Steers ideas toward what you already talk about, and away from repeating what you’ve made.">
              <div className="flex flex-wrap items-center gap-[7px] md:gap-[10px] md:rounded-[16px] md:border md:border-white/[0.07] md:bg-card md:p-[22px]">
                {topics.map((t) => {
                  const big = t.times_seen >= 9, mid = t.times_seen >= 5
                  return (
                    <span key={t.text} className={cn('ob-lift inline-flex items-center gap-[7px] rounded-full border px-3 py-2 md:gap-[10px]',
                      big ? 'md:px-[18px] md:py-3' : 'md:px-[14px] md:py-[9px]',
                      t.covered ? 'border-white/[0.08] bg-white/[0.03]' : 'border-teal/35 bg-teal/[0.07]')}>
                      <span className={cn('text-[13.5px] font-semibold', big ? 'md:text-[17px]' : mid ? 'md:text-[15.5px]' : 'md:text-[14px]')}>{t.text}</span>
                      <span className="text-[12px] font-medium text-label md:font-normal">{t.times_seen > 1 ? `${t.times_seen} videos` : '1 video'}</span>
                      {t.covered && <>
                        <span className="text-[12px] font-semibold text-stone-dim md:hidden">· made</span>
                        <span className="hidden rounded-full bg-white/[0.07] px-[7px] py-[2px] text-[12px] font-semibold text-sand-muted md:inline">already made</span>
                      </>}
                    </span>
                  )
                })}
                <span className="mt-[6px] hidden basis-full text-[12px] text-stone-dim md:block">Teal = room for a new video.</span>
              </div>
            </MyTwinSection>
          )}

          {(asked.length > 0 || shifts.length > 0) && (
            <div className="grid items-start gap-[30px] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-7">
              {asked.length > 0 && (
                <MyTwinSection id="twin-asked" n={3} tone="about" testId="open-questions" title="Asked under your posts, not answered yet" mobileTitle="Asked under your posts"
                  sub={<>Real questions from your comments. <b className="font-semibold text-sand-muted">Twin answers them in your next scripts where they fit.</b></>}
                  mobileSub={['Not answered yet.', 'Your next scripts answer them where they fit.']}>
                  <div className={cn(CARD, 'overflow-hidden')}>
                    {asked.map((q) => {
                      const key = `q:${q.id}`
                      const meta = [q.kind === 'request' ? 'A request' : 'A question', q.times_asked > 1 ? `asked ${q.times_asked} times` : '', q.likes > 0 ? `${q.likes} likes` : ''].filter(Boolean).join(' · ')
                      const post = q.post_url ? <> · <a href={q.post_url} target="_blank" rel="noreferrer" className="underline">see post</a></> : null
                      return (
                        <div key={q.id} className="border-b border-white/[0.05] px-[14px] py-3 md:px-[18px] md:py-[14px]">
                          {picks[key] ? (
                            <span className="ob-pop text-[12.5px] text-stone-dim md:text-[13px]">
                              <span className="md:hidden">Skipped.</span><span className="hidden md:inline">Skipped. Twin won’t answer this one.</span>{' '}
                              <button type="button" onClick={() => undo(key)} className={cn(UNDO, 'text-[12.5px] text-sand-soft underline md:text-[13px]')}>Undo</button>
                            </span>
                          ) : (
                            <div className="flex flex-col gap-[6px] md:flex-row md:items-start md:gap-[14px]">
                              <span className="flex flex-1 flex-col gap-1">
                                <span className="text-[14px] leading-[1.45] md:text-[15px]">“{q.text}”</span>
                                <span className="hidden text-[12px] text-stone-dim md:inline">{meta}{post}</span>
                              </span>
                              <span className="flex items-center gap-[10px] text-[12px] text-stone-dim md:hidden">
                                <span className="flex-1">{meta}{post}</span>
                                <button type="button" onClick={() => skipComment(q.id)} aria-label="Not this one" className={cn(UNDO, 'text-label')}>Skip</button>
                                <button type="button" aria-expanded={openQ === q.id} onClick={() => setOpenQ(openQ === q.id ? null : q.id)} className={cn(UNDO, 'text-[12.5px] font-semibold text-cream')}>Answer it →</button>
                              </span>
                              <button type="button" aria-expanded={openQ === q.id} onClick={() => setOpenQ(openQ === q.id ? null : q.id)} className="hidden shrink-0 cursor-pointer touch-manipulation rounded-[9px] border-0 bg-white/[0.06] px-[11px] py-[7px] font-[inherit] text-[12.5px] font-semibold text-cream md:inline-block">Answer it</button>
                              <button type="button" onClick={() => skipComment(q.id)} aria-label="Not this one" className="hidden shrink-0 cursor-pointer touch-manipulation border-0 bg-transparent px-1 py-[7px] font-[inherit] text-[12.5px] text-stone-dim md:inline-block">Skip</button>
                            </div>
                          )}
                          {!picks[key] && openQ === q.id && (() => {
                            const d = drafts[q.id] ?? { answer: '', product: '' }
                            const set = (patch: Partial<typeof d>) => setDrafts((m) => ({ ...m, [q.id]: { ...d, ...patch } }))
                            return (
                              <div className="ob-pop mt-[10px] flex flex-col gap-2">
                                <input value={d.answer} maxLength={240} onChange={(e) => set({ answer: e.target.value })} autoFocus
                                  placeholder="Your answer (optional)" aria-label="Your answer" className="ob-fld ob-inp w-full" />
                                {products.length > 0 && (
                                  <select value={d.product} onChange={(e) => set({ product: e.target.value })} aria-label="Which product is this about?" className="ob-fld w-full">
                                    <option value="">Not about one product</option>
                                    {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                  </select>
                                )}
                                <span className="flex gap-2">
                                  <button type="button" onClick={() => void decideComment(q.id, true)} className={cn(BTN_LIGHT, 'px-3 py-2')}>Use it</button>
                                  <button type="button" onClick={() => setOpenQ(null)} className={cn(BTN_GHOST, 'px-3 py-2')}>Cancel</button>
                                </span>
                              </div>
                            )
                          })()}
                        </div>
                      )
                    })}
                    <div className="flex items-center gap-2 bg-white/[0.02] px-[14px] py-[10px] text-[12px] text-label md:px-[18px] md:py-[11px]">
                      <svg className="hidden shrink-0 md:block" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg>
                      <span className="md:hidden">Private questions are never listed.</span>
                      <span className="hidden md:inline">Private questions, about someone’s home, health, money or the law, are never listed.</span>
                    </div>
                  </div>
                </MyTwinSection>
              )}

              {shifts.length > 0 && (
                <MyTwinSection id="twin-views" n={4} tone="about" testId="changed-your-mind" title="Did your view change?" gap="md:gap-[14px]"
                  sub="Your older videos vs your newer ones. Only a yes is used, as a story."
                  mobileSub={['Older videos vs newer ones.', 'Only a yes is used, as a story.']}>
                  {shifts.map((x) => {
                    const key = `s:${x.id}`, p = picks[key]
                    return (
                      <div key={x.id} className={cn(CARD, 'flex flex-col gap-[10px] p-[14px] md:gap-3 md:px-[18px] md:py-4')}>
                        <span className="text-[13px] leading-[1.45] text-label md:hidden"><b className="font-semibold text-stone-dim">{month(x.earlier_at)} ·</b> “{x.earlier_text}”</span>
                        <span className="text-[14px] leading-[1.45] md:hidden"><b className="font-semibold text-amber">→ {month(x.later_at)} ·</b> “{x.later_text}”</span>
                        <div className="hidden grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-[10px] md:grid">
                          <span className="flex flex-col gap-1"><span className="text-[12px] text-stone-dim">{month(x.earlier_at)}</span><span className="text-[13.5px] leading-[1.45] text-sand-muted">“{x.earlier_text}”</span></span>
                          <span className="mt-[18px] text-amber" aria-hidden="true">→</span>
                          <span className="flex flex-col gap-1"><span className="text-[12px] text-stone-dim">{month(x.later_at)}</span><span className="text-[13.5px] leading-[1.45]">“{x.later_text}”</span></span>
                        </div>
                        {!p && (
                          <span className="flex gap-2">
                            <button type="button" onClick={() => decideShift(x.id, true)} className={cn(BTN_LIGHT, 'flex-[2] p-[9px] md:flex-none md:px-3 md:py-2')}>Yes, I changed my mind</button>
                            <button type="button" onClick={() => decideShift(x.id, false)} className={cn(BTN_GHOST, 'flex-1 p-[9px] md:flex-none md:px-3 md:py-2')}>No</button>
                          </span>
                        )}
                        {p === 'y' && (
                          <span className="ob-pop text-[12.5px] leading-[1.45] text-teal-soft">
                            ✓ Twin may tell it as<span className="md:hidden"> a story.</span><span className="hidden md:inline">: “{story(x)}”</span>{' '}
                            <button type="button" onClick={() => undo(key)} className={cn(UNDO, 'text-label')}>Undo</button>
                          </span>
                        )}
                        {p === 'n' && (
                          <span className="ob-pop text-[12.5px] text-label">
                            <span className="md:hidden">Not used.</span><span className="hidden md:inline">Got it. Not used.</span>{' '}
                            <button type="button" onClick={() => undo(key)} className={cn(UNDO, 'text-sand-soft')}>Undo</button>
                          </span>
                        )}
                      </div>
                    )
                  })}
                </MyTwinSection>
              )}
            </div>
          )}

          {mentions.length > 0 && (
            <MyTwinSection id="twin-mentions" n={5} tone="about" testId="found-you-elsewhere" title="Is this you?"
              sub="Articles, podcasts and features about you that Twin found online."
              mobileSub={['Found online.', 'A yes is kept as about you, never as your words.']}
              uses="Only a yes is used, and it’s kept as something written about you, never as your own words.">
              <RailGrid>
                {mentions.map((m) => {
                  const key = `m:${m.id}`, p = picks[key]
                  return (
                    <div key={m.id} className={cn(CARD, RAIL_ITEM, 'flex w-[270px] flex-col gap-[6px] p-[14px] md:gap-2 md:px-[18px] md:py-4')}>
                      <span className="text-[12px] text-stone-dim md:hidden"><b className="uppercase tracking-[.06em] text-label">{m.kind}</b> · {m.outlet}</span>
                      <span className="hidden text-[12px] font-bold uppercase tracking-[.06em] text-label md:block">{m.kind}</span>
                      <span className="hidden text-[12.5px] text-sand-muted md:block">{m.outlet}</span>
                      <a href={m.url} target="_blank" rel="noreferrer" className="flex-1 text-[14.5px] font-semibold leading-[1.4] text-cream no-underline md:text-[15px]">{m.title}</a>
                      {!p && (
                        <span className="mt-1 flex gap-[6px] md:gap-2">
                          <button type="button" onClick={() => decide(m.id, true)} className={cn(BTN_LIGHT, 'flex-1 p-2 text-[12.5px] md:text-[13px]')}>Yes, that’s me</button>
                          <button type="button" onClick={() => decide(m.id, false)} className={cn(BTN_GHOST, 'flex-1 p-2 text-[12.5px] md:text-[13px]')}>Not me</button>
                        </span>
                      )}
                      {p === 'y' && <span className="ob-pop mt-1 text-[12.5px] text-teal-soft">✓ Kept as about you <button type="button" onClick={() => undo(key)} className={cn(UNDO, 'text-label')}>Undo</button></span>}
                      {p === 'n' && <span className="ob-pop mt-1 text-[12.5px] text-label">Ignored<span className="hidden md:inline">, never used</span> <button type="button" onClick={() => undo(key)} className={cn(UNDO, 'text-sand-soft')}>Undo</button></span>}
                    </div>
                  )
                })}
              </RailGrid>
            </MyTwinSection>
          )}

          {minePats.length > 0 && (
            <MyTwinSection id="twin-patterns" n={6} tone="about" title="Your patterns"
              sub="What works in your own posts, quoted from your real captions."
              mobileSub={['What works in your own posts.', 'Twin builds on these first.']}
              uses="Twin builds on these first, before anything from other creators.">
              <RailGrid>
                {minePats.map(({ n, k, i }) => {
                  const weak = postCount(n) < 2, said = quoteFor[n.id], v = views(n.total_views)
                  return (
                    <div key={n.id} className={cn(CARD, RAIL_ITEM, 'ob-lift flex w-[260px] flex-col gap-[7px] p-[14px] md:gap-[9px] md:px-[18px] md:py-4', weak && 'opacity-60')}>
                      <span className="flex items-center justify-between">
                        <span className={cn('text-[12px] font-bold uppercase tracking-[.06em]', KIND_COLOR[i])}>{KIND_LABEL[k]}</span>
                        {weak && <span className="text-[12px] font-bold uppercase tracking-[.05em] text-amber md:rounded-full md:bg-amber/[0.14] md:px-2 md:py-[2px]">Seen once</span>}
                      </span>
                      <span className="text-[14.5px] font-semibold leading-[1.4] md:text-[15.5px]">{n.title}</span>
                      <span className="text-[12px] text-label">{[postsLabel(n), v].filter(Boolean).join(' · ')}</span>
                      {said && (
                        <span className="mt-auto rounded-[9px] bg-ink px-[10px] py-[9px] text-[12.5px] leading-[1.45] text-sand-soft md:rounded-[10px] md:px-3 md:py-[10px] md:text-[13px]">
                          <span className="text-stone-dim">You wrote: </span>“{said.slice(0, 140)}”
                        </span>
                      )}
                    </div>
                  )
                })}
              </RailGrid>
              <span className="hidden text-[12px] text-stone-dim md:block">Each caption is quoted once, with links removed. Patterns seen in only 1 post are marked “seen once”, and Twin leans on them less.</span>
            </MyTwinSection>
          )}

          {around && (
            <div className="flex flex-col gap-2 pt-[10px] md:gap-[14px] md:pt-5">
              <div className="flex items-center gap-[10px] md:gap-[14px]">
                <span className="text-[12px] font-extrabold tracking-[0.14em] text-amber-soft">PART 2 · AROUND YOU</span>
                <span className="h-px flex-1 bg-[linear-gradient(90deg,rgba(255,179,71,0.45),rgba(255,179,71,0))]" />
                <span className="hidden rounded-full bg-amber/10 px-[10px] py-1 text-[12px] font-semibold text-amber-soft md:inline">Ideas only, never facts about you</span>
              </div>
              <h2 id="around-you" className="m-0 scroll-mt-6 text-[26px] font-bold tracking-[-0.025em] md:text-[34px] md:tracking-[-0.03em]">Around you</h2>
              <p className="m-0 max-w-[760px] text-[13.5px] leading-[1.5] text-sand-muted md:text-[15.5px] md:leading-[1.55]">
                What other creators{place ? <> in <span className="text-cream">{place}</span></> : null} and the world are doing. Ideas for your scripts — never facts about you or your business.
              </p>
            </div>
          )}

          {moments.length > 0 && (
            <MyTwinSection id="twin-now" n={7} tone="around" title={`Happening now${place ? ` in ${place}` : ''}`} mobileTitle="Happening now"
              sub="Events, seasons and trends. Refreshed every morning for your niche."
              mobileSub={['Refreshed every morning.', 'Tap one to start a script.']}
              uses="An angle you can take. Tap one to start a script.">
              <RailGrid>
                {moments.slice(0, 6).map((m, i) => (
                  <Link key={i} to={`/v2?ref=${encodeURIComponent([m.name, m.angle].filter(Boolean).join(': '))}`}
                    className={cn(CARD, RAIL_ITEM, 'ob-lift flex w-[230px] flex-col gap-[6px] p-[14px] text-cream no-underline md:gap-2 md:px-[18px] md:py-4')}>
                    {m.when && <span className="flex items-center gap-[7px] text-[12px] text-label md:gap-2"><span className={cn('h-[6px] w-[6px] rounded-[9px] md:h-[7px] md:w-[7px]', DOT_COLOR[i % 6])} />{m.when}</span>}
                    <span className="text-[15px] font-bold leading-[1.3] md:text-[16px]">{m.name}</span>
                    {m.angle && <span className="text-[13px] leading-[1.45] text-sand-muted md:text-[13.5px]"><span className="hidden text-stone-dim md:inline">Your angle: </span>{m.angle}</span>}
                    <span className="mt-auto text-[12.5px] font-semibold text-amber-soft md:pt-1">Write this →</span>
                  </Link>
                ))}
              </RailGrid>
            </MyTwinSection>
          )}

          {nichePats.length > 0 && (
            <MyTwinSection id="twin-others" n={8} tone="around" title="What works for other creators in your niche" mobileTitle="What works for others"
              sub="The same six kinds of pattern, from other creators’ videos."
              mobileSub={['Same six kinds of pattern, from other creators.', 'Twin borrows the shape only, never their words or results.']}
              uses="Twin may borrow the shape: angle, opening style, argument order, objection, type of close. Never their wording, never their results as yours. Your own stories come first.">
              <RailGrid>
                {nichePats.map(({ n, k, i }) => (
                  <div key={n.id} className={cn(RAIL_ITEM, 'ob-lift flex w-[250px] flex-col gap-[7px] rounded-[14px] border border-dashed border-amber/[0.22] bg-card p-[14px] md:gap-[9px] md:rounded-[16px] md:px-[18px] md:py-4')}>
                    <span className={cn('text-[12px] font-bold uppercase tracking-[.06em]', KIND_COLOR[i])}>{k === 'topic' ? 'Topics getting attention' : KIND_LABEL[k]}</span>
                    <span className="text-[14.5px] font-semibold leading-[1.4] md:text-[15.5px]">{n.title}</span>
                    <span className="text-[12px] text-label">{[n.times_seen > 1 ? `seen in ${n.times_seen} other creators’ videos` : null, views(n.total_views)].filter(Boolean).join(' · ')}</span>
                  </div>
                ))}
              </RailGrid>
            </MyTwinSection>
          )}

          <section className="flex flex-col gap-[10px] rounded-[14px] border border-white/[0.07] bg-card p-4 text-[12.5px] leading-[1.5] text-label md:gap-[18px] md:rounded-[16px] md:px-7 md:py-[26px]">
            <span className="text-[12px] font-bold tracking-[0.12em]">WHERE IT ALL COMES FROM</span>
            <span className="md:hidden"><b className="text-sand-soft">Your first scan</b>, <b className="text-sand-soft">your video audio</b>, <b className="text-sand-soft">daily niche reading</b>, and <b className="text-sand-soft">what you do</b>: ratings, opening picks, test viewers, yes and no taps, facts you switch off.</span>
            <div className="hidden grid-cols-2 gap-[18px] md:grid lg:grid-cols-4">
              {([
                ['1 · Your first scan', 'Your posts became your voice and your facts.'],
                ['2 · Your video audio', 'How you actually talk, which sharpens your voice.'],
                ['3 · Daily niche reading', 'Other creators’ videos in your niche, read every day.'],
                ['4 · What you do', 'Ratings, opening picks, test viewers, your yes and no taps, “Not mine” on products, facts you switch off.'],
              ] as const).map(([h, t]) => (
                <span key={h} className="flex flex-col gap-[5px]"><b className="text-[14.5px] text-cream">{h}</b><span className="text-[13px] leading-[1.45]">{t}</span></span>
              ))}
            </div>
            <div className="flex items-center gap-[10px] border-t border-white/[0.06] pt-[10px] text-sand-muted md:pt-4 md:text-[13px]">
              <svg className="hidden shrink-0 md:block" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#65E5D8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg>
              Private matters (health, police, debts…) and facts you switched off stay off this page and out of your scripts.
            </div>
          </section>

          <nav aria-label="Related" className="flex gap-2 md:grid md:grid-cols-3 md:gap-3">
            {([
              ['/settings', 'Edit your voice', 'Settings · Account & DNA: niche, tone, pacing, words, dos and don’ts', ''],
              ['/products', 'Brands & products', 'What scripts may say about what you sell', ''],
              ['/dashboard', 'Home', 'Your overview', 'hidden md:flex'],
            ] as const).map(([to, t, s, extra]) => (
              <Link key={to} to={to} className={cn(CARD, 'ob-lift flex min-h-11 flex-1 touch-manipulation flex-col justify-center gap-1 p-3 text-center text-cream no-underline md:px-[18px] md:py-4 md:text-left', extra)}>
                <b className="text-[13px] font-semibold md:text-[14.5px] md:font-bold">{t}<span className="hidden md:inline"> →</span></b>
                <span className="hidden text-[12.5px] text-label md:inline">{s}</span>
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </div>
  )
}
