// CREATE, STEPS 3-5 — Questions → Pick a direction → Write (owner, 10 Dec 2026).
//
// Speaks only server contract v1 (lib/createFlowV1.ts). There is no other build
// screen and no other order, for every account. Nothing is charged before the
// write, and the write is charged once per idempotency key.
//
// Phone-first: one question per screen, thumb-size buttons (48px+), one column.
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, Navigate } from 'react-router-dom'
import { Bookmark, Check } from 'lucide-react'
import {
  buildRecordingScript, saveRecordingScript, ingestReference, getJob, judgeFit, warningForPickedVideo,
  recordTalkingHeadChoice, classifyReferenceRead, REFERENCE_UNREAD_TEXT, isReadCapacityExhausted,
  type FitWarning,
} from '../../lib/api'
import { platformFromUrl } from '@twinai/shared'
import { TalkingHeadWarning } from '../../components/TalkingHeadWarning'
import { readCreatorCtas } from '../../lib/creatorCtasRead'
import { useAuth } from '../../context/AuthContext'
import {
  callFlow, flowBody, setupProblem, isLinkStart,
  type FlowSetup, type FlowQuestion, type FlowDirection, type FlowStepName, type FlowCall, type Ingredient,
} from '../../lib/createFlowV1'
import { CreatePage, StepHeader, MainButton, QuietButton, CostPill, PartsRow, SoFar, tap, hairline, eyebrow, titleCls } from './createUi'
import { cn } from '../../lib/cn'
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
/** The line under each question, by the script part it fills (handoff A3). */
const NEED_LINE: Record<Ingredient, string> = {
  hook: 'Twin needs one surprising moment from you. It never makes one up.',
  problem: 'Twin needs the problem in your words. It never makes one up.',
  proof: 'Twin needs one real result from you. It never makes one up.',
  payoff: 'Twin needs what they should take away. It never makes one up.',
}

export default function V2Flow() {
  const nav = useNavigate()
  const { refreshProfile } = useAuth()
  const navState = useLocation().state as { setup?: FlowSetup; display?: Record<string, string> } | null
  const setup = navState?.setup ?? null
  const display = navState?.display ?? null
  const [have, setHave] = useState<Ingredient[]>([])
  const [phase, setPhase] = useState<Phase>({ kind: 'loading', label: 'Looking at what Twin knows' })
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [pct, setPct] = useState(6)
  const [active, setActive] = useState(0)
  const [writingHook, setWritingHook] = useState<string | null>(null)
  const transcriptRef = useRef<string | null>(null)
  const answersRef = useRef(answers)
  answersRef.current = answers
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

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
      setHave(r.have ?? [])
      if (r.questions.length === 0) { void step('directions', false); return }
      setDraft(answersRef.current[r.questions[0].key] ?? '')
      setPhase({ kind: 'question', questions: r.questions, at: 0 })
      return
    }
    if (r.step === 'directions') {
      // The first card is picked by default (handoff A4).
      setPicked(r.directions[0]?.kind ?? null)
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
    setWritingHook(d.hook)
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
            void recordTalkingHeadChoice({ jobId, reason: decision.reason as Parameters<typeof recordTalkingHeadChoice>[0]['reason'], framesLookedAt: early.framesLookedAt ?? null, choice: useIt ? 'used_anyway' : 'picked_another' })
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

  const aside = display
    ? <SoFar rows={Object.entries(display)} onChange={() => nav('/v2')} parts={<PartsRow have={have} current={phase.kind === 'question' ? phase.questions[phase.at]?.ingredient ?? null : null} />} />
    : undefined
  const back = () => nav('/v2')
  const shell = (children: React.ReactNode, testid: string, stepNo: 1 | 2 | 3 = 2) => (
    <CreatePage testid={testid} aside={aside}>
      <StepHeader step={stepNo} onBack={back} />
      {children}
    </CreatePage>
  )

  if (problem) {
    return shell(<><h1 className={titleCls}>{problem}</h1><MainButton onClick={back}>Back to Create</MainButton></>, 'flow-problem')
  }

  if (phase.kind === 'loading') {
    return shell(<p role="status" aria-live="polite" className="m-0 text-[17px] text-sand">{phase.label}…</p>, 'flow-loading')
  }

  if (phase.kind === 'fit') {
    const r = phase.resolve
    return shell(<TalkingHeadWarning warning={phase.warning} onPickAnother={() => r(false)} onUseAnyway={() => r(true)} />, 'flow-fit')
  }
  if (phase.kind === 'lowSpeech') {
    const r = phase.resolve
    return shell(<>
      <p role="alert" className="m-0 text-[16px] leading-[1.5] text-amber">{phase.text}</p>
      <div className="mt-auto flex flex-col gap-1">
        <MainButton pinned={false} onClick={() => r(true)}>Use it anyway</MainButton>
        <QuietButton onClick={() => r(false)}>Pick another</QuietButton>
      </div>
    </>, 'flow-low-speech')
  }

  if (phase.kind === 'writing') {
    return (
      <CreatePage testid="flow-writing" aside={aside}>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 py-16 text-center" role="status" aria-live="polite">
          <h1 className="m-0 text-[28px] font-bold tracking-[-0.02em]">Writing your script</h1>
          <div className="h-1 w-full max-w-[320px] overflow-hidden rounded-full bg-white/[.12]">
            <div className="btn-gradient block h-full !rounded-full !p-0 transition-[width] duration-700" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-[13.5px] text-sand">{WRITE_STEPS[Math.min(active, WRITE_STEPS.length - 1)]}</span>
          {writingHook && <p className="m-0 max-w-[420px] text-[17px] text-sand">“{writingHook}”</p>}
        </div>
      </CreatePage>
    )
  }

  if (phase.kind === 'error') {
    return shell(<>
      <h1 className={titleCls}>That didn’t work</h1>
      <p role="alert" className="m-0 text-[16px] text-sand">{phase.text}</p>
      <MainButton onClick={phase.retry}>Try again</MainButton>
    </>, 'flow-error')
  }

  if (phase.kind === 'question') {
    const q = phase.questions[phase.at]
    const last = phase.at === phase.questions.length - 1
    const save = () => setAnswers((a) => (draft.trim() ? { ...a, [q.key]: draft.trim() } : a))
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
      <div className="lg:hidden"><PartsRow have={have} current={q.ingredient} /></div>
      <div className="flex flex-col gap-3">
        <span className="text-[14px] text-sand" data-testid="question-count">Question {phase.at + 1} of {phase.questions.length}</span>
        <h1 className="m-0 text-[30px] font-bold leading-[1.1] tracking-[-0.02em] lg:text-[44px]" data-testid="question-text">{q.question}</h1>
        <p className="m-0 text-[15px] text-sand">{NEED_LINE[q.ingredient ?? 'proof']}</p>
      </div>
      <textarea value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 600))} data-testid="question-answer" aria-label={q.question}
        placeholder="Say it like you would tell a friend"
        className={cn(hairline, 'h-[168px] w-full resize-none rounded-[18px] bg-ink3 p-4 font-[inherit] text-[17px] text-cream placeholder:text-stone focus:outline focus:outline-2 focus:outline-coral')} />
      <p className="m-0 flex items-center gap-2 text-[13.5px] text-sand"><Bookmark className="h-4 w-4 shrink-0" aria-hidden />Saved to what Twin knows. You are never asked twice.</p>
      <div className="mt-auto flex flex-col gap-1">
        <MainButton pinned={false} data-testid="question-next" disabled={!draft.trim() && !q.canSkip} onClick={next}>{last ? 'See directions' : 'Next question'}</MainButton>
        <QuietButton data-testid="skip-and-write" onClick={() => { save(); void step('directions', true) }}>Skip and write</QuietButton>
      </div>
    </>, 'flow-questions', 2)
  }

  if (phase.kind === 'directions') {
    const chosen = phase.directions.find((d) => d.kind === picked) ?? null
    if (phase.directions.length === 0) {
      return shell(<>
        <h1 className={titleCls}>Twin needs a little more from you</h1>
        <MainButton onClick={() => void step('questions', false)}>Answer a question</MainButton>
      </>, 'flow-directions', 3)
    }
    return shell(<>
      <div className="flex flex-col gap-2">
        <h1 className={titleCls}>Pick a direction</h1>
        <p className="m-0 text-[16px] text-sand">Three ways to tell it, built from your answers.</p>
      </div>
      <div role="radiogroup" aria-label="Pick a direction" className="flex flex-col gap-[10px] lg:grid lg:grid-cols-3">
        {phase.directions.map((d) => {
          const on = picked === d.kind
          return (
            <button key={d.kind} type="button" role="radio" aria-checked={on} data-testid={`direction-${d.kind}`}
              onClick={() => setPicked(d.kind)}
              className={cn(tap, 'flex w-full flex-col gap-2 rounded-[18px] p-4 text-left font-[inherit] text-cream lg:min-h-[340px]',
                on ? 'border-[1.5px] border-coral bg-[#1C0D12]' : cn(hairline, 'bg-ink3'))}>
              <span className="flex items-start justify-between gap-3">
                <b className="text-[19px] leading-[1.2]">{d.label}</b>
                <span className={cn('flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full', on ? 'bg-coral text-ink' : 'border-2 border-white/30')} aria-hidden>
                  {on && <Check className="h-[14px] w-[14px]" strokeWidth={3} />}
                </span>
              </span>
              <span className="text-[15px] leading-[1.45] text-sand">{d.gist}</span>
              {on && (d.hook || d.uses.length > 0 || d.playbookVideos) && (
                <span className="flex flex-col gap-1 rounded-[14px] bg-ink p-3">
                  {d.hook && <>
                    <span className={cn(eyebrow, 'text-coral')}>Opens with</span>
                    <span className="text-[17px] font-semibold leading-[1.3] lg:text-[24px]">“{d.hook}”</span>
                  </>}
                  {d.uses.length > 0 && <span className="text-[13.5px] text-sand">Uses {d.uses[0].text}</span>}
                  {d.playbookVideos && <span className="text-[13.5px] text-sand">From {d.playbookVideos} videos in your niche</span>}
                </span>
              )}
              {d.needs.length > 0 && <span className="text-[13.5px] font-medium text-amber">Still needs {d.needs[0]}</span>}
            </button>
          )
        })}
      </div>
      <div className="mt-auto flex flex-col gap-1 lg:flex-row-reverse lg:items-center lg:gap-4">
        <MainButton pinned={false} className="lg:w-[260px]" data-testid="direction-write" disabled={!chosen} onClick={() => chosen && void write(chosen)}>Write it <CostPill /></MainButton>
        <QuietButton className="lg:w-auto lg:px-6" data-testid="let-twin-pick" onClick={() => void write(phase.directions[0])}>Let Twin pick</QuietButton>
      </div>
      <p className="m-0 text-center text-[13.5px] text-sand lg:text-right">Nothing so far was charged.</p>
    </>, 'flow-directions', 3)
  }

  // stop
  return shell(<>
    <h1 className={titleCls}>One more thing from you</h1>
    {phase.missing.length > 0 && (
      <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[16px] text-sand" data-testid="stop-missing">
        {phase.missing.map((m) => <li key={m}>· {m}</li>)}
      </ul>
    )}
    {phase.refunded && <p className="m-0 text-[13.5px] text-teal">Your video was put back.</p>}
    {phase.questions.length > 0
      ? <MainButton onClick={() => { setDraft(answersRef.current[phase.questions[0].key] ?? ''); setPhase({ kind: 'question', questions: phase.questions, at: 0 }) }}>Answer {phase.questions.length === 1 ? 'it' : 'them'}</MainButton>
      : <MainButton onClick={back}>Back to Create</MainButton>}
  </>, 'flow-stop')
}
