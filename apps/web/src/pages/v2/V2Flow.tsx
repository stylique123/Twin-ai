// CREATE, STEPS 3-5 — Questions → Pick a direction → Write (owner, 10 Dec 2026).
//
// Speaks only server contract v1 (lib/createFlowV1.ts). There is no other build
// screen and no other order, for every account. Nothing is charged before the
// write, and the write is charged once per idempotency key.
//
// Phone-first: one question per screen, thumb-size buttons (48px+), one column.
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, Navigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import {
  buildRecordingScript, saveRecordingScript, ingestReference, getJob, judgeFit, warningForPickedVideo,
  classifyReferenceRead, REFERENCE_UNREAD_TEXT, isReadCapacityExhausted,
  type FitWarning,
} from '../../lib/api'
import { platformFromUrl, ANSWER_INPUT_MAX } from '@twinai/shared'
import { TalkingHeadWarning } from '../../components/TalkingHeadWarning'
import { readCreatorCtas } from '../../lib/creatorCtasRead'
import { useAuth } from '../../context/AuthContext'
import {
  callFlow, flowBody, setupProblem, isLinkStart,
  type FlowSetup, type FlowQuestion, type SkipNote, type FlowDirection, type FlowStepName, type FlowCall,
} from '../../lib/createFlowV1'
import WaitMaking from './WaitMaking'
import { cn } from '../../lib/cn'
import '../../styles/onboarding.css'
import '../../styles/app.css'

type Phase =
  | { kind: 'loading'; label: string }
  | { kind: 'question'; questions: FlowQuestion[]; at: number }
  | { kind: 'directions'; directions: FlowDirection[] }
  | { kind: 'writing' }
  | { kind: 'stop'; missing: string[]; questions: FlowQuestion[]; refunded: boolean }
  | { kind: 'error'; text: string; retry: () => void }
  | { kind: 'fit'; warning: FitWarning; resolve: (useIt: boolean) => void }
  | { kind: 'lowSpeech'; text: string; resolve: (useIt: boolean) => void }

const WRITE_STEPS = ['Reading what you told Twin', 'Finding the strongest hook', 'Writing your script', 'Writing your caption and title']
const tap = 'min-h-12 [touch-action:manipulation]'
const btnMain = cn(tap, 'ob-cta ob-gbtn w-full rounded-[14px] border-0 px-6 py-4 font-[inherit] text-[16px] font-bold text-ink disabled:opacity-40')
const btnGhost = cn(tap, 'w-full rounded-[14px] border border-white/15 bg-transparent px-6 py-3 font-[inherit] text-[15px] font-semibold text-sand-soft')

export default function V2Flow() {
  const nav = useNavigate()
  const { refreshProfile } = useAuth()
  const setup = (useLocation().state as { setup?: FlowSetup } | null)?.setup ?? null
  const [phase, setPhase] = useState<Phase>({ kind: 'loading', label: 'Looking at what Twin knows' })
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [pct, setPct] = useState(6)
  const [active, setActive] = useState(0)
  // Owner 15 Dec: tapping Skip opens one pop-up (the question's skip note):
  // "Go back and answer" or "Write anyway". Write anyway always goes on.
  const [skipAsk, setSkipAsk] = useState(false)
  const answerRef = useRef<HTMLTextAreaElement | null>(null)
  const transcriptRef = useRef<string | null>(null)
  const answersRef = useRef(answers)
  answersRef.current = answers
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const handle = async (call: FlowCall, from: FlowStepName, onRetry: () => void, writeKeyUsed?: string) => {
    if (!alive.current) return
    if (!call.ok) {
      // A lost write is re-sent once with the SAME key: the server replays it, never a second charge.
      if (call.status === 0 && from === 'write' && writeKeyUsed && !resent.current) {
        resent.current = true
        onRetry()
        return
      }
      if (call.status === 402) { nav('/billing'); return }
      setPhase({ kind: 'error', text: call.text, retry: onRetry })
      return
    }
    const r = call.reply
    if (r.step === 'questions') {
      if (r.questions.length === 0) { void step('directions', false); return }
      setDraft(answersRef.current[r.questions[0].key] ?? '')
      setPhase({ kind: 'question', questions: r.questions, at: 0 })
      return
    }
    if (r.step === 'directions') {
      setPicked(null)
      setPhase({ kind: 'directions', directions: r.directions })
      return
    }
    if (r.step === 'stop' && r.reason === 'reference_unread') {
      setPhase({ kind: 'error', text: REFERENCE_UNREAD_TEXT.read_failed, retry: () => nav('/v2') })
      return
    }
    if (r.step === 'stop') {
      setPhase({ kind: 'stop', missing: r.missing, questions: r.questions, refunded: r.refunded })
      return
    }
    void finish(r.id, r.body)
  }

  const step = async (s: 'questions' | 'directions', skip: boolean) => {
    if (!setup) return
    setPhase({ kind: 'loading', label: s === 'questions' ? 'Looking at what Twin knows' : 'Finding three ways to make it' })
    const call = await callFlow(flowBody({ setup, step: s, answers: answersRef.current, skip, transcriptId: transcriptRef.current }))
    await handle(call, s, () => void step(s, skip))
  }

  // One key per Write tap; every retry of that tap re-sends it (the server replays, never charges twice).
  const resent = useRef(false)
  const write = async (d: FlowDirection, key: string = crypto.randomUUID()) => {
    if (!setup) return
    setPhase({ kind: 'writing' }); setPct(10); setActive(0)
    const ticker = setInterval(() => {
      setActive((a) => Math.min(a + 1, WRITE_STEPS.length - 1))
      setPct((p) => Math.min(p + 12, 92))
    }, 9000)
    const call = await callFlow(flowBody({ setup, step: 'write', answers: answersRef.current, skip: false, direction: d, idempotencyKey: key, transcriptId: transcriptRef.current }))
    clearInterval(ticker)
    await handle(call, 'write', () => void write(d, key), key)
  }

  const finish = async (id: string, body: Record<string, unknown>) => {
    setPct(100); setActive(WRITE_STEPS.length)
    void refreshProfile?.()
    try {
      const ownCtas = await readCreatorCtas()
      const bp = (body.blueprint ?? {}) as Record<string, unknown>
      await saveRecordingScript(buildRecordingScript({
        generationId: id,
        blueprint: bp as never,
        selectedHook: (body.selected_hook as string | null | undefined) ?? null,
        platform: ((bp.reference_read ?? {}) as { platform?: string }).platform,
        creatorCtas: ownCtas,
      }))
    } catch (e) { console.warn('[flow] recording script not saved; Result rebuilds it', e) }
    if (alive.current) nav(`/result/${id}`, { replace: true })
  }

  // ── A video she liked: read it first (ingest-reference), with the fit and low-speech warnings, then ask. ──
  const ask = <K extends 'fit' | 'lowSpeech'>(make: (resolve: (useIt: boolean) => void) => Phase & { kind: K }) =>
    new Promise<boolean>((resolve) => setPhase(make(resolve)))
  const readReference = async (url: string): Promise<'ok' | 'stop'> => {
    setPhase({ kind: 'loading', label: 'Watching the video you liked' })
    let warned = false
    try {
      const { jobId, transcriptId } = await ingestReference(url, platformFromUrl(url) ?? undefined)
      if (transcriptId) { transcriptRef.current = transcriptId; return 'ok' }
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 1200))
        if (!alive.current) return 'stop'
        const job = await getJob(jobId)
        if (!job) continue
        const early = job.result?.early_look
        if (early && !warned) {
          warned = true
          const decision = judgeFit(early)
          const warning = warningForPickedVideo(decision)
          if (warning) {
            const useIt = await ask((resolve) => ({ kind: 'fit', warning, resolve }))
            if (!useIt) { nav('/v2', { replace: true }); return 'stop' }
            setPhase({ kind: 'loading', label: 'Watching the video you liked' })
          }
        }
        if (job.status === 'done' && job.result?.transcript_id) {
          const read = classifyReferenceRead({ status: job.status, error: job.error ?? null, transcriptId: job.result.transcript_id, durationSec: job.result.duration_sec ?? null, words: job.result.words ?? null })
          if (read.cls === 'usable' || read.cls === 'too_long') { transcriptRef.current = job.result.transcript_id; return 'ok' }
          if (read.cls === 'low_speech') {
            const useIt = await ask((resolve) => ({ kind: 'lowSpeech', text: read.message ?? '', resolve }))
            if (!useIt) { nav('/v2', { replace: true }); return 'stop' }
            transcriptRef.current = job.result.transcript_id
            return 'ok'
          }
          setPhase({ kind: 'error', text: read.message ?? REFERENCE_UNREAD_TEXT.read_failed, retry: () => nav('/v2') })
          return 'stop'
        }
        if (isReadCapacityExhausted(job.error)) break
        if (job.status === 'failed' || job.status === 'done') break
      }
    } catch (e) { console.warn('[flow] reference read failed', e) }
    setPhase({ kind: 'error', text: REFERENCE_UNREAD_TEXT.read_failed, retry: () => nav('/v2') })
    return 'stop'
  }

  const started = useRef(false)
  useEffect(() => {
    if (started.current || !setup || setupProblem(setup)) return
    started.current = true
    void (async () => {
      if (isLinkStart(setup) && (await readReference(String(setup.reference_url))) === 'stop') return
      void step('questions', false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!setup) return <Navigate to="/v2" replace />
  const problem = setupProblem(setup)

  const shell = (children: React.ReactNode, testid: string) => (
    <div className="page-glow relative min-h-[100dvh] overflow-clip text-cream">
      <main className="relative mx-auto flex w-full max-w-[560px] flex-col gap-6 px-4 pb-[calc(env(safe-area-inset-bottom)+48px)] pt-4 md:pt-10" data-testid={testid}>
        <button type="button" onClick={() => nav('/v2')} className={cn(tap, 'flex w-fit items-center gap-1 border-0 bg-transparent p-0 font-[inherit] text-[14px] text-label')}>
          <ChevronLeft className="h-4 w-4" /> Start over
        </button>
        {children}
      </main>
    </div>
  )

  if (problem) {
    return shell(<><h1 className="m-0 text-[24px] font-bold">{problem}</h1><button type="button" className={btnMain} onClick={() => nav('/v2')}>Back to Create</button></>, 'flow-problem')
  }

  if (phase.kind === 'loading') {
    return shell(<p role="status" aria-live="polite" className="m-0 text-[17px] text-sand-muted">{phase.label}…</p>, 'flow-loading')
  }

  if (phase.kind === 'fit') {
    const r = phase.resolve
    return shell(<TalkingHeadWarning warning={phase.warning} onPickAnother={() => r(false)} onUseAnyway={() => r(true)} />, 'flow-fit')
  }
  if (phase.kind === 'lowSpeech') {
    const r = phase.resolve
    return shell(<>
      <p role="alert" className="m-0 text-[16px] leading-[1.5] text-sand">{phase.text}</p>
      <button type="button" className={btnMain} onClick={() => r(true)}>Use it anyway</button>
      <button type="button" className={btnGhost} onClick={() => r(false)}>Pick another</button>
    </>, 'flow-low-speech')
  }

  if (phase.kind === 'writing') {
    return (
      <WaitMaking pct={pct} steps={WRITE_STEPS} active={active} slow={false} rescuing={false} aim={null}
        echo="Only this step uses a video." onCancel={() => nav('/v2')} />
    )
  }

  if (phase.kind === 'error') {
    return shell(<>
      <h1 className="m-0 text-[24px] font-bold">That didn’t work</h1>
      <p role="alert" className="m-0 text-[15px] text-sand-muted">{phase.text}</p>
      <button type="button" className={btnMain} onClick={phase.retry}>Try again</button>
    </>, 'flow-error')
  }

  if (phase.kind === 'question') {
    const q = phase.questions[phase.at]
    const last = phase.at === phase.questions.length - 1
    const answered = Object.values(answersRef.current).filter((v) => v.trim()).length
    // Write the typed answer into the ref too, so the very next call carries it.
    const save = () => {
      if (!draft.trim()) return
      const merged = { ...answersRef.current, [q.key]: draft.trim() }
      answersRef.current = merged
      setAnswers(merged)
    }
    const next = () => {
      const merged = draft.trim() ? { ...answersRef.current, [q.key]: draft.trim() } : answersRef.current
      answersRef.current = merged
      setAnswers(merged)
      if (!last) {
        setDraft(merged[phase.questions[phase.at + 1].key] ?? '')
        setPhase({ ...phase, at: phase.at + 1 })
        return
      }
      // All answered: the server may ask one more (cap 3) or move on to the directions.
      void step('questions', false)
    }
    return shell(<>
      <span className="text-[13px] font-semibold text-label" data-testid="question-count">Question {phase.at + 1} of {phase.questions.length}</span>
      <label className="flex flex-col gap-3">
        <h1 className="m-0 text-[22px] font-bold leading-[1.3]" data-testid="question-text">{q.question}</h1>
        <textarea ref={answerRef} value={draft} onChange={(e) => setDraft(e.target.value.slice(0, ANSWER_INPUT_MAX))} rows={4} data-testid="question-answer"
          placeholder="In your own words"
          className="w-full rounded-[14px] border border-white/10 bg-row p-4 font-[inherit] text-[16px] text-cream placeholder:text-label" />
      </label>
      <div className="flex flex-col gap-3">
        <button type="button" className={btnMain} data-testid="question-next" disabled={!draft.trim()} onClick={next}>{last ? 'Continue' : 'Next question'}</button>
        {(q.canSkip || answered > 0) && (
          <button type="button" className={btnGhost} data-testid="skip-and-write"
            onClick={() => setSkipAsk(true)}>{answered > 0 ? 'Skip the rest and write' : 'Skip and write'}</button>
        )}
      </div>
      {skipAsk && (
        <SkipWarning note={q.skipNote}
          onAnswer={() => { setSkipAsk(false); requestAnimationFrame(() => answerRef.current?.focus()) }}
          onWriteAnyway={() => { setSkipAsk(false); save(); void step('directions', true) }} />
      )}
    </>, 'flow-questions')
  }

  if (phase.kind === 'directions') {
    const chosen = phase.directions.find((d) => d.kind === picked) ?? null
    if (phase.directions.length === 0) {
      return shell(<>
        <h1 className="m-0 text-[24px] font-bold">Twin needs a little more from you</h1>
        <button type="button" className={btnMain} onClick={() => void step('questions', false)}>Answer a question</button>
      </>, 'flow-directions')
    }
    return shell(<>
      <h1 className="m-0 text-[24px] font-bold">Pick a direction</h1>
      <div role="radiogroup" aria-label="Pick a direction" className="flex flex-col gap-3">
        {phase.directions.map((d) => (
          <button key={d.kind} type="button" role="radio" aria-checked={picked === d.kind} data-testid={`direction-${d.kind}`}
            onClick={() => setPicked(d.kind)}
            className={cn(tap, 'flex w-full flex-col gap-2 rounded-[16px] border p-4 text-left font-[inherit] text-cream',
              picked === d.kind ? 'border-coral bg-[rgba(255,91,123,0.10)]' : 'border-white/10 bg-[#131318]')}>
            <b className="text-[17px]">{d.label}</b>
            <span className="text-[14.5px] leading-[1.45] text-sand">{d.gist}</span>
            {d.hook && <span className="text-[13.5px] text-sand-muted">Opens with: “{d.hook}”</span>}
            {d.uses.length > 0 && <span className="text-[12.5px] text-label">Uses: {d.uses.map((u) => u.text).join(' · ')}</span>}
            {d.needs.length > 0 && <span className="text-[12.5px] text-amber-soft">Still needs: {d.needs.join(', ')}</span>}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <button type="button" className={btnMain} data-testid="direction-write" disabled={!chosen} onClick={() => chosen && void write(chosen)}>Write it</button>
        <button type="button" className={btnGhost} data-testid="let-twin-pick" onClick={() => void write(phase.directions[0])}>Let Twin pick</button>
      </div>
      <p className="m-0 text-[13px] text-label">Writing uses one video. Nothing so far did.</p>
    </>, 'flow-directions')
  }

  // stop
  return shell(<>
    <h1 className="m-0 text-[24px] font-bold">One more thing from you</h1>
    {phase.missing.length > 0 && (
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px] text-sand" data-testid="stop-missing">
        {phase.missing.map((m) => <li key={m}>· {m}</li>)}
      </ul>
    )}
    {phase.refunded && <p className="m-0 text-[13.5px] text-teal-soft">Your video was put back.</p>}
    {phase.questions.length > 0
      ? <button type="button" className={btnMain} onClick={() => { setDraft(answersRef.current[phase.questions[0].key] ?? ''); setPhase({ kind: 'question', questions: phase.questions, at: 0 }) }}>Answer {phase.questions.length === 1 ? 'it' : 'them'}</button>
      : <button type="button" className={btnMain} onClick={() => nav('/v2')}>Back to Create</button>}
  </>, 'flow-stop')
}

/**
 * The skip pop-up (owner, 15 Dec; design: phone frame 3.8, laptop "Skip
 * warning"). A sheet from the bottom on the phone, a centred card on wider
 * screens. Escape or a tap outside goes back to the question.
 */
function SkipWarning({ note, onAnswer, onWriteAnyway }: { note: SkipNote; onAnswer: () => void; onWriteAnyway: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onAnswer() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onAnswer])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(7,7,10,0.74)] sm:items-center sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onAnswer() }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="skip-title" aria-describedby="skip-body" data-testid="skip-warning"
        className="relative flex w-full max-w-[440px] flex-col items-center overflow-hidden rounded-t-[28px] border border-b-0 border-white/[0.14] bg-[#17171D] px-5 pb-7 pt-7 sm:rounded-[24px] sm:border-b sm:px-8">
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[-170px] h-[300px] w-[300px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,179,71,0.22)_0%,rgba(255,91,123,0.08)_40%,rgba(255,91,123,0)_70%)]" />
        <svg aria-hidden="true" width="56" height="56" viewBox="0 0 24 24" fill="none" className="relative">
          <defs><linearGradient id="skip-mark" x1="4" y1="12" x2="20" y2="20" gradientUnits="userSpaceOnUse"><stop stopColor="#FFB347" /><stop offset="0.5" stopColor="#FF5B7B" /><stop offset="1" stopColor="#65E5D8" /></linearGradient></defs>
          <rect x="6" y="4.6" width="12" height="2.7" rx="1.35" fill="#F6F1E9" /><rect x="10.65" y="7.3" width="2.7" height="4.7" fill="#F6F1E9" />
          <rect x="10.65" y="12" width="2.7" height="4.7" fill="url(#skip-mark)" /><rect x="6" y="16.7" width="12" height="2.7" rx="1.35" fill="url(#skip-mark)" />
        </svg>
        <h2 id="skip-title" className="relative m-0 mt-3.5 text-center text-[26px] font-extrabold leading-[1.12] tracking-[-0.03em] sm:text-[28px]">{note.title}</h2>
        <p id="skip-body" className="relative m-0 mt-2.5 text-center text-[15.5px] leading-[1.5] text-sand sm:text-[16px]">{note.body}</p>
        <div className="relative mt-6 flex w-full flex-col gap-2.5">
          <button type="button" className={btnMain} data-testid="skip-answer" autoFocus onClick={onAnswer}>{note.answer}</button>
          <button type="button" className={cn(btnGhost, 'text-cream')} data-testid="skip-write-anyway" onClick={onWriteAnyway}>{note.writeAnyway}</button>
        </div>
      </div>
    </div>
  )
}
