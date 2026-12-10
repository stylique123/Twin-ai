// POST — the Post (desktop) and MPost (phone) boards: "Schedule a post".
//
// Everything here is real data or a real call. Accounts are the creator's
// `platform_connections`; the caption is the plan's own; scheduling writes one
// `posts` row per account (`schedulePosts`) and the `publish_due` cron posts
// the connected ones. What the server cannot do yet is left off the screen
// (see the PR's "Backend needed"):
//   - the "WHY THURSDAY 7:30 PM" card: nothing measures when her audience is on,
//   - "Change time" on a queued post: there is no call to move a scheduled post,
//   - Facebook: the `social` function has no Facebook adapter.
// "Best time" is offered only when the plan's `best_time` reads as a clock time.
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import {
  getGeneration, listConnections, logEvent, startConnect, schedulePost, schedulePosts, markPosted,
  resolveFinishedOutputsResult, getOutputBundle, loadCapabilities, approvalState, approvalBlockReason,
  parseBestTime, nextOccurrence, toDateInputValue, toTimeInputValue,
  type PlatformConnection, type Post as PostRow,
} from '../lib/api'
import type { Generation, Platform, FinishedOutput } from '../lib/types'
import { cn } from '../lib/cn'
import { checkPostLink } from '../lib/postLink'
import '../styles/onboarding.css'
import '../styles/post.css'

const PLATFORMS: Platform[] = ['tiktok', 'instagram', 'youtube', 'linkedin']
const NAME: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn' }
const LINK_HINT: Record<string, string> = {
  tiktok: 'https://www.tiktok.com/@you/video/…',
  instagram: 'https://www.instagram.com/reel/…',
  youtube: 'https://youtube.com/shorts/…',
  linkedin: 'https://www.linkedin.com/feed/update/…',
}
const ICON: Record<string, string> = {
  tiktok: 'M15 3v10.5a3.5 3.5 0 1 1-3.5-3.5M15 3c.5 2.5 2.3 4 5 4',
  instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  youtube: 'M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM10 9l5 3-5 3z',
  linkedin: 'M4 4h16v16H4zM8 10v6M8 7v.01M12 16v-6M12 13a2 2 0 0 1 4 0v3',
}
// Where "Post it yourself" sends her: each platform's own upload page.
const UPLOAD_URL: Record<string, string> = {
  tiktok: 'https://www.tiktok.com/upload',
  instagram: 'https://www.instagram.com/',
  youtube: 'https://studio.youtube.com/',
  linkedin: 'https://www.linkedin.com/feed/',
}

// Each platform's own published caption limit: a fact about the platform, not
// advice. Moved here from the script screen's old per-platform rows.
const CAPTION_LIMIT: Record<string, number> = { instagram: 2200, tiktok: 2200, youtube: 5000, linkedin: 3000 }

type When = 'best' | 'now' | 'pick'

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
  const [scheduled, setScheduled] = useState<{ rows: PostRow[]; at: Date } | null>(null)
  const [unconfigured, setUnconfigured] = useState(false)
  const [connBusy, setConnBusy] = useState<string | null>(null)
  // "Post it yourself": 0 closed, 1 explained, 2 app opened, 3 marked as posted.
  const [man, setMan] = useState(0)
  const [copied, setCopied] = useState(false)
  const [manBusy, setManBusy] = useState(false)
  const [postLink, setPostLink] = useState('')
  const [linkErr, setLinkErr] = useState<string | null>(null)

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
  const whenValue: When = when ?? (best ? 'best' : 'now')
  const pickDate = pick ? new Date(pick) : null
  const past = whenValue === 'pick' && !!pickDate && pickDate.getTime() <= Date.now()
  const at: Date | null = whenValue === 'best' ? best : whenValue === 'now' ? null : pickDate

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
      setScheduled({ rows, at: when })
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

  // "Post it yourself" uses the first ticked account, else the first one.
  const manPlat = chosen[0] ?? PLATFORMS[0]
  const openApp = async () => {
    let ok = false
    try { await navigator.clipboard.writeText(captionValue); ok = true } catch { ok = false }
    setCopied(ok)
    window.open(UPLOAD_URL[manPlat], '_blank', 'noopener')
    setMan(2)
  }
  const markAsPosted = async () => {
    const link = checkPostLink(postLink, manPlat)
    if (!link.ok) { setLinkErr(link.reason); return }
    setLinkErr(null)
    setManBusy(true); setErr(null)
    try {
      await markPosted({ generationId: id, platform: manPlat, caption: captionValue, externalUrl: link.url ?? undefined })
      void logEvent('post_logged', { platform: manPlat, generation_id: id, has_link: link.url !== null })
      setMan(3)
    }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not save that. Try again.') }
    finally { setManBusy(false) }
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

  const status = (scheduled?.rows ?? []).map((row) => {
    const c = connOf(row.platform)
    const k: 'q' | 'att' | 'wait' = c?.status === 'connected' ? 'q' : c ? 'att' : 'wait'
    const name = NAME[row.platform] ?? row.platform
    return {
      key: row.id, platform: row.platform, k,
      t: k === 'q' ? `Queued with ${name}` : k === 'att' ? `Your ${name} connection expired` : `Waiting for you to connect ${name}`,
      sub: k === 'q' ? whenLabel(scheduled!.at) : k === 'att' ? 'Reconnect, then we post it' : 'Posts automatically once connected',
      dot: k === 'q' ? '#65E5D8' : k === 'att' ? '#FF5B7B' : '#FFB347',
      fixLbl: k === 'att' ? `Reconnect ${name}` : `Connect ${name}`,
    }
  })
  const attN = status.filter((x) => x.k !== 'q').length

  const whens: { k: When; t: string; sub: string }[] = [
    ...(best ? [{ k: 'best' as When, t: 'Best time', sub: whenLabel(best) }] : []),
    { k: 'now', t: 'Right now', sub: 'As soon as it’s ready' },
    { k: 'pick', t: 'Pick a time', sub: pickDate ? whenLabel(pickDate) : '' },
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
                  {w.t}{w.k === 'best' && !mobile && <span className="h-[6px] w-[6px] rounded-[9px] bg-teal" />}
                </span>
                <span className="text-[12px] text-label">{w.sub}</span>
              </button>
            )
          })}
        </div>
        {whenValue === 'pick' && (
          <input type="datetime-local" aria-label="Date and time" className={cn('pst-fld pst-pop', past && 'pst-bad')} value={pick} min={localInput(new Date())} onChange={(e) => setPick(e.target.value)} />
        )}
        {past && <span className="pst-pop text-[13px] text-[#FF8FA4]">That time has already passed. Pick a later one.</span>}
      </div>
      {approvalBlock && <span className="text-[13px] text-amber">{approvalBlock}</span>}
      {err && <span className="text-[13px] text-[#FF8FA4]">{err}</span>}
    </div>
  )

  const statusBlock = (mobile: boolean) => scheduled && (
    <div className={cn('pst-pop flex flex-col', mobile ? 'gap-2' : 'gap-[10px]')}>
      <span className="flex items-center justify-between">
        <span className="pst-lbl">STATUS</span>
        {!mobile && (attN > 0
          ? <span className="rounded-full bg-[rgba(255,91,123,0.12)] px-[9px] py-[3px] text-[12px] font-semibold text-[#FF8FA4]">{attN}{attN === 1 ? ' needs attention' : ' need attention'}</span>
          : <span className="text-[12px] font-semibold text-[#8FEDE3]">All set</span>)}
      </span>
      {status.map((x) => (
        <div key={x.key} className={cn(mobile ? 'flex items-center gap-[10px] rounded-[12px] bg-card p-3' : 'pst-card flex flex-col gap-2 px-[14px] py-[13px]')}>
          <span className={cn('flex gap-[10px]', mobile ? 'flex-grow items-center' : 'items-start')}>
            <span className={cn('h-2 w-2 shrink-0 rounded-[9px]', !mobile && 'mt-[5px]')} style={{ background: x.dot }} />
            <span className="flex flex-grow flex-col gap-[2px]">
              <span className={cn('font-semibold', mobile ? 'text-[13.5px]' : 'text-[14px]')}>{x.t}</span>
              <span className="text-[12px] text-label">{x.sub}</span>
            </span>
          </span>
          {x.k !== 'q' && (
            <span className={cn(!mobile && 'pl-[18px]')}>
              <button type="button" onClick={() => connect(x.platform)} disabled={connBusy !== null}
                className={cn(x.k === 'att' ? 'pst-btnL' : 'pst-btnG', 'px-3 py-[7px] text-[12.5px]')}>
                {connBusy === x.platform ? <Loader2 className="h-4 w-4 animate-spin" /> : mobile ? (x.k === 'att' ? 'Reconnect' : 'Connect') : x.fixLbl}
              </button>
            </span>
          )}
        </div>
      ))}
      <Link to="/history" className="pst-link pst-text self-start text-[13px] text-[#B7AE9F]">See how it did after posting →</Link>
    </div>
  )

  const manual = (mobile: boolean) => (
    <>
      {man === 1 && (
        <div className={cn('pst-pop flex flex-col', mobile ? 'gap-2 rounded-[16px] bg-card p-4' : 'pst-card gap-[10px] p-[18px]')}>
          <b className="text-[15px]">Post it yourself</b>
          <span className={cn('leading-[1.5] text-[#B7AE9F]', mobile ? 'text-[13px]' : 'text-[13.5px]')}>
            {mobile ? 'We open the app and copy your caption. Come back and mark it as posted.' : 'We open the app and copy your caption. Paste it, post, then come back and mark it as posted.'}
          </span>
          <button type="button" onClick={openApp} className="pst-btnL p-[10px]">Open {NAME[manPlat]} · copy caption</button>
          {!mobile && <button type="button" onClick={() => setMan(0)} className="pst-text justify-center border-0 bg-transparent text-[12.5px] text-label">Never mind</button>}
        </div>
      )}
      {man === 2 && (
        <div className={cn('pst-pop flex flex-col', mobile ? 'gap-2 rounded-[16px] bg-card p-4' : 'pst-card gap-[10px] p-[18px]')}>
          {copied && <span className={cn('text-[#8FEDE3]', mobile ? 'text-[12.5px]' : 'text-[13px]')}>{mobile ? '✓ Caption copied' : `✓ Caption copied · ${NAME[manPlat]} opened`}</span>}
          {!mobile && <b className="text-[15px]">Posted it?</b>}
          <label className="flex flex-col gap-[6px] text-[12.5px] text-[#B7AE9F]">
            Link to your post (optional, so Twin can see its views)
            <input
              type="url"
              inputMode="url"
              autoComplete="off"
              value={postLink}
              onChange={(e) => { setPostLink(e.target.value); setLinkErr(null) }}
              placeholder={LINK_HINT[manPlat] ?? 'https://'}
              aria-invalid={linkErr ? true : undefined}
              className="rounded-[10px] border border-white/10 bg-white/[0.03] px-3 py-[9px] text-[13.5px] text-cream placeholder:text-label"
            />
          </label>
          {linkErr && <span role="alert" className="text-[12.5px] text-coral">{linkErr}</span>}
          <button type="button" onClick={markAsPosted} disabled={manBusy} className="pst-btnL p-[10px]">
            {manBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Mark as posted'}
          </button>
        </div>
      )}
      {man === 3 && (mobile
        ? <span className="pst-pop text-[14px] font-semibold text-[#8FEDE3]">✓ Marked as posted on {NAME[manPlat]}</span>
        : (
          <div className="pst-card pst-pop flex flex-col gap-[6px] p-[18px]">
            <b className="text-[15px] text-[#8FEDE3]">✓ Marked as posted on {NAME[manPlat]}</b>
            <span className="text-[13px] text-[#B7AE9F]">It’s on your calendar now.</span>
          </div>
        ))}
    </>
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
          <h1 className="m-0 flex-grow text-[16px] font-bold">Schedule a post</h1>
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
              <b className="text-[15px]">Connect an account first</b>
              <span className="text-[13.5px] leading-[1.45] text-[#B7AE9F]">Connect once. After that, scheduling is one tap.</span>
              <Link to="/calendar" className="pst-btnL p-[11px]">Connect accounts</Link>
            </div>
          )}
          {normal && !scheduled && form(true)}
          {statusBlock(true)}
          {manual(true)}
        </div>
        <div className="pst-foot flex flex-col gap-2 border-t border-white/[0.05] px-5 pt-3">
          {normal && !scheduled && (
            <button type="button" onClick={go} disabled={!canGo}
              className="ob-cta ob-gbtn min-h-11 rounded-[14px] border-0 p-[15px] text-[16px] font-bold text-ink disabled:opacity-40">
              {busy ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : cta}
            </button>
          )}
          {man === 0 && (
            <button type="button" onClick={() => setMan(1)} className="pst-text justify-center border-0 bg-transparent p-[6px] text-[13px] text-[#B7AE9F] underline">Post it yourself instead</button>
          )}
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
              <h1 className="m-0 text-[34px] font-bold tracking-[-0.03em]">Schedule a post</h1>
              <p className="m-0 text-[14.5px] text-[#B7AE9F]">One video, as many accounts as you like, one time.</p>
            </div>
            {nokey && (
              <div className="pst-card pst-pop flex flex-col gap-2 p-5">
                <b className="text-[16px]">Posting service is not configured</b>
                <span className="text-[14px] leading-[1.5] text-[#B7AE9F]">Scheduling isn’t set up on this workspace yet. You can still download the video and post it yourself.</span>
                <span className="mt-1 flex gap-2">
                  {download}
                  <button type="button" onClick={() => setMan(1)} className="pst-btnG">Post it yourself</button>
                </span>
              </div>
            )}
            {noconn && (
              <div className="pst-card pst-pop flex flex-col gap-2 p-5">
                <b className="text-[16px]">Connect an account to post from here</b>
                <span className="text-[14px] leading-[1.5] text-[#B7AE9F]">Connect TikTok, Instagram, YouTube or LinkedIn once. After that, scheduling is one click.</span>
                <Link to="/calendar" className="pst-btnL mt-1 self-start">Connect accounts</Link>
              </div>
            )}
            {normal && (
              <>
                {form(false)}
                {!scheduled && (
                  <div className="flex items-center gap-[14px]">
                    <button type="button" onClick={go} disabled={!canGo}
                      className="ob-cta ob-gbtn min-h-11 flex-grow rounded-[14px] border-0 p-[15px] text-[15.5px] font-bold text-ink disabled:opacity-40">
                      {busy ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : cta}
                    </button>
                    <button type="button" onClick={() => setMan(1)} className="pst-text pst-link border-0 bg-transparent px-1 text-[13.5px] text-[#B7AE9F] underline">Post it yourself</button>
                  </div>
                )}
              </>
            )}
            {noconn && man === 0 && (
              <button type="button" onClick={() => setMan(1)} className="pst-text pst-link self-start border-0 bg-transparent px-1 text-[13.5px] text-[#B7AE9F] underline">Post it yourself</button>
            )}
          </section>

          <aside className="flex w-[330px] shrink-0 flex-col gap-[14px]">
            {statusBlock(false)}
            {manual(false)}
          </aside>
        </div>
      </div>
    </main>
  )
}
