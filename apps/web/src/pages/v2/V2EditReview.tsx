// THE TRANSCRIPT IS THE EDITOR — §4.8's screen.
//
//   "Strike a sentence → the cut is removed. Fix a word → the caption changes.
//    Click a zoom marker → it is gone. No timeline, no scrubbing, no waveform —
//    because every renderer decision already derives from the transcript,
//    editing the words IS editing the video."
//
// So there is deliberately no player, no scrubber and no waveform here. The
// whole screen is the words, and every control is attached to a word or a
// sentence. Anything else would be a second way to say the same thing, and the
// creator would have to learn which one wins.
//
// ── WHAT A CLICK MAY MEAN IS NOT DECIDED HERE ────────────────────────────
//
// It may REMOVE and CORRECT; it may not INVENT. That rule lives in
// worker/src/jobs/reviewOverlay.ts and is enforced server-side on every overlay
// from every source — this screen, a future API, a support tool. This file
// builds an overlay in the shape the server accepts (packages/shared
// editor/review.ts) and submits it; it does not re-decide any of the rule, and
// a bug here can produce a REFUSED submit but never an unbounded edit.
//
// ── WHAT IS NOT PROVEN ───────────────────────────────────────────────────
//
// The overlay building and the sentence grouping are unit-tested. Whether this
// screen COMMUNICATES that editing the words edits the video is the actual
// claim of §4.8, and no test in this repository establishes it. It needs eyes
// on a real transcript.
//
// ── THE WHOLE EDIT, NOT JUST THE REVIEW (Edit / MEdit boards) ────────────
//
// The screen now follows the project through every stage the server reports:
// the eight steps (read straight off `edit_projects.status` — one step per
// status, never a timer or a percentage), the review, done, failed, cancelled
// and "not switched on" (`completed` with no video, the render flag off). The
// stage is POLLED from `getOutputBundle` every 4 s while a worker is on it and
// stops the moment it settles, exactly like Result.tsx. Nothing on this screen
// is estimated: a fact the server does not send is left out, not drawn.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, Play } from 'lucide-react'
import { UnscriptedClaims } from '../../components/UnscriptedClaims'
import {
  buildReviewOverlay, cancelEditProject, getOutputBundle, getReviewBundle, isEmptyReviewOverlay,
  reviewOverlayOverCaps, submitEditReview, SubmitEditReviewError,
  type OutputBundle, type ReviewBundle, type ReviewSentence,
} from '../../lib/api'
import '../../styles/edit.css'

/** What the creator has done, kept in the shape the screen thinks in — sets of
 *  sentence indices and a map of respellings — and converted to the overlay's
 *  word-index vocabulary only at submit. Storing overlay ranges directly would
 *  make un-striking a sentence a range-splitting problem. */
interface Edits {
  struckSentences: Set<number>
  restoredSelections: Set<number>
  droppedZooms: Set<number>
  respellings: Map<number, string>
}

const EMPTY_EDITS: Edits = {
  struckSentences: new Set(),
  restoredSelections: new Set(),
  droppedZooms: new Set(),
  respellings: new Map(),
}

const REFUSALS: Record<string, string> = {
  review_wrong_stage: 'This video has moved on — it is no longer waiting for a review.',
  review_already_submitted: 'A review was already submitted for this video.',
  review_not_ready: 'Almost — the previous step is still finishing. Try again in a moment.',
  review_cancelled: 'This video is being cancelled.',
  review_forbidden: 'This video is not available on your account.',
  review_overlay_invalid: 'Something about these edits was refused. Nothing has been changed.',
}

// The board's eight steps. Each maps to ONE server status (queued and
// inspecting are both "checking"), so the step shown is the server's own word.
const STEPS = ['Checking your recording', 'Transcribing', 'Analyzing the footage', 'Directing the cut',
  'Ready for your review', 'Compiling the edit', 'Rendering your video', 'Finishing up']
const SUB = ['Sound, light and length', 'Every word you said', 'Where you look, pause and move',
  'Picking the best moments', 'Optional · you have the final say', 'Joining the cuts',
  'Captions, zooms and sound', 'Almost there']
const STEP_OF: Record<string, number> = {
  queued: 0, inspecting: 0, transcribing: 1, analyzing: 2, directing: 3,
  awaiting_review: 4, compiling: 5, rendering: 6, validating: 7,
}

type Phase = 'loading' | 'run' | 'review' | 'done' | 'fail' | 'cancel' | 'off' | 'missing'

const TITLE: Record<Phase, string> = {
  loading: 'Twin is cutting your video', run: 'Twin is cutting your video', review: 'Check the cut',
  done: 'Your video is ready', fail: 'The edit didn’t finish', off: 'Your take is saved',
  cancel: 'Edit cancelled', missing: 'The edit didn’t finish',
}

function mmss(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function phaseOf(ob: OutputBundle | null, loadError: string | null): Phase {
  if (loadError) return 'missing'
  if (!ob) return 'loading'
  switch (ob.state) {
    case 'absent': return 'missing'
    case 'running': return 'run'
    case 'waiting': return 'review'
    case 'failed': return 'fail'
    case 'cancelled': return 'cancel'
    case 'empty': return 'off'
    case 'ready': case 'unavailable': return 'done'
  }
}

export default function V2EditReview() {
  const { projectId = '' } = useParams()
  const nav = useNavigate()
  const [ob, setOb] = useState<OutputBundle | null>(null)
  const [bundle, setBundle] = useState<ReviewBundle | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [edits, setEdits] = useState<Edits>(EMPTY_EDITS)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [editingWord, setEditingWord] = useState<number | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [pollKey, setPollKey] = useState(0)

  // THE STAGE, polled. Durable observation (works after a refresh and from any
  // device): ask, and keep asking every 4 s only while a worker is on it. The
  // review, done, failed, cancelled and empty states all stop the timer — none
  // of them changes without the creator doing something here.
  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setInterval> | null = null
    const tick = () => {
      getOutputBundle(projectId).then((b) => {
        if (!live) return
        setOb(b)
        if (b.state !== 'running' && timer) { clearInterval(timer); timer = null }
      }).catch((e) => {
        if (live) setLoadError(e instanceof Error ? e.message : 'We could not load this edit.')
      })
    }
    tick()
    timer = setInterval(tick, 4000)
    return () => { live = false; if (timer) clearInterval(timer) }
  }, [projectId, pollKey])

  const waiting = ob?.state === 'waiting'
  useEffect(() => {
    if (!waiting) return
    let alive = true
    ;(async () => {
      try {
        const b = await getReviewBundle(projectId)
        if (!alive) return
        if (!b) { setLoadError('We could not find this video.'); return }
        setBundle(b)
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : 'We could not load your transcript.')
      }
    })()
    return () => { alive = false }
  }, [projectId, waiting])

  // Which words the DIRECTOR proposed to cut, by word index, and which of those
  // the creator has put back. A selection is restored as a whole: the Director
  // chose a span, and un-choosing half of it is not a thing the decision can
  // express.
  const directorCutWords = useMemo(() => {
    const byWord = new Map<number, number>()
    for (const cut of bundle?.directorCuts ?? []) {
      for (const w of cut.wordIndices) byWord.set(w, cut.selectionIndex)
    }
    return byWord
  }, [bundle])

  const zoomByWord = useMemo(() => {
    const m = new Map<number, string>()
    for (const z of bundle?.zooms ?? []) m.set(z.anchorWordIndex, z.intensity)
    return m
  }, [bundle])

  const overlay = useMemo(() => buildReviewOverlay({
    struckWordRanges: [...edits.struckSentences]
      .map((i) => bundle?.sentences[i])
      .filter((s): s is ReviewSentence => !!s)
      .map((s) => ({ startWordIndex: s.startWordIndex, endWordIndex: s.endWordIndex })),
    restoredSelections: [...edits.restoredSelections],
    droppedZoomAnchors: [...edits.droppedZooms],
    respellings: [...edits.respellings.entries()].map(([wordIndex, text]) => ({ wordIndex, text })),
  }), [edits, bundle])

  const overCaps = reviewOverlayOverCaps(overlay)
  const untouched = isEmptyReviewOverlay(overlay)

  const toggle = useCallback((key: keyof Edits, value: number) => {
    setEdits((prev) => {
      const next = new Set(prev[key] as Set<number>)
      if (next.has(value)) next.delete(value)
      else next.add(value)
      return { ...prev, [key]: next }
    })
  }, [])

  // A sentence's zoom button drops (or puts back) EVERY zoom the Director
  // anchored in it, so one tap means one thing for the whole line.
  const toggleZooms = useCallback((anchors: number[], drop: boolean) => {
    setEdits((prev) => {
      const next = new Set(prev.droppedZooms)
      for (const a of anchors) { if (drop) next.add(a); else next.delete(a) }
      return { ...prev, droppedZooms: next }
    })
  }, [])

  const respell = useCallback((wordIndex: number, text: string) => {
    setEdits((prev) => {
      const next = new Map(prev.respellings)
      // Clearing the box, or typing the word back exactly, REMOVES the edit
      // rather than recording a no-op respelling — so "I changed my mind" and
      // "I never touched it" produce the same overlay and therefore the same
      // video.
      const original = bundle?.words[wordIndex]?.text
      if (text.trim() === '' || text.trim() === original) next.delete(wordIndex)
      else next.set(wordIndex, text.trim())
      return { ...prev, respellings: next }
    })
  }, [bundle])

  const onSubmit = useCallback(async () => {
    if (!bundle || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await submitEditReview(bundle.projectId, overlay, bundle.spokenWordCount)
      // THE GENERATION, not the project. `/result/:id` loads a generation and
      // then finds its latest edit project; handing it a project id sent the
      // creator to a plan that does not exist, immediately after a submit that
      // had succeeded.
      nav(`/result/${bundle.generationId}`, { replace: true })
    } catch (e) {
      // NAMED, never a raw database string. The codes are stable and each one
      // has a different thing for the creator to do next.
      const code = e instanceof SubmitEditReviewError ? e.code : 'unknown'
      setSubmitError(REFUSALS[code] ?? 'We could not save your edits. Nothing has been changed.')
      setSubmitting(false)
    }
  }, [bundle, overlay, submitting, nav])

  // Cancel goes through the server's own cancel RPC; the poll then reports
  // what actually happened (cancelled at once, or at the next stage boundary).
  const onCancel = useCallback(async () => {
    if (cancelling) return
    setCancelling(true)
    try { await cancelEditProject(projectId) } catch { /* the poll shows the real state */ }
    setCancelling(false)
    setPollKey((k) => k + 1)
  }, [projectId, cancelling])

  const phase = phaseOf(ob, loadError)
  const project = ob && ob.state !== 'absent' ? ob.project : null
  const generationId = project?.generation_id ?? bundle?.generationId ?? null
  const resultTo = generationId ? `/result/${generationId}` : '/dashboard'
  const output = ob?.state === 'ready' ? ob.output : null
  const failure = ob?.state === 'failed' ? ob.failure : null
  const stepIdx = project ? (STEP_OF[project.status] ?? 0) : 0
  const running = phase === 'run' || phase === 'loading'
  const showSteps = running || phase === 'review'

  const downloadVideo = () => {
    if (!output) return
    const href = output.videoUrl + (output.videoUrl.includes('?') ? '&' : '?') + 'download=twinai-video.mp4'
    const a = document.createElement('a'); a.href = href; a.rel = 'noopener'
    document.body.appendChild(a); a.click(); a.remove()
  }

  // ── review rows ────────────────────────────────────────────────────────
  const rows = (bundle?.sentences ?? []).map((s) => {
    const struckByCreator = edits.struckSentences.has(s.index)
    // A sentence counts as a planned cut only when the Director selected
    // EVERY word in it — a selection covering two words of a ten-word
    // sentence is a silence trim inside it, not a proposal to lose the
    // line, and showing the whole sentence struck through would be the
    // screen claiming a cut nobody made.
    const selections = new Set(
      s.words.map((w) => directorCutWords.get(w.index)).filter((v): v is number => v !== undefined))
    const whollyCut = selections.size === 1
      && s.words.every((w) => directorCutWords.has(w.index))
    const selectionIndex = whollyCut ? [...selections][0] : null
    const restored = selectionIndex !== null && edits.restoredSelections.has(selectionIndex)
    const cutAway = struckByCreator || (whollyCut && !restored)
    const anchors = s.words.map((w) => w.index).filter((i) => zoomByWord.has(i))
    const zoomOn = anchors.some((a) => !edits.droppedZooms.has(a))
    const togCut = () => {
      if (whollyCut && !struckByCreator && selectionIndex !== null) toggle('restoredSelections', selectionIndex)
      else toggle('struckSentences', s.index)
    }
    return { s, cutAway, whollyCut, anchors, zoomOn, togCut }
  })
  const plannedCuts = rows.filter((r) => r.whollyCut).length
  const cutN = rows.filter((r) => r.cutAway).length
  const zoomN = rows.reduce((n, r) => n + r.anchors.filter((a) => !edits.droppedZooms.has(a)).length, 0)
  const cutSum = `${cutN} ${cutN === 1 ? 'sentence' : 'sentences'} cut · ${zoomN} ${zoomN === 1 ? 'zoom' : 'zooms'}`
  const reviewReady = phase === 'review' && !!bundle && bundle.status === 'awaiting_review'

  const playerLabel = phase === 'done'
    ? (output?.durationMs != null ? `Finished · ${mmss(output.durationMs)}` : 'Finished')
    : 'Your recording · Raw take'

  // ── pieces shared by both layouts ──────────────────────────────────────
  const segs = (h: string, gap: string) => (
    <div className={`flex ${gap}`}>
      {STEPS.map((t, i) => (
        <span key={t} className={`flex-1 ${h} rounded-[9px] transition-[background] duration-[400ms]`}
          style={{ background: i < stepIdx ? '#65E5D8' : i === stepIdx ? '#F6F1E9' : 'rgba(255,255,255,0.1)' }} />
      ))}
    </div>
  )

  const stepRows = (phone: boolean) => STEPS.map((t, i) => {
    const d = i < stepIdx
    const c = i === stepIdx
    return (
      <div key={t} className={`flex items-center gap-3 ${phone ? 'py-2' : 'py-[9px]'}`}>
        <span className={`flex shrink-0 items-center justify-center rounded-full font-extrabold transition-[background] duration-300 ${phone ? 'h-[22px] w-[22px] text-[12px]' : 'h-6 w-6 text-[12px]'} ${c && running ? 'edt-ringp' : ''}`}
          style={{ background: d ? '#65E5D8' : c ? '#F6F1E9' : 'rgba(255,255,255,0.07)', color: d || c ? '#07070A' : '#6E675C' }}>
          {d ? '✓' : String(i + 1)}
        </span>
        <span className={`${phone ? 'text-[14px]' : 'flex-grow text-[14.5px]'} font-semibold`}
          style={{ color: d ? '#B7AE9F' : c ? '#F6F1E9' : '#6E675C' }}>{t}</span>
        {!phone && <span className="text-[12.5px] text-stone-dim">{SUB[i]}</span>}
      </div>
    )
  })

  const reviewList = (phone: boolean) => (
    <div className="flex flex-col gap-1.5">
      {rows.map(({ s, cutAway, anchors, zoomOn, togCut }) => {
        const editing = editingWord !== null && s.words.some((w) => w.index === editingWord)
        const words = (
          <span className={`${phone ? 'text-[14px] leading-[1.45]' : 'flex-grow text-[14px] leading-[1.5]'}`}
            style={{ opacity: cutAway ? 0.4 : 1, textDecoration: cutAway ? 'line-through' : 'none' }}>
            {s.words.map((w) => {
              const respelt = edits.respellings.get(w.index)
              const isEd = editingWord === w.index
              return (
                <span key={w.index}>
                  <button type="button" className="edt-word"
                    onClick={() => setEditingWord(w.index)}
                    aria-label={`Fix the spelling of “${respelt ?? w.text}”`}
                    style={{ color: respelt ? '#8FEDE3' : isEd ? '#FFCB85' : undefined, textDecoration: isEd ? 'underline' : undefined }}>
                    {respelt ?? w.text}
                  </button>{' '}
                </span>
              )
            })}
          </span>
        )
        const zoomBtn = anchors.length > 0 && (
          <button type="button" onClick={() => toggleZooms(anchors, zoomOn)}
            className="min-h-[44px] min-w-[44px] shrink-0 rounded-[7px] border border-white/10 px-2 text-[12px] font-semibold"
            style={{ background: zoomOn ? 'rgba(255,179,71,0.14)' : 'transparent', color: zoomOn ? '#FFCB85' : '#8D8475' }}>
            {zoomOn ? '− Zoom' : '+ Zoom'}
          </button>
        )
        const cutBtn = (
          <button type="button" onClick={togCut}
            className={`edt-ghost min-h-[44px] min-w-[44px] shrink-0 rounded-[7px] border border-white/10 bg-transparent text-[12px] font-semibold text-sand-soft ${phone ? 'px-2.5' : 'w-16 px-2'}`}>
            {cutAway ? 'Keep it' : 'Cut'}
          </button>
        )
        const fix = editing && editingWord !== null && bundle?.words[editingWord] && (
          <RespellRow key={editingWord} phone={phone}
            value={edits.respellings.get(editingWord) ?? bundle.words[editingWord].text}
            onCancel={() => setEditingWord(null)}
            onSave={(text) => { respell(editingWord, text); setEditingWord(null) }} />
        )
        return (
          <div key={s.index} className="flex flex-col gap-2 rounded-xl border px-3 py-2.5 transition-[background] duration-200"
            style={{ borderColor: cutAway ? 'rgba(255,91,123,0.3)' : 'rgba(255,255,255,0.06)', background: cutAway ? 'rgba(255,91,123,0.05)' : '#111115' }}>
            {phone ? (
              <>
                {words}
                {fix}
                <span className="flex items-center gap-1.5">
                  <span className="flex-grow text-[12px] tabular-nums text-stone-dim">{mmss(s.startMs)}</span>
                  {zoomBtn}{cutBtn}
                </span>
              </>
            ) : (
              <>
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 shrink-0 text-[12px] tabular-nums text-stone-dim">{mmss(s.startMs)}</span>
                  {words}{zoomBtn}{cutBtn}
                </div>
                {fix}
              </>
            )}
          </div>
        )
      })}
    </div>
  )

  const reviewIntro = (phone: boolean) => phone
    ? <span className="text-[13px] leading-[1.45] text-sand-muted">Tap Cut to drop a sentence. Tap a word to fix its spelling.</span>
    : (
      <p className="m-0 text-[14px] leading-[1.5] text-sand-muted">
        Tap <b className="text-cream">Cut</b> to drop a sentence. Tap any word to fix its spelling in the captions.
        {plannedCuts === 1 && ' Twin already cut one stumble for you.'}
      </p>
    )

  const submitNotes = (
    <>
      {overCaps.length > 0 && (
        <p className="text-center text-[12px] text-coral-soft">That is more edits than one review can carry. Try removing a few.</p>
      )}
      {submitError && <p className="text-center text-[12px] text-coral-soft" role="alert">{submitError}</p>}
      {untouched && <p className="text-center text-[12px] text-label">No changes — we will make it exactly as planned.</p>}
    </>
  )

  const makeLabel = submitting ? 'Saving your edits…' : 'Make my video →'

  const failTitle = failure?.retryCanHelp ? 'The render stopped on our side' : 'The edit didn’t finish'
  const failBody = failure?.retryCanHelp ? 'Nothing you did. Trying again usually works.' : (failure?.message ?? loadError ?? 'We could not find this video.')
  const failRecord = failure && (failure.failureClass === 'refilm' || failure.failureClass === 'reupload')

  const transcriptState = phase === 'review' && !reviewReady && (
    <div className="flex items-center gap-2 text-[13px] text-sand-muted">{loadError ?? 'Loading your transcript…'}</div>
  )
  const noSpeech = reviewReady && bundle!.sentences.length === 0 && (
    <div className="rounded-2xl border border-white/[0.07] bg-card p-5 text-[14px] text-sand-muted">
      We did not find any speech in this recording, so there is nothing to review.
    </div>
  )

  // ── layout ─────────────────────────────────────────────────────────────
  return (
    <div className="edt-root relative w-full bg-ink font-sans text-cream">
      {/* ── PHONE (MEdit) ── */}
      <div className="flex min-h-[100dvh] flex-col lg:hidden">
        <header className="flex items-center gap-2.5 px-4 pb-2.5 pt-[max(12px,env(safe-area-inset-top))]">
          <Link to={resultTo} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/5 text-cream">
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <span className="flex-grow text-[16px] font-bold">AI edit</span>
        </header>
        <div className="flex items-center gap-3.5 px-5">
          <div className="relative h-[132px] w-[74px] shrink-0 overflow-hidden rounded-[14px] border border-white/[0.08] bg-placeholder">
            {output && <video src={output.videoUrl} poster={output.coverUrl ?? undefined} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />}
            {running && <div className="edt-scan edt-scan-sm" aria-hidden />}
          </div>
          <div className="flex flex-grow flex-col gap-1.5">
            <span className="text-[12px] text-label">{playerLabel}</span>
            <h1 className="m-0 text-[21px] font-bold leading-[1.15] tracking-[-0.02em]">{TITLE[phase]}</h1>
            {running && <span className="text-[12.5px] leading-[1.4] text-teal-soft">Twin has it. You can leave, we’ll tell you when it’s ready.</span>}
          </div>
        </div>
        {showSteps && (
          <div className="mx-5 mt-[18px] flex flex-col gap-2">
            {segs('h-1', 'gap-[3px]')}
            <span className="flex justify-between text-[12.5px]"><b className="font-semibold">{STEPS[stepIdx]}</b><span className="text-label">Step {stepIdx + 1} of 8</span></span>
          </div>
        )}
        <div className="flex flex-grow flex-col gap-2.5 px-5 pb-4 pt-3.5">
          {running && <div className="flex flex-col">{stepRows(true)}</div>}
          {phase === 'review' && (
            <div className="flex flex-col gap-1.5">
              {transcriptState}
              {reviewReady && (<>{reviewIntro(true)}<UnscriptedClaims projectId={projectId} />{noSpeech}{reviewList(true)}</>)}
            </div>
          )}
          {phase === 'done' && (
            <div className="edt-pop flex flex-col gap-3">
              {output && (
                <video src={output.videoUrl} poster={output.coverUrl ?? undefined} controls playsInline preload="metadata"
                  className="h-[300px] w-full rounded-[18px] bg-placeholder object-cover" />
              )}
              <span className="text-[13.5px] leading-[1.5] text-sand-muted">
                {output?.durationMs != null && `${mmss(output.durationMs)} · `}Every word is one you said.
              </span>
            </div>
          )}
          {(phase === 'fail' || phase === 'missing') && (
            <div className="edt-pop flex flex-col gap-2 rounded-2xl border border-coral/30 bg-coral/[0.07] p-4">
              <b className="text-[15.5px] text-coral-soft">{failTitle}</b>
              <span className="text-[13.5px] leading-[1.45] text-sand-soft">{failBody}{failure && !failure.footageRetained ? "" : " Your recording is still saved."}</span>
            </div>
          )}
          {phase === 'cancel' && (
            <div className="edt-pop flex flex-col gap-1.5 rounded-2xl bg-card p-4">
              <b className="text-[15.5px]">Edit cancelled</b>
              <span className="text-[13.5px] text-sand-muted">Your recording is still saved.</span>
            </div>
          )}
          {phase === 'off' && (
            <div className="edt-pop flex flex-col gap-1.5 rounded-2xl bg-card p-4">
              <b className="text-[15.5px]">AI editing isn’t switched on for your account yet</b>
              <span className="text-[13.5px] leading-[1.45] text-sand-muted">Your recording is saved. Download it, or post the raw take.</span>
            </div>
          )}
        </div>
        <div className="sticky bottom-0 z-10 flex flex-col gap-2.5 border-t border-white/5 bg-ink px-5 pb-[max(30px,env(safe-area-inset-bottom))] pt-3">
          {reviewReady && (
            <div className="flex flex-col gap-2">
              {submitNotes}
              <span className="text-center text-[12px] text-label">{cutSum} · nothing can add words you didn’t say</span>
              <button type="button" onClick={onSubmit} disabled={submitting || overCaps.length > 0}
                className="edt-cta edt-gbtn min-h-[44px] rounded-[14px] border-0 p-[15px] text-[16px] font-bold text-ink disabled:opacity-50">
                {makeLabel}
              </button>
            </div>
          )}
          {phase === 'done' && (
            <div className="flex flex-col gap-2">
              <Link to={resultTo} className="edt-cta edt-gbtn flex min-h-[44px] justify-center rounded-[14px] p-[15px] text-[16px] font-bold text-ink no-underline">Schedule or post it →</Link>
              <span className="flex gap-2">
                {output && <button type="button" onClick={downloadVideo} className="edt-ghost min-h-[44px] flex-1 rounded-xl border border-white/[0.12] p-3 text-[14px] font-semibold text-sand-soft">Download</button>}
                <Link to={resultTo} className="edt-ghost flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-white/[0.12] p-3 text-[14px] font-semibold text-sand-soft">Edit again</Link>
              </span>
            </div>
          )}
          {(phase === 'fail' || phase === 'missing') && (
            <div className="flex gap-2">
              {failRecord && generationId
                ? <Link to={`/record/${generationId}`} className="edt-light flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-cream p-3.5 text-[14px] font-bold text-ink">Record again</Link>
                : <Link to={resultTo} className="edt-light flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-cream p-3.5 text-[14px] font-bold text-ink">Try again</Link>}
            </div>
          )}
          {phase === 'cancel' && (
            <Link to={resultTo} className="edt-light flex min-h-[44px] items-center justify-center rounded-xl bg-cream p-3.5 text-[14px] font-bold text-ink">Start the edit again</Link>
          )}
          {phase === 'off' && (
            <div className="flex gap-2">
              <Link to={resultTo} className="edt-ghost flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-white/[0.12] p-3.5 text-[14px] font-semibold text-sand-soft">Post raw take</Link>
            </div>
          )}
          {showSteps && (
            <button type="button" onClick={onCancel} disabled={cancelling}
              className="edt-link min-h-[44px] border-0 bg-transparent p-1.5 text-[13px] text-label underline">Cancel edit</button>
          )}
        </div>
      </div>

      {/* ── DESKTOP (Edit) ── */}
      <div className="hidden min-h-[100dvh] flex-col lg:flex">
        <header className="flex h-[68px] shrink-0 items-center justify-between border-b border-white/[0.06] px-10">
          <Link to={resultTo} className="flex min-h-[44px] w-[340px] items-center gap-2.5 text-cream no-underline">
            <ChevronLeft className="h-5 w-5" />
            <span className="text-[14px] font-semibold">Back to script</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-teal/[0.12] px-3 py-1.5 text-[13px] font-semibold text-teal-soft">✓ Record</span>
            <span className="h-px w-[18px] bg-white/15" />
            <span className="rounded-full bg-white/[0.08] px-3 py-1.5 text-[13px] font-semibold text-cream">Check &amp; edit</span>
            <span className="h-px w-[18px] bg-white/15" />
            <span className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-stone-dim">Post</span>
            <span className="h-px w-[18px] bg-white/15" />
            <span className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-stone-dim">Results</span>
          </div>
          <span className="w-[340px]" />
        </header>
        <div className="flex min-h-0 flex-grow justify-center gap-16 px-10 pb-[30px] pt-[34px]">
          <section className="edt-pop flex w-[340px] shrink-0 flex-col gap-3.5">
            <div className="relative h-[604px] w-[340px] overflow-hidden rounded-[26px] border border-white/[0.08] bg-placeholder shadow-[0_40px_90px_-40px_rgba(0,0,0,0.9)]">
              {output && (
                <video src={output.videoUrl} poster={output.coverUrl ?? undefined} controls playsInline preload="metadata"
                  className="absolute inset-0 h-full w-full object-cover" />
              )}
              {!output && phase === 'done' && (
                <span className="absolute bottom-5 left-1/2 -ml-7 flex h-14 w-14 items-center justify-center rounded-full bg-cream/90 text-ink"><Play className="h-5 w-5" /></span>
              )}
              <span className="pointer-events-none absolute left-3.5 top-3.5 rounded-full bg-black/55 px-2.5 py-[5px] text-[12px] font-semibold">{playerLabel}</span>
              {running && <div className="edt-scan" aria-hidden />}
            </div>
            {running && (
              <span className="edt-pop text-[13px] leading-[1.5] text-teal-soft">Twin has your take and is working on it. The edit opens here on its own, so you can leave this page.</span>
            )}
          </section>

          <section className="edt-pop flex min-h-0 w-[620px] flex-col gap-5">
            <div className="flex items-end justify-between">
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-bold tracking-[0.12em] text-label">AI EDIT</span>
                <h1 className="m-0 text-[36px] font-bold tracking-[-0.03em]">{TITLE[phase]}</h1>
              </div>
              {showSteps && (
                <button type="button" onClick={onCancel} disabled={cancelling}
                  className="edt-link min-h-[44px] border-0 bg-transparent px-0.5 py-2 text-[13px] text-label underline">Cancel edit</button>
              )}
            </div>

            {showSteps && (
              <div className="flex flex-col gap-2.5">
                {segs('h-[5px]', 'gap-1')}
                <span className="flex justify-between text-[13px]"><b className="font-semibold">{STEPS[stepIdx]}</b><span className="text-label">Step {stepIdx + 1} of 8</span></span>
              </div>
            )}

            {running && <div className="edt-pop rounded-[18px] border border-white/[0.07] bg-card px-[18px] py-2">{stepRows(false)}</div>}

            {phase === 'review' && (
              <div className="edt-pop flex min-h-0 flex-grow flex-col gap-3">
                {transcriptState}
                {reviewReady && (
                  <>
                    {reviewIntro(false)}
                    <UnscriptedClaims projectId={projectId} />
                    {noSpeech}
                    {reviewList(false)}
                    <div className="mt-auto flex flex-col gap-2">
                      {submitNotes}
                      <div className="flex items-center gap-3.5">
                        <span className="flex flex-grow flex-col gap-0.5">
                          <span className="text-[13px] font-semibold">{cutSum}</span>
                          <span className="text-[12px] text-label">Nothing here can add words you did not say.</span>
                        </span>
                        <button type="button" onClick={onSubmit} disabled={submitting || overCaps.length > 0}
                          className="edt-cta edt-gbtn min-h-[44px] rounded-[13px] border-0 px-6 py-3.5 text-[15px] font-bold text-ink disabled:opacity-50">
                          {makeLabel}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {phase === 'done' && (
              <div className="edt-pop flex flex-col gap-4">
                <p className="m-0 text-[15.5px] leading-[1.55] text-sand-muted">
                  {output?.durationMs != null && `Cut to ${mmss(output.durationMs)}. `}Every word is one you said.
                </p>
                <Link to={resultTo} className="edt-cta edt-gbtn flex min-h-[44px] justify-center rounded-[14px] p-4 text-[16px] font-bold text-ink no-underline">Schedule or post it →</Link>
                <div className="flex gap-2">
                  {output && <button type="button" onClick={downloadVideo} className="edt-ghost min-h-[44px] flex-1 rounded-xl border border-white/[0.12] px-4 py-3 text-[14px] font-semibold text-sand-soft">Download</button>}
                  <Link to={resultTo} className="edt-ghost flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-white/[0.12] px-4 py-3 text-[14px] font-semibold text-sand-soft">Edit again</Link>
                </div>
              </div>
            )}

            {(phase === 'fail' || phase === 'missing') && (
              <div className="edt-pop flex flex-col gap-2.5 rounded-2xl border border-coral/30 bg-coral/[0.07] p-5">
                <b className="text-[17px] text-coral-soft">{failTitle}</b>
                <span className="text-[14px] leading-[1.5] text-sand-soft">{failBody}{failure && !failure.footageRetained ? "" : " Your recording is still saved."}</span>
                <span className="flex gap-2">
                  {failRecord && generationId
                    ? <Link to={`/record/${generationId}`} className="edt-light flex min-h-[44px] items-center justify-center rounded-xl bg-cream px-[18px] py-3 text-[14px] font-bold text-ink">Record again</Link>
                    : <Link to={resultTo} className="edt-light flex min-h-[44px] items-center justify-center rounded-xl bg-cream px-[18px] py-3 text-[14px] font-bold text-ink">Try again</Link>}
                </span>
              </div>
            )}

            {phase === 'cancel' && (
              <div className="edt-pop flex flex-col gap-2.5 rounded-[18px] border border-white/[0.07] bg-card p-[22px]">
                <b className="text-[17px]">Edit cancelled</b>
                <span className="text-[14px] text-sand-muted">Your recording is still saved. Start again whenever you like.</span>
                <Link to={resultTo} className="edt-light flex min-h-[44px] items-center justify-center self-start rounded-xl bg-cream px-[18px] py-3 text-[14px] font-bold text-ink">Start the edit again</Link>
              </div>
            )}

            {phase === 'off' && (
              <div className="edt-pop flex flex-col gap-2.5 rounded-[18px] border border-white/[0.07] bg-card p-[22px]">
                <b className="text-[17px]">AI editing isn’t switched on for your account yet</b>
                <span className="text-[14px] leading-[1.5] text-sand-muted">Your recording is saved. You can download it, or post the raw take as it is.</span>
                <span className="flex gap-2">
                  <Link to={resultTo} className="edt-ghost flex min-h-[44px] items-center justify-center rounded-xl border border-white/[0.12] px-4 py-3 text-[14px] font-semibold text-sand-soft">Post the raw take</Link>
                </span>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

/**
 * Fixing one word's LETTERS, inline under the sentence (the board's row).
 *
 * ONE WORD, ALWAYS. Whitespace is stripped from what the creator types rather
 * than accepted and refused later, because a space is the one door through
 * which a "spelling fix" becomes new speech — "twinny" -> "Twin AI and also buy
 * my course". The server refuses it regardless; taking it out here means the
 * creator learns the rule while typing instead of at submit.
 */
function RespellRow({ value, phone, onCancel, onSave }: {
  value: string
  phone: boolean
  onCancel: () => void
  onSave: (text: string) => void
}) {
  const [text, setText] = useState(value)
  const cleaned = text.replace(/\s+/g, '')
  return (
    <span className={`edt-pop flex flex-col gap-1 ${phone ? '' : 'pl-[38px]'}`}>
      <span className="flex gap-1.5">
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && cleaned !== '') onSave(cleaned); if (e.key === 'Escape') onCancel() }}
          aria-label="Correct spelling"
          className={`min-h-[44px] min-w-0 rounded-[11px] border border-white/10 bg-ink px-2.5 text-[16px] text-cream outline-none focus:border-coral/60 ${phone ? 'flex-grow' : 'w-[180px]'}`}
        />
        <button type="button" onClick={() => onSave(cleaned)} disabled={cleaned === ''}
          className="edt-light min-h-[44px] min-w-[44px] shrink-0 rounded-xl bg-cream px-3 text-[12.5px] font-bold text-ink disabled:opacity-40">
          {phone ? 'Fix' : 'Fix spelling'}
        </button>
        {!phone && (
          <button type="button" onClick={onCancel}
            className="edt-ghost min-h-[44px] shrink-0 rounded-xl border border-white/[0.12] bg-transparent px-2.5 text-[12.5px] font-semibold text-sand-soft">
            Cancel
          </button>
        )}
      </span>
      {cleaned !== text && (
        <span className="text-[12px] text-amber">A caption word cannot contain a space — we will use “{cleaned}”.</span>
      )}
    </span>
  )
}
