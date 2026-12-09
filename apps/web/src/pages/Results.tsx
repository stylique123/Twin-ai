// RESULTS ("How it did"), from the Results / MResults boards.
//
// ⚠️ ONLY WHAT THE SERVER REALLY STORES. `social` action `insights` returns
// views / likes / comments (posts row, or the posting service), saves (posting
// service only, else null) and `post_stat_snapshots` history. It returns NO
// retention (the board's completion percent and rewatched line) and NO comment →
// idea mapping, so those parts of the board are left out rather than drawn
// with made-up numbers. A null metric is not a zero: its tile is not shown.
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getGeneration, listPosts, postInsights, type Post, type PostInsights, type PostInsightMetrics } from '../lib/api'
import '../styles/results.css'

const PLATFORM_NAME: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn', facebook: 'Facebook', x: 'X', threads: 'Threads' }
const platformName = (p: string) => PLATFORM_NAME[p] ?? p.charAt(0).toUpperCase() + p.slice(1)

const STAT_KEYS = [['Views', 'views'], ['Likes', 'likes'], ['Comments', 'comments'], ['Saves', 'saves']] as const

/** 24.8k / 1.9k / 312, as the board writes them. */
export function compactNumber(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`
}

/** "Posted Thu 7:30 pm · 3 days ago". */
export function postedLabel(postedAt: string, now: Date = new Date()): string {
  const d = new Date(postedAt)
  const day = d.toLocaleDateString('en-US', { weekday: 'short' })
  const h = d.getHours(), m = d.getMinutes()
  const time = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
  const hours = Math.floor((now.getTime() - d.getTime()) / 3_600_000)
  const ago = hours < 1 ? 'just now' : hours < 24 ? `${hours} ${hours === 1 ? 'hour' : 'hours'} ago` : `${Math.floor(hours / 24)} ${Math.floor(hours / 24) === 1 ? 'day' : 'days'} ago`
  return `Posted ${day} ${time} · ${ago}`
}

/** Adds the platforms up. A metric any platform has not reported stays null:
 *  a partial sum would be a number the creator cannot check. */
export function combineMetrics(list: PostInsightMetrics[]): PostInsightMetrics {
  const keys: Array<keyof PostInsightMetrics> = ['views', 'likes', 'comments', 'shares', 'saves', 'impressions']
  const out = {} as PostInsightMetrics
  for (const k of keys) out[k] = list.length && list.every((x) => typeof x[k] === 'number') ? list.reduce((s, x) => s + (x[k] as number), 0) : null
  return out
}

/** Views gained in each 6-hour slice of the first 3 days (12 bars, as on the
 *  board), read from real snapshots only. A slice's total is the last reading
 *  at or before its end; slices after the last reading are not drawn, so the
 *  chart never extends past what was measured. */
export function firstDaysBars(postedAt: string, history: Array<{ taken_at: string; views: number | null }>): number[] {
  const start = new Date(postedAt).getTime()
  const pts = history.filter((h) => typeof h.views === 'number').map((h) => ({ t: new Date(h.taken_at).getTime(), v: h.views as number })).sort((a, b) => a.t - b.t)
  if (!pts.length) return []
  const SLICE = 6 * 3_600_000
  const lastT = pts[pts.length - 1].t
  const bars: number[] = []
  let prev = 0
  for (let i = 1; i <= 12; i++) {
    const end = start + i * SLICE
    if (end - SLICE > lastT) break
    const at = pts.filter((p) => p.t <= end)
    const total = at.length ? at[at.length - 1].v : 0
    bars.push(Math.max(0, total - prev))
    prev = total
  }
  return bars
}

function sumBars(all: number[][]): number[] {
  if (!all.length) return []
  const n = Math.min(...all.map((b) => b.length))
  return Array.from({ length: n }, (_, i) => all.reduce((s, b) => s + b[i], 0))
}

type Loaded = { post: Post; siblings: Post[]; title: string | null; insights: Record<string, PostInsights | null> }

export default function Results() {
  const { postId } = useParams<{ postId: string }>()
  const [state, setState] = useState<'loading' | 'missing' | 'error' | 'ready'>('loading')
  const [data, setData] = useState<Loaded | null>(null)
  const [tab, setTab] = useState('all')

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const posts = await listPosts()
        const post = posts.find((p) => p.id === postId)
        if (!post) { if (alive) setState('missing'); return }
        const siblings = post.status === 'posted'
          ? (post.generation_id ? posts.filter((p) => p.generation_id === post.generation_id && p.status === 'posted') : [post])
          : []
        const gen = post.generation_id ? await getGeneration(post.generation_id) : null
        const pairs = await Promise.all(siblings.map(async (p) => [p.id, await postInsights(p.id).catch(() => null)] as const))
        if (!alive) return
        setData({ post, siblings, title: gen ? (gen.selected_hook || gen.blueprint?.hook_options?.[0] || null) : null, insights: Object.fromEntries(pairs) })
        setState('ready')
      } catch {
        if (alive) setState('error')
      }
    })()
    return () => { alive = false }
  }, [postId])

  const view = useMemo(() => {
    if (!data) return null
    const chosen = tab === 'all' ? data.siblings : data.siblings.filter((p) => p.platform === tab)
    const got = chosen.map((p) => ({ p, i: data.insights[p.id] })).filter((x): x is { p: Post; i: PostInsights } => !!x.i)
    const metrics = got.length === chosen.length ? combineMetrics(got.map((x) => x.i.latest)) : null
    const bars = got.length === chosen.length ? sumBars(got.map((x) => firstDaysBars(x.p.posted_at ?? x.p.created_at, x.i.history))) : []
    // Real comment text, only where the network lets it be read (Instagram /
    // LinkedIn). No likes per comment and no idea mapping exist server-side.
    const comments = got.length ? got.flatMap((x) => (x.i.commentsReadable && x.i.comments ? x.i.comments : [])) : []
    return { metrics, bars, comments }
  }, [data, tab])

  const post = data?.post
  const posted = post?.posted_at ?? null
  const stats = view?.metrics ? STAT_KEYS.filter(([, k]) => typeof view.metrics![k] === 'number').map(([label, k]) => ({ label, v: view.metrics![k] as number })) : []
  const bars = view?.bars ?? []
  const peak = bars.length ? bars.indexOf(Math.max(...bars)) : -1
  const max = Math.max(1, ...bars)

  return (
    <div className="res-page">
      <header className="res-top">
        {post?.generation_id ? (
          <Link to={`/result/${post.generation_id}`} className="res-back res-back-desk">
            <Chevron />
            <span className="res-back-text"><span className="res-back-kicker">Back to script</span><span className="res-back-title">{data?.title ?? 'Your script'}</span></span>
          </Link>
        ) : <span className="res-back-desk res-spacer" />}
        <ol className="res-steps" aria-label="Steps">
          <li className="res-step res-step-done">✓ Record</li><li aria-hidden className="res-step-line" />
          <li className="res-step res-step-done">✓ Check &amp; edit</li><li aria-hidden className="res-step-line" />
          <li className="res-step res-step-done">✓ Post</li><li aria-hidden className="res-step-line" />
          <li className="res-step res-step-now" aria-current="step">Results</li>
        </ol>
        <span className="res-back-desk res-spacer" />
        <Link to="/calendar" aria-label="Back" className="res-back-phone"><Chevron /></Link>
        <span className="res-phone-title">How it did</span>
      </header>

      <main className="res-main">
        <section className="res-col">
          <div className="res-head">
            {posted && <span className="res-posted">{postedLabel(posted)}</span>}
            <h1 className="res-h1">How it did</h1>
          </div>

          {state === 'loading' && <p className="res-note" role="status">Loading…</p>}
          {state === 'error' && <p className="res-note res-note-bad" role="alert">Could not load this post's numbers. Try again in a moment.</p>}
          {state === 'missing' && <p className="res-note">This post was not found. <Link to="/calendar" className="res-link">Back to the calendar</Link></p>}
          {state === 'ready' && data && !data.siblings.length && (
            <p className="res-note" data-testid="res-not-posted">This video is not posted yet, so there are no numbers yet.</p>
          )}

          {state === 'ready' && data && data.siblings.length > 0 && (
            <>
              {data.siblings.length > 1 && (
                <div role="tablist" className="res-tabs">
                  {[{ id: 'all', t: 'All' }, ...data.siblings.map((p) => ({ id: p.platform, t: platformName(p.platform) }))].map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className="res-tab">{t.t}</button>
                  ))}
                </div>
              )}
              {stats.length ? (
                <div className="res-stats" data-testid="res-stats">
                  {stats.map((s) => (
                    <div key={s.label} className="res-card res-stat"><span className="res-stat-v">{compactNumber(s.v)}</span><span className="res-stat-k">{s.label}</span></div>
                  ))}
                </div>
              ) : (
                <p className="res-note" data-testid="res-empty">No numbers yet. They arrive a few hours after posting.</p>
              )}
              {stats.length > 0 && bars.length >= 2 && (
                <div className="res-card res-chart" data-testid="res-chart">
                  <b className="res-chart-title">Views over the first 3 days</b>
                  <div className="res-bars" role="img" aria-label={`Views gained every 6 hours: ${bars.join(', ')}`}>
                    {bars.map((b, i) => <span key={i} className={i === peak ? 'res-bar res-bar-peak' : 'res-bar'} style={{ height: `${Math.max(3, (b / max) * 100)}%` }} />)}
                  </div>
                  <span className="res-chart-note">Peaked {peak * 6}–{(peak + 1) * 6} hours after posting.</span>
                </div>
              )}
            </>
          )}
        </section>
        {state === 'ready' && (view?.comments.length ?? 0) > 0 && (
          <section className="res-col res-side" data-testid="res-comments">
            <h2 className="res-h2">Comments</h2>
            <ul className="res-comments">
              {view!.comments.map((c) => (
                <li key={c.id} className="res-card res-comment">
                  {c.username && <span className="res-comment-who">{c.username}</span>}
                  <span className="res-comment-q">“{c.text}”</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  )
}

function Chevron() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
}
