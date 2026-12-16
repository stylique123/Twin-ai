// POST — the Post (desktop) and MPost (phone) boards: "Schedule a post".
//
// Everything here is real data or a real call. Accounts are the creator's
// `platform_connections`; the caption is the plan's own; scheduling writes one
// `posts` row per account (`schedulePosts`) and the `publish_due` cron posts
// the connected ones. What the server cannot do yet is left off the screen
// (see the PR's "Backend needed"):
//   - the "WHY THURSDAY 7:30 PM" card: nothing measures when her audience is on,
//   - Facebook: the `social` function has no Facebook adapter.
// "Best time" is offered only when the plan's `best_time` reads as a clock time.
// Two paths (owner 16 Dec): connected = Post now / Schedule, then Scheduled
// (change or cancel); not connected = Connect an account, or "I posted it
// myself" + her link. Views show only once a view-check row exists.
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import {
  getGeneration, listConnections, logEvent, startConnect, schedulePost, schedulePosts, listPosts, movePosts, deletePost, listPostViewChecks,
  resolveFinishedOutputsResult, getOutputBundle, loadCapabilities, approvalState, approvalBlockReason,
  parseBestTime, nextOccurrence, toDateInputValue, toTimeInputValue,
  type PlatformConnection, type Post as PostRow, type PostViewCheck,
} from '../lib/api'
import type { Generation, Platform, FinishedOutput } from '../lib/types'
import { cn } from '../lib/cn'
import IPostedIt from '../components/IPostedIt'
import '../styles/onboarding.css'
import '../styles/post.css'

const PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin']
const NAME: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn' }
const ICON: Record<string, string> = {
  tiktok: 'M15 3v10.5a3.5 3.5 0 1 1-3.5-3.5M15 3c.5 2.5 2.3 4 5 4',
  instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  youtube: 'M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM10 9l5 3-5 3z',
  linkedin: 'M4 4h16v16H4zM8 10v6M8 7v.01M12 16v-6M12 13a2 2 0 0 1 4 0v3',
}
// Each platform's own published caption limit: a fact about the platform, not
// advice. Moved here from the script screen's old per-platform rows.
const CAPTION_LIMIT: Record<string, number> = { instagram: 2200, tiktok: 2200, youtube: 5000, linkedin: 3000 }

type When = 'now' | 'pick'

function whenLabel(d: Date, now = new Date()): string {
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
  const sameDay = d.toDateString() === now.toDateString()
  return `${sameDay ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' })} ${time}`
}
function localInput(d: Date): string {
  return `${toDateInputValue(d)}T${toTimeInputValue({ hour: d.getHours(), minute: d.getMinutes() })}`
}
function duration(ms: number | null | undefined): string | null {
  if (!ms || ms <= 0) return null
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
/** The plan's caption with its hashtags, skipping any already in the text. */
function planCaption(g: Generation | null, platform: string | undefined): string {
  const plan = g?.blueprint?.publish_plan ?? []
  const pp = plan.find((x) => x.platform === platform) ?? plan[0]
  if (!pp?.caption) return ''
  const tags = (pp.hashtags ?? []).map((t) => (t.startsWith('#') ? t : `#${t}`)).filter((t) => !pp.caption.includes(t))
  return tags.length ? `${pp.caption} ${tags.join(' ')}` : pp.caption
}

function PlatIcon({ p }: { p: string }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={ICON[p] ?? ICON.tiktok} />
    </svg>
  )
}

export default function Post() {
  const { id = '' } = useParams()
  const [gen, setGen] = useState<Generation | null>(null)
  const [finished, setFinished] = useState<FinishedOutput | null>(null)
  const [looked, setLooked] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [video, setVideo] = useState<{ url: string; cover: string | null; ms: number | null } | null>(null)
  const [needsApproval, setNeedsApproval] = useState<boolean | null>(null)
  const [conns, setConns] = useState<PlatformConnection[] | null>(null)

  const [tick, setTick] = useState<Record<string, boolean> | null>(null)
  const [yt, setYt] = useState<string | null>(null)
  const [caption, setCaption] = useState<string | null>(null)
  const [when, setWhen] = useState<When | null>(null)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [mine, setMine] = useState<PostRow[]>([])
  const [checks, setChecks] = useState<PostViewCheck[]>([])
  const [unconfigured, setUnconfigured] = useState(false)
  const [connBusy, setConnBusy] = useState<string | null>(null)
  const [selfPosted, setSelfPosted] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editAt, setEditAt] = useState('')
  const [rowBusy, setRowBusy] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    getGeneration(id)
      .then((g) => {
        if (!live) return
        if (!g) { setNotFound(true); return }
        setGen(g)
        resolveFinishedOutputsResult([g])
          .then((r) => {
            if (!live) return
            const out = r.outputs.get(g.id) ?? null
            setFinished(out); setLooked(true)
            if (out?.editProjectId) {
              getOutputBundle(out.editProjectId)
                .then((b) => { if (live && b.state === 'ready') setVideo({ url: b.output.videoUrl, cover: b.output.coverUrl, ms: b.output.durationMs }) })
                .catch(() => {})
            }
          })
          .catch(() => { if (live) setLooked(true) })
        loadCapabilities(g.id).then((c) => { if (live) setNeedsApproval(c.needs_approval.value) }).catch(() => {})
      })
      .catch(() => { if (live) setNotFound(true) })
    listPosts().then((all) => {
      if (!live) return
      const rows = all.filter((p) => p.generation_id === id)
      setMine(rows)
      void listPostViewChecks(rows.filter((r) => r.status === 'posted').map((r) => r.id)).then((c) => { if (live) setChecks(c) })
    }).catch(() => {})
    listConnections().then((c) => { if (live) setConns(c) }).catch(() => { if (live) setConns([]) })
    return () => { live = false }
  }, [id])

  const connOf = (p: string) => conns?.find((c) => c.platform === p) ?? null
  // Ticked by default: every account she has connected. Nothing she hasn't.
  const ticks = tick ?? Object.fromEntries(PLATFORMS.map((p) => [p, !!connOf(p)]))
  const chosen = PLATFORMS.filter((p) => ticks[p])
  const n = chosen.length

  const title = ((gen?.selected_hook || gen?.blueprint?.hook_options?.[0] || '').trim()) || gen?.blueprint?.reference_read?.format_label || ''
  const ytValue = yt ?? title.slice(0, 100)
  const planText = planCaption(gen, chosen[0])
  const captionValue = caption ?? planText
  const fromPlan = caption === null && planText !== ''
  const overLimit = chosen.map((p) => ({ p, limit: CAPTION_LIMIT[p] })).find((x) => captionValue.length > x.limit) ?? null

  // The plan's suggested time, only when it reads as a clock time.
  const best = useMemo(() => {
    const raw = gen?.blueprint?.publish_plan?.find((x) => x.platform === chosen[0])?.best_time ?? gen?.blueprint?.publish_plan?.[0]?.best_time
    const c = parseBestTime(raw)
    return c ? nextOccurrence(c, new Date()) : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gen, chosen[0]])
  const whenValue: When = when ?? 'now'
  const pickDate = pick ? new Date(pick) : null
  const past = whenValue === 'pick' && !!pickDate && pickDate.getTime() <= Date.now()
  const at: Date | null = whenValue === 'now' ? null : pickDate

  const approvalBlock = approvalBlockReason(needsApproval, approvalState(gen, finished))
  const ytMissing = ticks.youtube && !ytValue.trim()
  const canGo = n > 0 && !past && !(whenValue === 'pick' && !pickDate) && !approvalBlock && !ytMissing && !busy
  const cta = whenValue === 'now' ? `Post now on ${n}${n === 1 ? ' account' : ' accounts'}` : `Schedule on ${n}${n === 1 ? ' account' : ' accounts'}`

  const go = async () => {
    if (!canGo) return
    setBusy(true); setErr(null)
    try {
      const when = at ?? new Date()
      // One account without a title is the single-row call; several, or
      // YouTube (which needs its title), go through the composer call.
      const rows = n === 1 && !ticks.youtube
        ? [await schedulePost({ generationId: id, platform: chosen[0], scheduledFor: when.toISOString(), caption: captionValue })]
        : await schedulePosts({
          generationId: id, platforms: chosen, scheduledFor: when.toISOString(),
          caption: captionValue, title: ticks.youtube ? ytValue : undefined,
        })
      for (const p of chosen) void logEvent('post_scheduled', { platform: p, generation_id: id })
      setMine((m) => [...rows, ...m])
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not schedule. Try again.')
    } finally { setBusy(false) }
  }

  const connect = async (p: string) => {
    setConnBusy(p); setErr(null)
    try {
      const r = await startConnect(p)
      if (r.url) { window.location.href = r.url; return }
      if (r.unconfigured) { setUnconfigured(true); return }
      setErr('Could not start the connection. Try again.')
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not connect.') }
    finally { setConnBusy(null) }
  }

  const changeTime = async (row: PostRow) => {
    const d = editAt ? new Date(editAt) : null
    if (!d || d.getTime() <= Date.now()) { setErr('Pick a later time.'); return }
    setRowBusy(row.id); setErr(null)
    try {
      await movePosts([row.id], d.toISOString())
      setMine((m) => m.map((r) => (r.id === row.id ? { ...r, scheduled_for: d.toISOString() } : r)))
      setEditId(null)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not change the time. Try again.') }
    finally { setRowBusy(null) }
  }
  const cancelRow = async (row: PostRow) => {
    setRowBusy(row.id); setErr(null)
    try { await deletePost(row.id); setMine((m) => m.filter((r) => r.id !== row.id)) }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not cancel. Try again.') }
    finally { setRowBusy(null) }
  }

  if (notFound) return <Navigate to="/history" replace />
  if (looked && !finished) return <Navigate to={`/result/${id}`} replace />
  if (!gen || !looked || conns === null) {
    return (
      <main className="pst grid place-items-center bg-ink text-sand">
        <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" />
      </main>
    )
  }

  const noconn = conns.length === 0
  const nokey = unconfigured
  const normal = !noconn && !nokey
  const dur = duration(video?.ms)

  const live = mine
  const waiting = live.filter((r) => r.status === 'scheduled' || r.status === 'outstand_queued' || r.status === 'posting')
  const postedRows = live.filter((r) => r.status === 'posted')
  const failedRows = live.filter((r) => r.status === 'failed')
  const hasPosts = live.length > 0
  const showForm = normal && waiting.length === 0

  const whens: { k: When; t: string; sub: string }[] = [
    { k: 'now', t: 'Post now', sub: 'As soon as it’s ready' },
    { k: 'pick', t: 'Schedule', sub: pickDate ? whenLabel(pickDate) : 'Pick a day and time' },
  ]

  /* ─── Pieces shared by both layouts ─── */
  const accounts = (mobile: boolean) => (
    <div className={cn('flex flex-col', mobile ? 'gap-[6px]' : 'gap-2')}>
      <span className="pst-lbl">WHERE</span>
      <div className={cn(mobile ? 'flex flex-col gap-[6px]' : 'grid grid-cols-2 gap-2')}>
        {PLATFORMS.map((p) => {
          const on = !!ticks[p]
          const c = connOf(p)
          const handle = c ? (c.username ? (c.username.startsWith('@') ? c.username : `@${c.username}`) : c.account_label) || NAME[p] : 'Not connected yet'
          const box = (
            <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center border-[1.5px] font-black text-ink', mobile ? 'h-5 w-5 rounded-[6px] text-[12px]' : 'h-[18px] w-[18px] rounded-[5px] text-[12px]')}
              style={{ borderColor: on ? '#65E5D8' : 'rgba(255,255,255,0.25)', background: on ? '#65E5D8' : 'transparent' }}>{on ? '✓' : ''}</span>
          )
          return (
            <button key={p} type="button" role="checkbox" aria-checked={on}
              onClick={() => { setTick({ ...ticks, [p]: !on }) }}
              className={cn('pst-row flex items-center rounded-[12px] border bg-card px-3 py-[11px] text-left text-cream', mobile ? 'gap-3' : 'gap-[10px]')}
              style={{ borderColor: on ? 'rgba(101,229,216,0.35)' : 'rgba(255,255,255,0.07)' }}>
              {!mobile && box}
              <PlatIcon p={p} />
              <span className="flex min-w-0 flex-grow flex-col">
                <span className="text-[14px] font-semibold">{NAME[p]}</span>
                <span className="truncate text-[12px]" style={{ color: c ? '#8D8475' : '#FFCB85' }}>{handle}</span>
              </span>
              {mobile && box}
            </button>
          )
        })}
      </div>
      {!mobile && <span className="text-[12px] text-[#6E675C]">Ticked but not connected? It posts automatically once you connect.</span>}
    </div>
  )

  const form = (mobile: boolean) => (
    <div className="flex flex-col gap-[18px]">
      {accounts(mobile)}
      {ticks.youtube && (
        <label className="flex flex-col gap-[6px]">
          <span className="flex justify-between"><span className="pst-lbl">YOUTUBE TITLE</span><span className="text-[12px] text-[#6E675C]">{ytValue.length} / 100</span></span>
          <input className="pst-fld" value={ytValue} onChange={(e) => setYt(e.target.value.slice(0, 100))} />
        </label>
      )}
      <label className="flex flex-col gap-[6px]">
        <span className="flex justify-between">
          <span className="pst-lbl">CAPTION</span>
          {!mobile && fromPlan && <span className="text-[12px] text-[#6E675C]">Written in your voice · edit freely</span>}
        </span>
        <textarea className="pst-fld resize-none leading-[1.5]" rows={3} value={captionValue} onChange={(e) => setCaption(e.target.value)} />
        {overLimit && <span className="text-[12px] text-amber">{captionValue.length.toLocaleString()} / {overLimit.limit.toLocaleString()} characters — the end will be cut off on {NAME[overLimit.p]}.</span>}
      </label>
      <div className={cn('flex flex-col', mobile ? 'gap-[6px]' : 'gap-2')}>
        <span className="pst-lbl">WHEN</span>
        <div className={cn('flex', mobile ? 'gap-[6px]' : 'gap-2')}>
          {whens.map((w) => {
            const sel = w.k === whenValue
            return (
              <button key={w.k} type="button" aria-pressed={sel} onClick={() => setWhen(w.k)}
                className={cn('pst-row flex flex-1 flex-col gap-[2px] rounded-[12px] border text-left text-cream', mobile ? 'px-[10px] py-[9px]' : 'px-3 py-[10px]')}
                style={{ borderColor: sel ? 'rgba(255,91,123,0.6)' : 'rgba(255,255,255,0.09)', background: sel ? 'rgba(255,91,123,0.08)' : 'transparent' }}>
                <span className={cn('flex items-center gap-[6px] font-semibold', mobile ? 'text-[13px]' : 'text-[13.5px]')}>
                  {w.t}
                </span>
                <span className="text-[12px] text-label">{w.sub}</span>
              </button>
            )
          })}
        </div>
        {whenValue === 'pick' && (
          <>
            <input type="datetime-local" aria-label="Day and time" className={cn('pst-fld pst-pop', past && 'pst-bad')} value={pick} min={localInput(new Date())} onChange={(e) => setPick(e.target.value)} />
            {best && <button type="button" onClick={() => setPick(localInput(best))} className="pst-text self-start border-0 bg-transparent p-0 text-[12.5px] text-[#8FEDE3] underline">Use the best time: {whenLabel(best)}</button>}
          </>
        )}
        {past && <span className="pst-pop text-[13px] text-[#FF8FA4]">That time has already passed. Pick a later one.</span>}
      </div>
      {approvalBlock && <span className="text-[13px] text-amber">{approvalBlock}</span>}
      {err && <span className="text-[13px] text-[#FF8FA4]">{err}</span>}
    </div>
  )

  const viewsOf = (postId: string) => checks.filter((c) => c.post_id === postId && c.views !== null)
  const postsBlock = (mobile: boolean) => hasPosts && (
    <div className={cn('pst-pop flex flex-col', mobile ? 'gap-2' : 'gap-[10px]')}>
      {waiting.length > 0 && <span className="pst-lbl">SCHEDULED</span>}
      {waiting.map((row) => {
        const c = connOf(row.platform)
        const name = NAME[row.platform] ?? row.platform
        const when = row.scheduled_for ? whenLabel(new Date(row.scheduled_for)) : ''
        const needConn = !c || c.status !== 'connected'
        return (
          <div key={row.id} className={cn('flex flex-col gap-2', mobile ? 'rounded-[12px] bg-card p-3' : 'pst-card px-[14px] py-[13px]')}>
            <span className="flex items-start gap-[10px]">
              <span className="mt-[5px] h-2 w-2 shrink-0 rounded-[9px]" style={{ background: needConn ? '#FFB347' : '#65E5D8' }} />
              <span className="flex flex-grow flex-col gap-[2px]">
                <span className="text-[14px] font-semibold">{name} · {when}</span>
                <span className="text-[12px] text-label">{needConn ? `Connect ${name} so we can post it` : row.status === 'posting' ? 'Posting now' : 'Scheduled. We post it for you.'}</span>
              </span>
            </span>
            {needConn && (
              <button type="button" onClick={() => connect(row.platform)} disabled={connBusy !== null} className="pst-btnG self-start px-3 py-[7px] text-[12.5px]">
                {connBusy === row.platform ? <Loader2 className="h-4 w-4 animate-spin" /> : `Connect ${name}`}
              </button>
            )}
            {editId === row.id ? (
              <span className="flex flex-col gap-2">
                <input type="datetime-local" aria-label="New day and time" className="pst-fld" value={editAt} min={localInput(new Date())} onChange={(e) => setEditAt(e.target.value)} />
                <span className="flex gap-2">
                  <button type="button" onClick={() => void changeTime(row)} disabled={rowBusy === row.id} className="pst-btnL px-3 py-[7px] text-[12.5px]">Save time</button>
                  <button type="button" onClick={() => setEditId(null)} className="pst-text border-0 bg-transparent text-[12.5px] text-label">Never mind</button>
                </span>
              </span>
            ) : row.status === 'scheduled' && (
              <span className="flex gap-3 text-[12.5px]">
                <button type="button" onClick={() => { setEditId(row.id); setEditAt(row.scheduled_for ? localInput(new Date(row.scheduled_for)) : '') }} className="pst-text border-0 bg-transparent p-0 text-cream underline">Change time</button>
                <button type="button" onClick={() => void cancelRow(row)} disabled={rowBusy === row.id} className="pst-text border-0 bg-transparent p-0 text-[#FF8FA4] underline">Cancel post</button>
              </span>
            )}
          </div>
        )
      })}
      {failedRows.map((row) => (
        <div key={row.id} className={cn('flex flex-col gap-1', mobile ? 'rounded-[12px] bg-card p-3' : 'pst-card px-[14px] py-[13px]')}>
          <span className="text-[14px] font-semibold text-[#FF8FA4]">{NAME[row.platform] ?? row.platform} did not post</span>
          {row.error && <span className="text-[12px] text-label">{row.error}</span>}
          <button type="button" onClick={() => void cancelRow(row)} disabled={rowBusy === row.id} className="pst-text self-start border-0 bg-transparent p-0 text-[12.5px] text-cream underline">Remove it and try again</button>
        </div>
      ))}
      {postedRows.map((row) => (
        <div key={row.id} className={cn('flex flex-col gap-1', mobile ? 'rounded-[12px] bg-card p-3' : 'pst-card px-[14px] py-[13px]')}>
          <span className="text-[14px] font-semibold text-[#8FEDE3]">✓ Posted on {NAME[row.platform] ?? row.platform}</span>
          {viewsOf(row.id).map((c) => (
            <span key={c.day} className="text-[12.5px] text-label">{c.views!.toLocaleString()} views · checked {c.day} {c.day === 1 ? 'day' : 'days'} after you posted</span>
          ))}
        </div>
      ))}
      {err && <span className="text-[13px] text-[#FF8FA4]">{err}</span>}
      <Link to="/history" className="pst-link pst-text self-start text-[13px] text-[#B7AE9F]">See how it did after posting →</Link>
    </div>
  )

  // Not connected, or posted by hand: ONE path. Her link, so views can find the video.
  const manual = (mobile: boolean) => selfPosted
    ? <span className="pst-pop text-[14px] font-semibold text-[#8FEDE3]">✓ Saved. We check your views 1, 3 and 7 days after you post.</span>
    : (
      <IPostedIt generationId={id} onPosted={() => { setSelfPosted(true); void listPosts().then((all) => setMine(all.filter((p) => p.generation_id === id))) }}
        trigger="I posted it myself"
        triggerClassName={cn('pst-text border-0 bg-transparent text-[13px] text-[#B7AE9F] underline', mobile ? 'p-[6px] self-center' : 'self-start px-1')} />
    )

  const download = video?.url
    ? <a href={video.url} download className="pst-btnL">Download video</a>
    : null

  return (
    <main className="pst relative overflow-clip bg-ink font-sans leading-[normal] text-cream">
      {/* ─── Phone (MPost) ─── */}
      <div className="flex h-[100dvh] flex-col lg:hidden">
        <header className="pst-head flex items-center gap-[10px] px-4 pb-[10px]">
          <Link to={`/result/${id}`} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-white/[0.05] text-cream">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          </Link>
          <h1 className="m-0 flex-grow text-[16px] font-bold">Post your video</h1>
        </header>
        <div className="flex min-h-0 flex-grow flex-col gap-[18px] overflow-y-auto px-5 pb-4 pt-1">
          <div className="flex items-center gap-3">
            <div className="h-[100px] w-14 shrink-0 overflow-hidden rounded-[12px] bg-placeholder bg-cover bg-center"
              style={video?.cover ? { backgroundImage: `url(${video.cover})` } : undefined} />
            <span className="flex flex-grow flex-col gap-[3px]">
              <b className="text-[15px]">{title}</b>
              <span className="text-[12.5px] text-label">{dur ? `Finished · ${dur} · from your Library` : 'Finished · from your Library'}</span>
            </span>
          </div>
          {nokey && (
            <div className="flex flex-col gap-[6px] rounded-[16px] bg-card p-4">
              <b className="text-[15px]">Posting service is not configured</b>
              <span className="text-[13.5px] leading-[1.45] text-[#B7AE9F]">You can still download it and post it yourself.</span>
              {download && <span className="mt-1 flex">{download}</span>}
            </div>
          )}
          {noconn && (
            <div className="flex flex-col gap-2 rounded-[16px] bg-card p-4">
              <b className="text-[15px]">Connect an account</b>
              <span className="text-[13.5px] leading-[1.45] text-[#B7AE9F]">Connect once. After that, posting is one tap. Or post it yourself and paste the link below.</span>
              <Link to="/calendar" className="pst-btnL p-[11px]">Connect an account</Link>
            </div>
          )}
          {showForm && form(true)}
          {postsBlock(true)}
        </div>
        <div className="pst-foot flex flex-col gap-2 border-t border-white/[0.05] px-5 pt-3">
          {showForm && (
            <button type="button" onClick={go} disabled={!canGo}
              className="ob-cta ob-gbtn min-h-11 rounded-[14px] border-0 p-[15px] text-[16px] font-bold text-ink disabled:opacity-40">
              {busy ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : cta}
            </button>
          )}
          {manual(true)}
        </div>
      </div>

      {/* ─── Desktop (Post) ─── */}
      <div className="relative hidden min-h-[100dvh] flex-col lg:flex">
        <div aria-hidden="true" className="pst-aur pointer-events-none absolute left-[-200px] top-[-200px] h-[720px] w-[720px] rounded-full" />
        <header className="relative z-[3] flex h-[68px] shrink-0 items-center justify-between border-b border-white/[0.06] px-10">
          <Link to={`/result/${id}`} className="pst-text flex w-[340px] items-center gap-[10px] text-cream no-underline">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
            <span className="flex min-w-0 flex-col">
              <span className="text-[12px] text-label">Back to script</span>
              <span className="truncate text-[14px] font-semibold">{title}</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <span className="rounded-full bg-[rgba(101,229,216,0.12)] px-3 py-[6px] text-[#8FEDE3]">✓ Record</span>
            <span className="h-px w-[18px] bg-white/[0.15]" />
            <span className="rounded-full bg-[rgba(101,229,216,0.12)] px-3 py-[6px] text-[#8FEDE3]">✓ Check &amp; edit</span>
            <span className="h-px w-[18px] bg-white/[0.15]" />
            <span className="rounded-full bg-white/[0.08] px-3 py-[6px] text-cream" aria-current="step">Post</span>
            <span className="h-px w-[18px] bg-white/[0.15]" />
            <span className="px-3 py-[6px] text-[#6E675C]">Results</span>
          </div>
          <span className="w-[340px]" />
        </header>
        <div className="relative z-[1] flex min-h-0 flex-grow justify-center gap-11 px-10 py-[30px]">
          <section className="flex w-[250px] shrink-0 flex-col gap-3">
            <div className="relative h-[444px] w-[250px] overflow-hidden rounded-[22px] border border-white/[0.08] bg-placeholder">
              {video?.url
                ? <video src={video.url} poster={video.cover ?? undefined} controls playsInline preload="metadata" className="h-full w-full object-cover" />
                : video?.cover ? <img src={video.cover} alt="" className="h-full w-full object-cover" /> : null}
              <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/55 px-[9px] py-1 text-[12px] font-semibold">{dur ? `Finished · ${dur}` : 'Finished'}</span>
            </div>
            <span className="text-[12.5px] text-label">From your Library</span>
          </section>

          <section className="flex w-[560px] flex-col gap-[18px]">
            <div className="flex flex-col gap-[6px]">
              <h1 className="m-0 text-[34px] font-bold tracking-[-0.03em]">Post your video</h1>
              <p className="m-0 text-[14.5px] text-[#B7AE9F]">Post it now or pick a day and time. No link needed.</p>
            </div>
            {nokey && (
              <div className="pst-card pst-pop flex flex-col gap-2 p-5">
                <b className="text-[16px]">Posting service is not configured</b>
                <span className="text-[14px] leading-[1.5] text-[#B7AE9F]">Scheduling isn’t set up on this workspace yet. You can still download the video and post it yourself.</span>
                <span className="mt-1 flex gap-2">
                  {download}
                </span>
              </div>
            )}
            {noconn && (
              <div className="pst-card pst-pop flex flex-col gap-2 p-5">
                <b className="text-[16px]">Connect an account, or post it yourself</b>
                <span className="text-[14px] leading-[1.5] text-[#B7AE9F]">Connect TikTok, Instagram, YouTube or LinkedIn once. After that, posting is one click. Posted it by hand? Paste your link and we check your views.</span>
                <Link to="/calendar" className="pst-btnL mt-1 self-start">Connect an account</Link>
              </div>
            )}
            {normal && (
              <>
                {form(false)}
                {showForm && (
                  <div className="flex items-center gap-[14px]">
                    <button type="button" onClick={go} disabled={!canGo}
                      className="ob-cta ob-gbtn min-h-11 flex-grow rounded-[14px] border-0 p-[15px] text-[15.5px] font-bold text-ink disabled:opacity-40">
                      {busy ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : cta}
                    </button>
                  </div>
                )}
              </>
            )}
            {manual(false)}
          </section>

          <aside className="flex w-[330px] shrink-0 flex-col gap-[14px]">
            {postsBlock(false)}
          </aside>
        </div>
      </div>
    </main>
  )
}
