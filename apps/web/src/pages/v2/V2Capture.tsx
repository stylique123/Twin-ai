// Screen 4 — Teleprompter or Upload. REAL capture, driven by the Recording Script.
//
// Teleprompter records ONE continuous MediaRecorder session, pausing between
// scenes (so the output is a single valid clip with no dead air between scenes).
// The finished take is autosaved to the private `takes` bucket the moment
// recording ends. AI editing is being rebuilt — this screen only records, saves
// and lets the creator download their raw take.
//
// Only talking scenes (show_in_teleprompter) are recorded. Takes are preserved
// in-memory across back/exit.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  captureConstraints, fallbackConstraints, verifyCapture, DEFAULT_CAPTURE_INTENT,
  preRollChecklist,
} from '@twinai/shared'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Camera, ChevronLeft, FlipHorizontal, SwitchCamera, Sparkles, RotateCcw, UploadCloud, Film, X } from 'lucide-react'
import { PreflightPanel } from '../../components/PreflightPanel'
import { loadRecordingScript, setWpm, establishDurableRecordingScriptLive, prepareCaptureMode } from '../../lib/api'
import { acceptedFinalStamp, stampAcceptedFinalLive } from '../../lib/api'
import { upgradeOnCapture, updateGenerationChoice } from '../../lib/api'
import { buildRecordingScript } from '../../lib/api'
import { pickRecorderMime, getGeneration, uploadSourceRecording, newRecordingAttemptId, UploadOnce } from '../../lib/api'
import { buildTeleprompterIntent, captureScriptSha256, sha256Hex, normalizeDialogue } from '../../lib/api'
import type { CaptureUploadPayload } from '../../lib/api'
import { saveTakePointer, clearTakePointer } from '../../lib/savedTake'
import { safeToShow } from '../../lib/api'
import { logSessionEvent } from '../../lib/api'
import { cn } from '../../lib/cn'
import { Aurora } from '../../components/Aurora'
import '../../styles/app.css'
import {
  type RecordingScript,
  type RecordingScene,
  type WpmPreset,
  WPM_PRESETS,
  teleprompterScenes,
  estimateDurationSec,
  sceneTimeCapSec,
  keepBeforeScene,
  projectAcceptedSegments,
} from '../../lib/timeline'
// ⚖️ THE VOCABULARY FOR "BYTES SENT IS NOT BYTES KEPT", from the module that
// records why it exists. `SaveStage` and its labels were built after a creator
// watched a take reach 100% and then be refused — and until this change nothing
// in the app read either of them.
import { saveStageLabel, type SaveStage } from '@twinai/shared'

// The single scene-by-scene recorder — served at BOTH the live `/record/:id`
// route and the V2 `/v2/capture/:id` route, so there is one capture flow for the
// whole app. The only per-route difference is where Back returns to.
export default function V2Capture() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const mode = params.get('mode') === 'upload' ? 'upload' : 'record'
  const nav = useNavigate()
  // Back always returns to the plan (Result) — the single plan screen for the flow.
  const onBack = () => nav(`/result/${id}`)
  return <CaptureGate genId={id} mode={mode} onBack={onBack} />
}

// The ONE capture-mode gate. Both modes route through the shared prepareCaptureMode
// seam (recordingScriptApi): UPLOAD is usable immediately and does ZERO script work
// (Constitution §5.1 — it is not recorded against a script, so a legacy null timeline
// is fine); RECORD uses an already-persisted script directly, or for a legacy null
// script synthesizes from the blueprint → strict-persists → reloads → proves equality
// before the teleprompter is usable. Recording against an in-memory-only or drifted
// script would deterministically fail the create RPC's capture_script_sha_mismatch, so
// a prepare failure blocks recording visibly + retryably — never a lost take.
type CaptureFailure = 'load' | 'persist_failed' | 'reload_failed' | 'mismatch' | 'unexpected'

// ⚖️ BEST EFFORT, LIKE EVERY MEASUREMENT ON A CREATOR'S PATH. A telemetry
// failure must never stand between someone and their teleprompter, so this
// swallows its own errors and is deliberately not awaited by the caller.
//
// ⚠️ NULL IS A REAL ANSWER AND IS NOT WRITTEN. A script with no spoken words is
// not an acceptance of an empty script; it is an event that did not happen, and
// a row saying otherwise would be a phantom in the corpus this exists to keep
// clean.
async function stampAcceptedFinal(script: RecordingScript): Promise<void> {
  try {
    const stamp = acceptedFinalStamp(script)
    if (!stamp) return
    await stampAcceptedFinalLive(stamp)
  } catch { /* never block the recorder on a measurement */ }
}

// AGREEMENT AND INATTENTION WERE THE SAME ROW.
//
// ⚠️ `Result.tsx` WRITES `default` IN ITS LOAD EFFECT, before the creator has had
// time to read anything — so the value records that a browser fetched a row, not
// anything about a person. A creator who read all five options and was happy
// with ours is stored identically to one who glanced at the page and never came
// back.
//
// ⚖️ THE ALTERNATIVES ARE NOT HIDDEN — all five render in one always-visible grid
// on `Result`, no toggle — so the missing fact was never "did they see the
// others". It is whether they reached a moment where keeping ours cost them
// something. This is that moment: they are entering the teleprompter with our
// recommendation still selected, which is AGREEMENT.
//
// ⚠️ AN UPGRADE ONLY, AND `upgradeOnCapture` IS WHAT ENFORCES IT. A `creator`
// row is a real preference and must survive; `freeform` is their own words; an
// already-upgraded row is a re-entry, and re-entering is not a second agreement
// any more than it is a second acceptance. A NULL choice stays NULL — minting
// agreement from nothing would claim we know they saw a recommendation we cannot
// prove was ever shown.
async function markHookAgreement(genId: string): Promise<void> {
  try {
    const g = await getGeneration(genId)
    const next = upgradeOnCapture(g?.hook_choice ?? null)
    if (!next) return
    await updateGenerationChoice(genId, { hook_choice: next })
  } catch { /* never block the recorder on a measurement */ }
}

function CaptureGate({ genId, mode, onBack }: { genId: string; mode: 'upload' | 'record'; onBack: () => void }) {
  const [timeline, setTimeline] = useState<RecordingScript | null>(null)
  const [uploadReady, setUploadReady] = useState(false)
  const [failed, setFailed] = useState<CaptureFailure | null>(null)
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let alive = true
    setFailed(null); setTimeline(null); setUploadReady(false)
    ;(async () => {
      try {
        // ⚖️ FETCHED ONCE AND SHARED, LAZILY. Both `selectedHook` and
        // `synthScript` need the generation row; memoising keeps entering record
        // mode at one read instead of two, and calling it only from inside
        // `prepareCaptureMode` keeps UPLOAD at zero reads, which that module
        // states as an invariant.
        let genOnce: ReturnType<typeof getGeneration> | null = null
        const generation = () => (genOnce ??= getGeneration(genId))
        const r = await prepareCaptureMode(mode, {
          loadScript: () => loadRecordingScript(genId),
          synthScript: async () => {
            const g = await generation()
            return g ? buildRecordingScript({ generationId: genId, blueprint: g.blueprint, selectedHook: g.selected_hook }) : null
          },
          establish: (t) => establishDurableRecordingScriptLive(t),
          // ⚠️ THE HOOK THE CREATOR ACTUALLY TAPPED. Without it a persisted
          // script keeps whichever hook the blueprint put in scene 1, and the
          // camera reads a line she did not choose — the defect #927 is named
          // for and did not reach.
          selectedHook: async () => (await generation())?.selected_hook ?? null,
        })
        if (!alive) return
        if (r.ready && r.mode === 'upload') { setUploadReady(true); return }
        if (r.ready && r.mode === 'record') {
          // ⚠️ THE ONE MOMENT A CREATOR STOPS ARGUING WITH THE SCRIPT. `script_edits`
          // records every change with its before and after, and cannot say which
          // version they stopped at — so the pair that carries signal (what we
          // wrote → what they were willing to say out loud) has never been
          // assemblable. Opening the recorder is the acceptance; a save is
          // mid-thought.
          //
          // ⚖️ STAMPED, NOT COUNTED. Creators open the recorder, back out, change
          // a line and return. The stamp carries a hash of the spoken words so a
          // reader takes the latest DISTINCT hash; counting entries would report
          // someone checking their script three times as three acceptances.
          void stampAcceptedFinal(r.script)
          // ⚖️ THE SAME SEAM, THE SAME RULE. Both are measurements of the one
          // moment a creator stops arguing; neither is awaited, and neither may
          // stand between someone and their teleprompter.
          void markHookAgreement(genId)
          setTimeline(r.script); return
        }
        console.warn('capture_prepare_failed', { generationId: genId, reason: r.reason })
        setFailed(r.reason)
      } catch {
        console.warn('capture_prepare_failed', { generationId: genId, reason: 'unexpected' })
        if (alive) setFailed('unexpected')
      }
    })()
    return () => { alive = false }
  }, [genId, mode, nonce])

  if (mode === 'upload') {
    if (uploadReady) return <UploadMode genId={genId} onBack={onBack} />
    return <div className="min-h-[100dvh] grid place-items-center bg-ink text-sand">Loading…</div>
  }
  if (!timeline) {
    if (failed) {
      const copy: Record<CaptureFailure, { title: string; detail: string }> = {
        load: {
          title: "We couldn't load your video plan",
          detail: 'Your script is safe in your Library. Check your connection, then retry.',
        },
        persist_failed: {
          title: "We couldn't save your script for recording",
          detail: 'Twin could not confirm that this script belongs to your signed-in session. Retry once; if it continues, sign in again.',
        },
        reload_failed: {
          title: "We couldn't verify your saved script",
          detail: 'The save could not be read back safely. Retry before recording.',
        },
        mismatch: {
          title: 'Your script changed while opening',
          detail: 'Go back to the plan, review the latest script, then open the teleprompter again.',
        },
        unexpected: {
          title: "We couldn't prepare your script for recording",
          detail: 'A temporary account or connection error interrupted preparation. Retry before recording.',
        },
      }
      const message = copy[failed]
      return (
        <div className="min-h-[100dvh] grid place-items-center bg-ink text-cream px-6">
          <div className="max-w-sm text-center">
            <p className="font-semibold">{message.title}</p>
            <p className="mt-1 text-sm text-white/60">{message.detail}</p>
            <div className="mt-4 flex justify-center gap-2">
              <button onClick={() => setNonce((n) => n + 1)} className="rounded-xl bg-cream text-ink font-semibold px-5 py-2 text-sm">Retry</button>
              <button onClick={onBack} className="rounded-xl border border-white/20 px-5 py-2 text-sm text-cream">Back</button>
            </div>
          </div>
        </div>
      )
    }
    return <div className="min-h-[100dvh] grid place-items-center bg-ink text-sand">Loading…</div>
  }
  return <Teleprompter genId={genId} timeline={timeline} setTimeline={setTimeline} onBack={onBack} />
}

function Teleprompter({ genId, timeline, setTimeline, onBack }: {
  genId: string
  timeline: RecordingScript
  setTimeline: (t: RecordingScript) => void
  onBack: () => void
}) {
  const nav = useNavigate()
  const scenes = useMemo(() => teleprompterScenes(timeline), [timeline])
  const [i, setI] = useState(0)
  const [recording, setRecording] = useState(false)
  const [between, setBetween] = useState(false)
  const [exitSheet, setExitSheet] = useState(false)
  // Mirror into a ref so the recording timer can read it without re-subscribing.
  useEffect(() => { exitSheetRef.current = exitSheet }, [exitSheet])

  // Guard against losing a recording to an accidental refresh / tab close / phone
  // lock: warn (native "Leave site?" prompt) whenever a take is being recorded or
  // reviewed but not yet safely autosaved server-side. beforeunload only fires on
  // real browser unloads, not SPA navigation.
  const dirtyRef = useRef(false)
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])
  const [camError, setCamError] = useState<string | null>(null)
  // 'saving' → autosave upload in flight · 'saved' → take is in the takes bucket ·
  // 'failed' → autosave failed (Download is the only way to keep the take).
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  // HOW FAR THE UPLOAD ACTUALLY GOT.
  //
  // `uploadSourceRecording` has taken an onProgress callback all along and the
  // teleprompter passed `undefined`, so this screen showed one static sentence
  // from the first byte to the last. A creator watching "Saving to your library…"
  // cannot tell a slow upload from a dead one — and on the run that produced this
  // fix, the take never saved and the screen never said so.
  const [savePct, setSavePct] = useState(0)
  // The last moment bytes moved. A stalled upload is not an error: fetch/XHR on a
  // phone that loses its connection mid-PUT can hang without ever rejecting, which
  // is why 'saving' could outlive the upload entirely. Silence needs its own
  // deadline or it is indistinguishable from progress.
  const progressAtRef = useRef(0)
  // ── 100%, AND THEN IT FAILED ──────────────────────────────────────────────
  //
  // ⚠️⚠️ THE SENTENCE BESIDE THE BAR USED TO READ "Saving to your library… 100%"
  // AND THEN FLIP TO A FAILURE. `savePct` comes from `xhr.upload.onprogress`,
  // which reaches 1.0 when the BROWSER FINISHES WRITING THE REQUEST BODY — the
  // server has not answered, and a refusal arrives after that moment. So the
  // screen asserted the save had all but happened at the exact instant it was
  // least entitled to. `uploadCeiling.ts` says this in its own words ("bytes
  // sent is not bytes kept") and shipped `SaveStage` to fix it; NOTHING READ IT.
  //
  // ⚖️ DERIVED, NEVER A SECOND PIECE OF STATE. Two notions of how far the save
  // got is how one of them goes stale — and the honest stage is a pure function
  // of the two facts already here.
  //
  // ⚖️ 'idle' IS NOT A SaveStage AND MUST NOT BECOME ONE. Nothing is being
  // saved before the creator asks, so there is no stage to name.
  // ⚖️ THE TWO IN-FLIGHT STAGES ONLY, AND DELIBERATELY NOT THE TERMINAL ONES.
  // `saveStageLabel('saved')` is the word "Saved"; this screen says "Saved to
  // your library — safe even if you close this tab", and the failure arm says
  // WHICH of five causes it was. Both carry more than a label can, so mapping
  // them through one would be a downgrade dressed as consistency — and a
  // `saveStage` computed for arms nothing reads is a value discarded at the
  // point of use, which is the defect this whole change is an instance of.
  const saveStage: Extract<SaveStage, 'uploading' | 'finishing'> | null =
    saveState !== 'saving' ? null : savePct >= 1 ? 'finishing' : 'uploading'
  // WHY THE REASON IS STATE AND NOT A CONSOLE LINE.
  //
  // `saveSourceOnce` can fail in five distinct places — no recorded scenes, the
  // script SHA, the accepted-window projection, the intent contract, and the
  // upload itself. Every one of them used to land in `.catch(() => 'failed')`,
  // which threw the reason away. The creator saw one sentence telling them to
  // retry, and retrying a provenance mismatch fails identically forever.
  //
  // It is worse than a bad message: the edit handoff below renders only when
  // the save reaches `saved`, so a silent failure here presents as "TwinAI has
  // no editor" — which is what a creator reported, and what the single
  // production source asset stuck in `uploading` with no object behind it is
  // the database's version of. The pipeline was never reached, and nothing on
  // the screen or in the row said why.
  const [saveError, setSaveError] = useState<string | null>(null)

  // One place to record a failed save, so the two callers cannot disagree about
  // what a failure leaves behind. Logged AND surfaced: the log is for us, the
  // sentence is for the creator, and neither substitutes for the other.
  const failSave = (e: unknown) => {
    const msg = e instanceof Error && e.message.trim() ? e.message.trim() : 'The upload did not complete.'
    console.warn('[capture] source save failed', e)
    setSaveError(msg)
    setSaveState('failed')
  }
  // Teleprompter feel: font size (S/M/L/XL) + a per-scene timing clock so the script
  // can advance word-by-word in step with the chosen WPM.
  // [desktop, phone] px per size, from the Record boards.
  const FONT_PX: [number, number][] = [[19, 22], [23, 26], [27, 31], [32, 36]]
  const [fontIdx, setFontIdx] = useState(1)
  const [sceneElapsed, setSceneElapsed] = useState(0)
  const [mirror, setMirror] = useState(false)   // flip horizontally for teleprompter glass
  const [countdown, setCountdown] = useState(0)  // 3-2-1 before a scene starts
  const [facing, setFacing] = useState<'user' | 'environment'>('user') // front / back camera
  const [reviewUrl, setReviewUrl] = useState<string | null>(null) // raw take to review after recording
  const [camNonce, setCamNonce] = useState(0)    // bump to re-acquire the camera (Re-record)
  const [camReady, setCamReady] = useState(false) // the stream is attached to the preview
  const [setupDone, setSetupDone] = useState(false) // the creator passed the quick check

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  // Set if the MediaRecorder itself errors mid-take (codec hiccup, disk pressure,
  // backgrounded tab) — so a truncated/empty take is caught instead of silently
  // shipped. Cleared on a fresh re-record.
  const recErrRef = useRef<string | null>(null)
  const activeMsRef = useRef(0)        // cumulative ACTIVE (un-paused) recording time
  const segStartRef = useRef(0)        // perf.now() when current active segment began
  const boundsRef = useRef<number[]>([]) // cumulative seconds at each scene boundary
  const linesRef = useRef<string[]>([])  // spoken line per recorded scene
  // Per-scene keep-windows in ACTIVE-recording seconds (= the blob's playback
  // timeline, since pause/resume leaves no gap). On Retake we drop the flubbed
  // window and re-read; the worker trims+concats these and captions each per scene.
  const segmentsRef = useRef<{ start: number; end: number; line: string }[]>([])
  const sceneStartSecRef = useRef(0)   // current scene's window start (active seconds)
  const reviewBlobRef = useRef<Blob | null>(null) // the raw recorded take, kept for review
  // Autosave: the `takes`-bucket path the finished take was uploaded to the instant
  // recording ended, so a refresh doesn't lose it.
  const savedTakePathRef = useRef<string | null>(null)
  // ONE upload per take: autosave/confirm/navigation all share this operation
  // (editor-v2 source-asset contract). reset() only on an explicit re-record.
  const uploadOnceRef = useRef(new UploadOnce<{ path: string }>())
  // The take's recording-attempt identity. Minted once per take; retries reuse
  // it (the DB converges them onto ONE asset); a re-record mints a new one.
  const attemptIdRef = useRef<string | null>(null)
  const liveRef = useRef(false)        // true ONLY while a scene is actively recording (race guard)
  const wakeLockRef = useRef<{ release?: () => Promise<void> } | null>(null) // keep the screen awake mid-take
  const exitSheetRef = useRef(false)   // freeze the auto-advance while "Discard this take?" is open
  const finishRef = useRef<() => void>(() => {}) // latest finishScene, callable from the timer
  const promptScrollRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLParagraphElement>(null)

  const scene = scenes[i]
  const last = i >= scenes.length - 1
  const next = scenes[i + 1]

  // Running-prompter timing: how many words SHOULD be read by now at the chosen WPM,
  // and the scene's estimated length — drives the word highlight + the timing bar.
  const words = useMemo(() => (scene?.dialogue || '').split(/\s+/).filter(Boolean), [scene])
  const wpmVal = WPM_PRESETS[timeline.wpm]
  // NOBODY STARTS SPEAKING ON THE FRAME THE LIGHT GOES RED. The prompter used to
  // count the first word as read at t=0, so the creator was already behind before
  // they had drawn breath, and every word after inherited that debt. A short
  // lead-in is what a human does anyway.
  const PROMPTER_LEAD_IN_SEC = 0.8
  const readSec = Math.max(0, sceneElapsed - PROMPTER_LEAD_IN_SEC)
  const readCount = recording ? Math.floor((readSec / 60) * wpmVal) : -1
  // ONE CLOCK FOR BOTH MOTIONS.
  //
  // Reported from a real recording run: "there's two scrollers — one going down,
  // the other highlighting", and scene 2's prompter "vanished in two seconds".
  // Both are this number. The highlight advances on WORDS-over-WPM; the glide
  // used to advance on the scene's PLANNED seconds. Those are different clocks
  // and they disagree by however much the plan's estimate was wrong.
  //
  // Scene 2 is the worst case and it is not rare: a beat planned at "about 5s"
  // carrying ~45 words of dialogue. The highlight paced it at ~20 seconds. The
  // glide ran the entire text past the read-line in five — so the words scrolled
  // off while the creator was still on the first line of them.
  //
  // The prompter now moves with the reader: progress is the share of the WORDS
  // that should have been spoken, so the word being highlighted is the word at
  // the read-line, by construction rather than by coincidence. The plan's own
  // number still drives the timing bar and the auto-stop cap — this changes what
  // the TEXT does, not what the scene is worth. The glide itself is computed per
  // frame in the rAF tick below, from the same words-over-WPM sum.
  // THE SCENE'S OWN LENGTH, not a second opinion about it.
  //
  // This used to re-derive the estimate from the words right here, ignoring
  // `scene.duration_sec` entirely — a second estimator for a fact the scene
  // already carries. The two agreed only by coincidence, and the moment the
  // adapter's number came from anywhere other than the same words-over-WPM sum
  // (a beat plan's decided target, an edit, a future planner) the screen the
  // creator actually films against would have quietly disagreed with the plan
  // they read. `totalDurationSec` was already summing `duration_sec`, so the
  // total and the per-scene numbers could not both be right.
  const plannedSec = Math.max(1, Math.round(
    typeof scene?.duration_sec === 'number' && scene.duration_sec > 0
      ? scene.duration_sec
      : estimateDurationSec(scene?.dialogue ?? null, timeline.wpm),
  ))
  const estSec = plannedSec

  // THE CAP IS NOT THE TARGET, and conflating them would cut people off.
  //
  // `sceneTimeCapSec` AUTO-STOPS the recording. A beat planned for 6 seconds
  // whose words actually take 14 would stop the creator mid-sentence, and they
  // would have no idea why — the plan being optimistic is our problem to absorb,
  // not theirs to discover while filming.
  //
  // So the cap is sized on whichever is LONGER: what was planned, or what the
  // words on screen genuinely need. The target still guides them; the ceiling
  // just refuses to punish them for following it.
  const spokenSec = Math.max(1, Math.round(estimateDurationSec(scene?.dialogue ?? null, timeline.wpm)))
  const sceneLimit = sceneTimeCapSec(Math.max(plannedSec, spokenSec))

  // Tick a per-scene clock only while actively recording THIS scene, and auto-stop
  // the scene the moment it hits its time cap.
  useEffect(() => {
    if (!recording) { setSceneElapsed(0); return }
    const t0 = performance.now()
    setSceneElapsed(0)
    const h = window.setInterval(() => {
      const el = (performance.now() - t0) / 1000
      setSceneElapsed(el)
      // Cap reached → close this scene. Except while the exit sheet is open —
      // auto-advancing BEHIND a "Discard this take?" modal is disorienting.
      if (el >= sceneLimit && !exitSheetRef.current) finishRef.current()
    }, 100)
    return () => window.clearInterval(h)
  }, [recording, i, sceneLimit])

  // A take is "dirty" (worth warning about on unload) while recording, or while a
  // finished take is being reviewed but isn't autosaved server-side yet.
  useEffect(() => { dirtyRef.current = recording || (!!reviewUrl && saveState !== 'saved') }, [recording, reviewUrl, saveState])

  // A SAVE THAT STOPPED IS NOT A SAVE THAT IS SLOW.
  //
  // Reported from the recording run: "Saving to your library…" that never
  // resolved, on a take that never reached the Library. Nothing was wrong with
  // the error handling — `failSave` names five distinct causes. The problem is
  // that a stalled upload produces no error to name. An XHR whose connection
  // dies mid-PUT can sit open indefinitely, so the promise never settles, the
  // catch never runs, and the screen keeps promising something that stopped
  // happening minutes ago.
  //
  // The deadline is on SILENCE, not on total time: a genuinely slow upload keeps
  // firing progress events and is left alone however long it takes. Only an
  // upload where nothing has moved for this long is called stalled.
  //
  // The take itself is never at risk — the Blob is still in memory, Download
  // still works, and Retry reuses the same attempt id so the server resumes the
  // same asset rather than minting a duplicate. So this converts a silent hang
  // into a state with a way out, which is the whole of what it claims to do.
  useEffect(() => {
    if (saveState !== 'saving') return
    const STALL_MS = 45_000
    const h = window.setInterval(() => {
      if (performance.now() - progressAtRef.current < STALL_MS) return
      window.clearInterval(h)
      failSave(new Error('The upload stopped partway. Your take is still on this device — press Retry, or download it to keep it.'))
    }, 2000)
    return () => window.clearInterval(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveState])

  // Real teleprompter motion: the whole script GLIDES UPWARD (translateY on the text
  // block) past a fixed read-line, regardless of length — not a word-by-word jump.
  // Idle: parked with the first lines at the read-line. Recording: travels up over
  // the scene's estimated time. Mirror is folded into the same transform so it's
  // always accurate.
  //
  // The box/text are measured INSIDE the rAF tick (not once at effect start): after
  // the between-scene card unmounts and remounts the prompter, the new scene's
  // element may not be laid out the instant the effect fires — measuring per frame
  // means EVERY scene scrolls, not just the first hook. A floor on travel keeps even
  // a short scene visibly gliding upward.
  const wordCount = words.length
  useEffect(() => {
    const p = textRef.current, box = promptScrollRef.current
    if (!p || !box) return
    // Text is never mirrored (it must stay readable). Mirror flips the CAMERA
    // preview instead (see the <video> transform) — the natural "selfie mirror".
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const readY = box.clientHeight * 0.6         // read-line a touch below middle — text starts lower, sits in a comfortable eye-line
      if (!recording) { p.style.transform = `translateY(${readY}px)`; return }
      const travel = Math.max(p.offsetHeight + readY, box.clientHeight * 0.9) // always a visible glide
      // The SAME word clock `readCount` uses — see the note above it. Read
      // per frame from `now` rather than from `sceneElapsed` so the glide stays
      // smooth at 60fps instead of stepping with that state's 100ms tick.
      const el = Math.max(0, (now - start) / 1000 - PROMPTER_LEAD_IN_SEC)
      const prog = wordCount ? Math.min(1, (el / 60) * wpmVal / wordCount) : Math.min(1, el / estSec)
      p.style.transform = `translateY(${readY - prog * travel}px)`
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [recording, i, estSec, fontIdx, wpmVal, wordCount])

  // Acquire the camera (front or back); re-acquire when the creator flips it. Flipping
  // is only offered before recording starts (see the Flip control), so tearing down
  // the recorder here is safe.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        // ⚠️ `ideal` WAS THE DEFECT. It is a preference: a browser that cannot
        // meet it returns whatever it has — commonly 1280x720 — and this promise
        // still RESOLVES. The teleprompter then framed a creator in portrait
        // while the camera wrote landscape, and nobody looked.
        //
        // ⚖️ ASK EXACTLY FIRST, THEN RELAX THE RESOLUTION BUT NEVER THE SHAPE.
        let stream: MediaStream
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: captureConstraints(DEFAULT_CAPTURE_INTENT, facing), audio: true,
          })
        } catch {
          // A camera that cannot do 1080x1920 may still do another portrait
          // size. OverconstrainedError here is information, not a dead end.
          stream = await navigator.mediaDevices.getUserMedia({
            video: fallbackConstraints(DEFAULT_CAPTURE_INTENT, facing), audio: true,
          })
        }
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return }

        // ⚠️ RESOLVING IS NOT AGREEING. This is the read-back the old code never
        // did: what the camera actually gave, checked against what the project
        // asked for, BEFORE a single frame is recorded.
        const settings = stream.getVideoTracks()[0]?.getSettings?.() ?? {}
        const verdict = verifyCapture(settings.width, settings.height, DEFAULT_CAPTURE_INTENT)
        if (!verdict.ok) {
          stream.getTracks().forEach((t) => t.stop())
          logSessionEvent('client_error', {
            where: 'capture_shape',
            message: `${verdict.reason} ${verdict.width ?? '?'}x${verdict.height ?? '?'}`,
          })
          // ⚖️ CSS WOULD HAVE HIDDEN THIS. Letterboxing a landscape stream inside
          // the portrait frame makes the PREVIEW agree while the recorded file
          // still disagrees — the same defect wearing a costume.
          setCamError(verdict.message)
          return
        }
        // ⚠️ AFTER THE PERMISSION RESOLVED, NOT BEFORE THE PROMPT. Logging on the
        // attempt would count a creator who denied the permission as one who
        // reached the camera, which is the opposite finding.
        // ⚠️ THE GEOMETRY TRAVELS WITH THE EVENT. "the camera opened" was true
        // of the landscape case too; the two numbers are what tell them apart.
        logSessionEvent('camera_opened', { facing, width: verdict.width, height: verdict.height })
        streamRef.current = stream
        if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.muted = true; void videoRef.current.play() }
        setCamReady(true)
      } catch (e) {
        // ⚖️ THE BREAKAGE IS THE EVENT. Without this a creator blocked by a
        // permission dialog and one who simply left both read as "never opened
        // the camera" — same silence, opposite fixes.
        logSessionEvent('client_error', { where: 'getUserMedia', message: e instanceof Error ? e.message : String(e) })
        setCamError(e instanceof Error ? e.message : 'Camera/microphone not available')
      }
    })()
    return () => {
      cancelled = true
      setCamReady(false)
      // ⚠️ LEAVING WITH THE RECORDER STILL LIVE IS THE ABORT. finalizeRecording
      // sets the recorder inactive before this runs on a normal finish, so an
      // ACTIVE recorder here means they walked away mid-take — which is exactly
      // the moment a watched session most needs a reason attached to it.
      if (recRef.current && recRef.current.state !== 'inactive') {
        logSessionEvent('recording_aborted', { scenes_closed: segmentsRef.current.length })
      }
      try { recRef.current?.state !== 'inactive' && recRef.current?.stop() } catch { /* */ }
      recRef.current = null // a flipped camera needs a fresh recorder bound to the new stream
      streamRef.current?.getTracks().forEach((t) => t.stop())
      // Never leave the screen pinned awake after the recorder is gone.
      void wakeLockRef.current?.release?.().catch(() => {})
      wakeLockRef.current = null
    }
  }, [facing, camNonce])

  // Free the raw-take object URL when it changes or on unmount (no blob leak).
  useEffect(() => () => { if (reviewUrl) URL.revokeObjectURL(reviewUrl) }, [reviewUrl])

  const ensureRecorder = () => {
    if (recRef.current || !streamRef.current) return
    const rec = new MediaRecorder(streamRef.current, { mimeType: pickRecorderMime() || undefined })
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunksRef.current.push(ev.data) }
    // A recorder that dies mid-session otherwise just stops emitting chunks with
    // zero signal — the creator would lose a good take silently. Capture it so
    // review/upload can refuse and prompt a re-record.
    rec.onerror = (ev) => {
      recErrRef.current =
        (ev as unknown as { error?: { message?: string } })?.error?.message ||
        'The recorder stopped unexpectedly.'
      liveRef.current = false
    }
    recRef.current = rec
  }

  // A 3-2-1 countdown before the scene actually records, so the creator can get set
  // (and it never clips the first word).
  const beginScene = () => { if (!camError && !recording) setCountdown(3) }
  useEffect(() => {
    if (countdown <= 0) return
    const h = window.setTimeout(() => {
      if (countdown === 1) { setCountdown(0); startScene() }
      else setCountdown((c) => c - 1)
    }, 800)
    return () => window.clearTimeout(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown])

  const startScene = () => {
    if (camError) return
    // Keep the screen awake for the whole take — a phone auto-locking mid-read
    // suspends the camera/recorder and silently kills the recording. Best-effort.
    if (!wakeLockRef.current) {
      try {
        void (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release?: () => Promise<void> }> } })
          .wakeLock?.request('screen').then((l) => { wakeLockRef.current = l }).catch(() => {})
      } catch { /* unsupported browser — fine */ }
    }
    ensureRecorder()
    const rec = recRef.current
    if (!rec) return
    if (rec.state === 'inactive') {
      // ⚠️ ONE SESSION, SO THIS FIRES ONCE. The recorder pauses between scenes
      // rather than restarting, and counting resumes as starts would report a
      // four-scene take as four attempts.
      logSessionEvent('recording_started')
      rec.start(250)       // first scene: begin the single session
    }
    else if (rec.state === 'paused') rec.resume()       // later scene: resume same session
    // This scene's kept window opens at the current cumulative active time. (After a
    // Retake, that's past the flubbed read — so the bad take is dropped.)
    sceneStartSecRef.current = Math.round((activeMsRef.current / 1000) * 1000) / 1000
    segStartRef.current = performance.now()
    liveRef.current = true
    setRecording(true)
  }

  // Pause recording at a scene boundary, record the cumulative time + the line.
  const closeScene = () => {
    const rec = recRef.current
    if (rec && rec.state === 'recording') {
      activeMsRef.current += performance.now() - segStartRef.current
      rec.pause()
    }
    const end = Math.round((activeMsRef.current / 1000) * 1000) / 1000
    const line = (scene?.dialogue || scene?.caption_text || '').trim()
    boundsRef.current.push(end)
    linesRef.current.push(line)
    segmentsRef.current.push({ start: sceneStartSecRef.current, end, line })
    setRecording(false)
  }

  // Close the current scene. On the last scene, stop everything and go to review —
  // we DON'T auto-upload/edit; the creator sees their raw take first and chooses.
  // The liveRef guard makes this safe against a manual-stop + auto-stop double fire.
  const finishScene = () => {
    if (!liveRef.current) return
    liveRef.current = false
    closeScene()
    if (!last) { setBetween(true); return }
    void finalizeRecording()
  }
  // keep the timer's auto-stop pointing at the latest closure
  useEffect(() => { finishRef.current = finishScene })

  // Stop the recorder + CAMERA and capture the raw take. The blob promise is
  // timeout-guarded and the tracks are stopped right after, so the camera light can
  // never stay on / "record for an hour" if a MediaRecorder onstop never fires.
  const finalizeRecording = async () => {
    void wakeLockRef.current?.release?.().catch(() => {})
    wakeLockRef.current = null
    const rec = recRef.current
    const blob: Blob = await new Promise((resolve) => {
      const make = () => new Blob(chunksRef.current, { type: chunksRef.current[0]?.type || 'video/webm' })
      if (!rec || rec.state === 'inactive') { resolve(make()); return }
      const to = window.setTimeout(() => resolve(make()), 4000)
      rec.onstop = () => { window.clearTimeout(to); resolve(make()) }
      try { rec.stop() } catch { window.clearTimeout(to); resolve(make()) }
    })
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    recRef.current = null
    reviewBlobRef.current = blob
    setRecording(false)
    setReviewUrl(URL.createObjectURL(blob))
    // Autosave server-side immediately (best-effort, non-blocking) through the
    // ONE shared upload (editor-v2 source-asset flow: intent → bytes → finalize →
    // worker validation). The database record — not localStorage — is what makes
    // the take recoverable after refresh and on other devices. A real recorder
    // error or an empty blob is not worth persisting.
    if (!recErrRef.current && blob.size >= MIN_TAKE_BYTES) {
      setSaveState('saving'); setSavePct(0); progressAtRef.current = performance.now()
      setSaveError(null)
      saveSourceOnce(blob)
        .then((r) => { savedTakePathRef.current = r.path; setSaveState('saved') })
        .catch(failSave) // the beforeunload guard still protects
    }
  }

  // The single upload operation for this take. Every caller (autosave, the
  // retry button) shares it — concurrent calls can never create a second
  // storage object. There is NO legacy-bucket fallback: the source-asset flow
  // is the only write path for new recordings, so on failure we keep the Blob
  // and retry the SAME attempt (same asset, same stable path) — never a second
  // persistence system the editor can't find.
  const saveSourceOnce = (blob: Blob) => uploadOnceRef.current.run(async () => {
    const contentType = blob.type || 'video/webm'
    attemptIdRef.current ??= newRecordingAttemptId()
    // Source Capture Intent (Constitution §5.1) — MANDATORY for a teleprompter
    // take. segmentsRef[i] is the accepted window for scenes[i] (filtered
    // teleprompter scenes, in order; retakes/go-backs already popped the rejected
    // reads). We build + validate it against the shared contract and NEVER upload
    // without it — a provenance failure surfaces as a retryable save error (the
    // raw blob stays in reviewBlobRef), so we neither lose the recording NOR
    // silently strip provenance and recreate the retake defect.
    const segs = segmentsRef.current
    if (!segs.length) throw new Error('No recorded scenes to save — record at least one scene.')
    // The recording-script SHA is the ONE canonical snapshot (scriptSnapshot.ts),
    // computed from the FULL, UNFILTERED script (every scene, incl. hidden b-roll) —
    // the SAME canonical the server recomputes from generations.scene_timeline and
    // Boot later pins. NOT the filtered teleprompter subset.
    const scriptSha = await captureScriptSha256({
      generation_id: genId,
      hook: timeline.hook,
      scenes: timeline.scenes.map((s) => ({
        scene_number: s.scene_number, scene_type: s.scene_type,
        dialogue: s.dialogue, show_in_teleprompter: s.show_in_teleprompter,
      })),
    })
    // Project the recorded windows onto the teleprompter scenes through the ONE
    // shared authority: it pairs window k ↔ scene k, verifies the windows are
    // ordered + non-overlapping (rejected bytes fall in the gaps) and the scene
    // numbers unique, and fails closed on any misalignment — so we never upload
    // provenance that doesn't match the take.
    const projected = projectAcceptedSegments(
      segs.map((s) => ({ startMs: Math.round(s.start * 1000), endMs: Math.round(s.end * 1000) })),
      scenes,
    )
    const accepted_segments = []
    for (let idx = 0; idx < projected.length; idx++) {
      const scene = scenes[idx]
      accepted_segments.push({
        scene_number: projected[idx].sceneNumber,
        start_ms: projected[idx].startMs,
        end_ms: projected[idx].endMs,
        intended_dialogue_sha256: await sha256Hex(normalizeDialogue(scene.dialogue ?? '')),
      })
    }
    // Validate the client INPUT against the shared contract before uploading; a
    // contract failure throws → the save fails retryably, never an upload
    // without provenance. The server-authority fields (sourceAssetId,
    // recordedAt) are assigned by the create RPC, so the browser never supplies
    // them (Constitution §10D).
    await buildTeleprompterIntent({
      generationId: genId,
      clientAttemptId: attemptIdRef.current,
      recordingScriptSha256: scriptSha,
      segments: accepted_segments.map((a) => ({ sceneNumber: a.scene_number, startMs: a.start_ms, endMs: a.end_ms, dialogue: '' })),
    })
    const capture: CaptureUploadPayload = { origin: 'teleprompter', recording_script_sha256: scriptSha, recorder_clock: 'mediarecorder-active-time-ms', accepted_segments }
    const intent = await uploadSourceRecording(
      genId,
      attemptIdRef.current,
      { blob, contentType, sizeBytes: blob.size },
      (p) => { progressAtRef.current = performance.now(); setSavePct(p) },
      capture,
    )
    saveTakePointer(genId, { takePath: intent.path, contentType, sourceAssetId: intent.assetId })
    return { path: intent.path }
  })

  // Manual retry after a failed save. Reuses the same attempt id, so the server
  // resumes the same asset/object instead of minting a duplicate.
  const retrySave = () => {
    const blob = reviewBlobRef.current
    if (!blob || saveState === 'saving') return
    setSaveState('saving'); setSavePct(0); progressAtRef.current = performance.now()
    setSaveError(null)
    saveSourceOnce(blob)
      .then((r) => { savedTakePathRef.current = r.path; setSaveState('saved') })
      .catch(failSave)
  }

  // A real few-second webm/mp4 take is tens of KB minimum; anything under this is
  // an empty/failed recording (no chunks, a recorder error, a 0-byte blob).
  const MIN_TAKE_BYTES = 2048

  // Review action: download the raw take as-is (no edit).
  const downloadRaw = () => {
    if (!reviewUrl) return
    const a = document.createElement('a')
    a.href = reviewUrl
    a.download = `twinai-take.${reviewBlobRef.current?.type.includes('mp4') ? 'mp4' : 'webm'}`
    document.body.appendChild(a); a.click(); a.remove()
  }

  // Review action: throw the take away and re-record from scene 1 (re-acquires camera).
  const reRecord = () => {
    if (reviewUrl) URL.revokeObjectURL(reviewUrl)
    // The previous take is being thrown away — drop its autosave pointer so Resume
    // never offers a discarded recording. (The orphaned bucket object is harmless.)
    clearTakePointer(genId)
    savedTakePathRef.current = null
    uploadOnceRef.current.reset() // a NEW take is a NEW asset/upload
    attemptIdRef.current = null   // …with a NEW recording-attempt identity
    reviewBlobRef.current = null
    recErrRef.current = null
    chunksRef.current = []
    boundsRef.current = []
    linesRef.current = []
    segmentsRef.current = []
    activeMsRef.current = 0
    sceneStartSecRef.current = 0
    setReviewUrl(null)
    setBetween(false)
    setRecording(false)
    setI(0)
    setCamError(null)
    setSaveState('idle')
    setCamNonce((n) => n + 1)
  }

  const continueNext = () => { setBetween(false); setI((v) => v + 1) }
  // Truncate the recorded-scene provenance to entries strictly before `target`
  // through the ONE shared authority (keepBeforeScene), applied identically to all
  // parallel accumulators so they stay 1:1 with the teleprompter scenes.
  const truncateRecordedTo = (target: number) => {
    segmentsRef.current = keepBeforeScene(segmentsRef.current, target)
    boundsRef.current = keepBeforeScene(boundsRef.current, target)
    linesRef.current = keepBeforeScene(linesRef.current, target)
  }
  // Step back to scene `i-1`. Re-recording the target re-appends it, and any scenes
  // recorded AFTER the target's now-discarded take are orphaned, so discard the
  // target scene's window AND every window after it — NOT just the last one (the old
  // pop-one left the target's stale window in place, duplicating a scene at save).
  // The recorder clock is never rewound: the flubbed bytes stay in the single blob.
  const goPrevScene = () => {
    if (i === 0 || recording) return
    const target = i - 1
    truncateRecordedTo(target)
    setBetween(false)
    setI(target)
  }
  // Retake the scene we just finished: same truncation with the target set to the
  // last recorded scene (drops its kept window; the flubbed read stays in the blob).
  // The next startScene reopens the window past the bad read.
  const retakeScene = () => {
    truncateRecordedTo(segmentsRef.current.length - 1)
    setBetween(false)
  }

  const pickSpeed = async (wpm: WpmPreset) => { setTimeline(await setWpm(timeline, wpm)) }

  // Review screen — the recorded take plays here (camera already off) while the
  // autosave runs in the background. AI editing is being rebuilt, so the actions
  // are: record again, download the raw take, or head back to the studio.
  if (reviewUrl) {
    return (
      <div className="min-h-[100dvh] w-full bg-ink text-cream overflow-x-hidden">
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-screen-sm flex-col lg:max-w-4xl lg:flex-row lg:items-start lg:gap-10 lg:px-8 lg:py-8">
          <div className="flex flex-1 flex-col">
            <div className="flex items-center justify-between px-4 pt-4 lg:px-0 lg:pt-0">
              <button onClick={onBack} className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm hover:bg-white/20">← <span className="hidden sm:inline">Back to studio</span></button>
              <div className="text-center">
                <div className="font-semibold text-cream">Review your recording</div>
                <div className="text-xs text-stone">How did it go?</div>
              </div>
              <span className="w-10" />
            </div>
            <div className="relative mx-auto my-3 w-full max-w-[460px] flex-1 max-h-[62vh] aspect-[9/16] rounded-2xl overflow-hidden bg-black lg:my-4 lg:flex-none lg:h-[74vh] lg:max-h-[74vh] lg:w-auto lg:max-w-none">
              <video src={reviewUrl} controls autoPlay loop playsInline className="absolute inset-0 h-full w-full object-contain bg-black" />
            </div>
          </div>

          <div className="px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-1 space-y-3 lg:w-[22rem] lg:shrink-0 lg:px-0 lg:pt-14">
            {recErrRef.current ? (
              <div className="rounded-2xl border border-coral/40 bg-coral/10 p-4">
                <p className="text-sm font-semibold text-coral">Something went wrong while recording</p>
                <p className="text-xs text-white/70 mt-1">{recErrRef.current} Please re-record this take.</p>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-coral/40 bg-coral/10"><Sparkles className="h-4 w-4 text-coral" /></span>
                <div>
                  <p className="text-sm font-semibold text-cream">Your recording looks good.</p>
                  <p className="text-xs text-stone">
                    {saveState === 'saved' && 'Saved to your library — safe even if you close this tab.'}
                    {/* ⚖️ THE PERCENTAGE RIDES THE 'uploading' LABEL AND STOPS
                        AT 'finishing'. A number is the only thing that tells a
                        slow upload from a dead one, which is why it stays —
                        but it may never be the thing that reads 100%, because
                        that is the one value the browser knows and the server
                        has not confirmed.

                        ⚠️ FLOOR, NOT ROUND — CAUGHT BY THIS CHANGE'S OWN TEST.
                        `Math.round(0.995 * 100)` is 100, so rounding reproduced
                        the very lie one decimal lower: a still-uploading take
                        claiming 100%. A creator is only owed the percentage
                        already past, never the one being rounded up to. */}
                    {saveStage === 'uploading'
                      && (savePct > 0
                        ? `${saveStageLabel('uploading')} ${Math.floor(savePct * 100)}%`
                        : saveStageLabel('uploading'))}
                    {saveStage === 'finishing' && saveStageLabel('finishing')}
                    {/* The CAUSE, not just the outcome. Some of these are
                        retryable (the upload dropped) and some are not (the
                        recorded windows do not match the script), and a
                        creator pressing Retry forever on the second kind is
                        the specific harm of collapsing them into one line. */}
                    {saveState === 'failed' && (saveError ?? 'The upload did not complete.')}
                    {saveState === 'idle' && 'Download it to keep it, or record another take.'}
                  </p>
                </div>
              </div>
            )}

            {saveState === 'failed' && (
              <>
                <button onClick={retrySave} className="w-full rounded-2xl bg-coral px-3 py-4 text-center text-sm font-semibold text-ink shadow-glow hover:opacity-90">
                  Retry upload
                </button>
                {/* Never let a failed save read as a missing feature. Twin CAN
                    edit this take; it has not received it yet. Saying so is
                    what stops a creator concluding the editor does not exist
                    and downloading the raw file instead. */}
                <p className="text-center text-[11px] leading-relaxed text-stone">
                  Your take is still here, and Download always works. Twin can edit
                  it as soon as this upload lands.
                </p>
              </>
            )}

            {/* THE HANDOFF THAT WAS MISSING.
                This screen's only exits were "record again", "download raw" and
                "leave" — under a line saying AI editing was being rebuilt. It
                is not: the pipeline runs end to end, and `Result` already owns
                the whole start-an-edit flow (the ready-source check, the stable
                refusal codes, progress, cancel).
                So this ROUTES there rather than calling `startEditorV2` itself.
                A second start seam would be a second place for the idempotency
                key, the ready-source rule and the 503 copy to drift — the exact
                duplication this codebase keeps deleting.
                Shown only once the source is SAVED, because an edit of a take
                that has not finished uploading has nothing to read. */}
            {/* ⚠️ ALWAYS ON SCREEN, NEVER CONDITIONAL ON SUCCESS. This used to
                render only when `saveState === 'saved'`, and MEASURED IN
                PRODUCTION 2026-09-01 that state has never once been reached: of
                the five source assets ever created, four sit in `uploading`
                with no storage object behind them and one was rejected. So the
                button had never been shown to anyone, and the screen's only
                exits were re-record, download raw, and leave.
                THE ABSENCE OF A BUTTON IS INDISTINGUISHABLE FROM THE ABSENCE OF
                A FEATURE, which is exactly the conclusion a creator reported:
                "TwinAI has no editor". It has one. It had not received the
                take.
                ⚖️ SO THE PATH IS ALWAYS VISIBLE AND THE STATE IS ATTACHED TO IT
                rather than deciding whether it exists. Enabled when the take is
                saved; disabled and SAYING WHY otherwise. */}
            <button
              onClick={() => nav(`/result/${genId}`)}
              disabled={saveState !== 'saved'}
              aria-disabled={saveState !== 'saved'}
              className={saveState === 'saved'
                ? 'btn-gradient w-full rounded-2xl px-3 py-4 text-center text-sm font-semibold'
                : 'w-full rounded-2xl border border-white/12 bg-white/[0.04] px-3 py-4 text-center text-sm font-semibold text-cream/60'}
            >
              Turn this into a video
              <div className="text-[11px] font-normal opacity-80">
                {saveState === 'saved' && 'Twin edits your take — captions, cuts, export'}
                {saveState === 'saving' && 'Twin will edit this as soon as the upload lands.'}
                {/* ⚖️ NAMES THE RETRY THAT IS ALREADY ON SCREEN rather than
                    repeating the button. The creator needs to know the edit is
                    waiting on the upload, not that Twin cannot edit. */}
                {saveState === 'failed' && 'Waiting on the upload — Retry above, and this opens.'}
                {saveState === 'idle' && 'Save this take first and Twin can edit it.'}
              </div>
            </button>
            <button onClick={reRecord} className="w-full rounded-2xl border border-white/12 bg-white/[0.04] px-3 py-4 text-center hover:bg-white/[0.08]">
              <RotateCcw className="mx-auto h-4 w-4 text-cream" />
              <div className="mt-1 text-sm font-semibold text-cream">Record again</div>
              <div className="text-[11px] text-stone">Try a new take</div>
            </button>
            <button onClick={downloadRaw} className="w-full rounded-2xl border border-white/15 py-3 text-sm font-medium text-cream hover:bg-white/10">Download raw video</button>
            <button onClick={onBack} className="w-full py-2 text-sm text-white/50 hover:text-white">
              {saveState === 'saved' ? 'Back to studio' : 'Exit without keeping this take'}
            </button>
            {(saveState === 'saving' || saveState === 'idle') && (
              // Only while the take is still in flight. The old line said AI
              // editing was being rebuilt and sat here unconditionally, which
              // told a creator with a perfectly editable take that the feature
              // did not exist.
              //
              // `failed` is excluded because "while it uploads" describes an
              // upload that is still happening. Saying it after one stopped is
              // the same class of untruth, just quieter — and it sits directly
              // under the sentence explaining that the upload did not finish.
              <p className="text-center text-[11px] text-stone">Your raw take is kept safe here while it uploads.</p>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ── THE RECORD BOARD (Record + MRecord) ─────────────────────────────────
  // Presentation only. Every control below calls the same handlers the old
  // floating-pill layout did; the board's states map onto state this screen
  // already had:
  //   perm    → camera not delivering yet, or `camError`
  //   setup   → scene 1, nothing recorded, before the first Record (PreflightPanel)
  //   ready   → idle on a scene
  //   count   → `countdown`
  //   rec     → `recording`
  //   between → `between`
  //   discard → `exitSheet`
  // Phone: the camera fills the screen and everything floats over it.
  // Desktop (lg): scenes on the left, a 9:16 frame in the middle, the scene's
  // direction on the right.
  const canFlipCamera = !recording && activeMsRef.current === 0
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`
  const remaining = Math.max(0, sceneLimit - sceneElapsed)
  const recorded = segmentsRef.current
  const locked = recording || countdown > 0
  const permState = !!camError || !camReady
  const setupState = !permState && i === 0 && recorded.length === 0 && !setupDone && !recording && countdown === 0 && !between
  const readyState = !permState && !setupState && !recording && countdown === 0 && !between
  const dimmed = between || countdown > 0 || setupState
  const sceneNo = `Scene ${i + 1} of ${scenes.length}`
  const sceneName = sceneTypeLabel(scene?.scene_type)
  const stopLabel = last ? 'Stop & finish' : 'Stop & next'
  const wpmSub = timeline.wpm === 'natural' ? 'natural' : timeline.wpm === 'slow' ? 'slower' : 'faster'
  const cycleWpm = () => {
    if (locked) return
    const keys = Object.keys(WPM_PRESETS) as WpmPreset[]
    void pickSpeed(keys[(keys.indexOf(timeline.wpm) + 1) % keys.length])
  }
  const cycleSize = () => { if (!locked) setFontIdx((v) => (v + 1) % FONT_PX.length) }
  const toggleMirror = () => { if (!locked) setMirror((m) => !m) }
  const flipCamera = () => { if (!recording) setFacing((f) => (f === 'user' ? 'environment' : 'user')) }
  const canFlipNow = canFlipCamera || between
  const allowCamera = () => { setCamError(null); setCamNonce((n) => n + 1) }
  const hands = scene?.movement && safeToShow({ spoken: !!scene.show_in_teleprompter, dialogue: scene.dialogue, movement: scene.movement }, 'movement') ? scene.movement : null
  const nextSay = next?.movement && safeToShow({ spoken: !!next.show_in_teleprompter, dialogue: next.dialogue, movement: next.movement }, 'movement') ? next.movement : null
  const lastSeg = recorded[recorded.length - 1]
  const nextLine = next ? `Next: ${next.dialogue || next.caption_text || ''}`.trim() : 'Last scene'

  const pips = (
    <span className="flex items-center gap-[5px]" aria-hidden>
      {scenes.map((_, j) => (
        <span key={j} className="h-[5px] rounded-full transition-all duration-300 lg:h-1.5"
          style={{ width: j === i ? 22 : 8, background: j < recorded.length ? '#65E5D8' : j === i ? '#FF5B7B' : 'rgba(255,255,255,0.18)' }} />
      ))}
    </span>
  )

  const setupCard = (
    <div className="rec-pop flex flex-col gap-2.5 rounded-[18px] border border-white/[0.08] bg-[rgba(14,14,18,0.94)] p-4 text-cream">
      <span className="text-[15px] font-bold">Quick check before scene 1</span>
      <span className="flex items-center gap-2.5 text-[13.5px]">
        <span className="text-teal">✓</span>
        <span className="flex-1">{facing === 'user' ? 'Front camera' : 'Back camera'}</span>
        <button type="button" onClick={flipCamera} className="rec-btn -my-3 min-h-[44px] px-2 text-[13px] text-sand-muted underline">Flip</button>
      </span>
      <PreflightPanel streamRef={streamRef} videoRef={videoRef} />
      <button type="button" onClick={() => setSetupDone(true)} className="rec-btn rec-btnL">Looks good, start scene 1</button>
    </div>
  )

  const nextCard = (
    <div className="rec-pop flex max-h-[60vh] flex-col gap-3 overflow-y-auto rounded-[18px] border border-white/[0.08] bg-[rgba(14,14,18,0.95)] p-[18px] text-cream">
      <span className="flex items-center gap-2 text-[13px] font-semibold text-teal-soft">
        <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-teal text-[12px] font-black text-ink">✓</span>
        Scene {i + 1} recorded{lastSeg ? ` · ${clock(lastSeg.end - lastSeg.start)}` : ''}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[12px] text-label">Next up · Scene {i + 2}</span>
        <span className="text-[19px] font-bold">{sceneTypeLabel(next?.scene_type)}</span>
      </span>
      <span className="flex flex-col gap-2 text-[13px] leading-[1.45]">
        {/* The pre-roll reminder comes first: the last thing read before the countdown. */}
        {preRollChecklist(next?.movement ?? null) && (
          <span><b className="font-semibold text-amber-soft">Set up first · </b><span className="text-sand-soft">{preRollChecklist(next?.movement ?? null)}</span></span>
        )}
        {!preRollChecklist(next?.movement ?? null) && next?.background && <span><b className="font-semibold text-amber-soft">Set up first · </b><span className="text-sand-soft">{next.background}</span></span>}
        {nextSay && <span><b className="font-semibold text-coral-soft">While you talk · </b><span className="text-sand-soft">{nextSay}</span></span>}
        {next?.purpose && <span><b className="font-semibold text-teal-soft">Why it matters · </b><span className="text-sand-soft">{next.purpose}</span></span>}
      </span>
      <span className="mt-0.5 flex gap-2">
        <button type="button" onClick={retakeScene} className="rec-btn rec-btnG flex-1">Retake scene</button>
        <button type="button" onClick={continueNext} className="rec-btn rec-btnL flex-[1.4]">Next scene →</button>
      </span>
    </div>
  )

  return (
    <>
      <div className="rec fixed inset-0 flex h-[100dvh] flex-col overflow-hidden bg-[#060608] font-sans text-cream select-none">
        {/* DESKTOP HEADER */}
        <header className="hidden h-[68px] shrink-0 items-center justify-between border-b border-white/[0.06] px-10 lg:flex">
          <span className="flex w-[360px] items-center gap-3">
            <button type="button" onClick={() => setExitSheet(true)} aria-label="Close recorder" className="rec-btn grid h-11 w-11 place-items-center rounded-xl border border-white/10">
              <X className="h-4 w-4" />
            </button>
            <span className="text-[12px] text-label">Recording</span>
          </span>
          {pips}
          <span className="flex w-[360px] justify-end text-[12.5px] text-label">9:16 portrait · screen stays awake</span>
        </header>

        <div className="relative flex min-h-0 flex-1 lg:gap-10 lg:px-10 lg:pb-[22px] lg:pt-6">
          {/* DESKTOP · SCENES */}
          <aside aria-label="Scenes" className="hidden w-[300px] shrink-0 flex-col gap-1 overflow-y-auto lg:flex">
            <span className="flex justify-between px-2.5 pb-2 text-[12px] font-bold tracking-[0.1em] text-label">
              <span>SCENES</span><span className="font-semibold tracking-normal">{recorded.length} of {scenes.length} recorded</span>
            </span>
            {scenes.map((c, j) => {
              const seg = recorded[j]
              const cur = j === i
              return (
                <div key={j} aria-current={cur ? 'step' : undefined}
                  className={cn('flex items-center gap-3 rounded-xl border p-2.5', cur ? 'border-white/[0.18] bg-white/[0.05]' : 'border-transparent')}>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-extrabold"
                    style={{ background: seg ? '#65E5D8' : cur ? (recording ? '#FF3B5C' : '#F6F1E9') : 'rgba(255,255,255,0.08)', color: seg || cur ? '#07070A' : '#8D8475' }}>
                    {seg ? '✓' : j + 1}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[13.5px] font-semibold">{sceneTypeLabel(c.scene_type)}</span>
                    <span className="truncate text-[12px] text-stone-dim">{c.dialogue || c.caption_text}</span>
                  </span>
                  {seg && <span className="text-[12px] text-teal-soft">{clock(seg.end - seg.start)}</span>}
                </div>
              )
            })}
          </aside>

          {/* CENTRE */}
          <section className="flex min-w-0 flex-1 flex-col items-center lg:gap-3.5">
            {/* the camera: full screen on phone, a 9:16 frame on desktop */}
            <div className={cn('absolute inset-0 overflow-hidden bg-[#0C0C10] lg:relative lg:inset-auto lg:aspect-[9/16] lg:min-h-0 lg:flex-1 lg:rounded-[28px] lg:border-2 lg:transition-[border-color,box-shadow] lg:duration-300',
              recording ? 'lg:border-[rgba(255,59,92,0.85)] lg:shadow-[0_0_0_6px_rgba(255,59,92,0.15),0_30px_80px_-30px_rgba(255,59,92,0.6)]' : 'lg:border-white/[0.08] lg:shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)]')}>
              {/* Mirror flips the PREVIEW (natural selfie), not the text. */}
              <video ref={videoRef} playsInline muted
                className={cn('absolute inset-0 h-full w-full object-cover [object-position:center_30%]', permState && 'opacity-0')}
                style={{ transform: mirror ? 'scaleX(-1)' : undefined }} />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/[0.08] to-black/40" />
              {dimmed && <div aria-hidden className="absolute inset-0 bg-[rgba(6,6,8,0.6)] backdrop-blur-[3px]" />}

              {/* recording: time bar + elapsed / left (desktop, in the frame) */}
              {recording && (
                <>
                  <div className="absolute inset-x-0 top-0 z-20 h-1 bg-white/10">
                    <div className="h-full bg-[#FF3B5C] transition-[width] duration-100 ease-linear" style={{ width: `${Math.round((remaining / sceneLimit) * 100)}%` }} />
                  </div>
                  <span className="absolute left-3.5 top-4 z-20 hidden items-center gap-[7px] rounded-full bg-black/55 px-2.5 py-[5px] text-[12px] font-bold tabular-nums lg:flex">
                    <span className="rec-dot h-2 w-2 rounded-full bg-[#FF3B5C]" />{clock(sceneElapsed)}
                  </span>
                  <span className="absolute right-3.5 top-4 z-20 hidden rounded-full bg-black/55 px-2.5 py-[5px] text-[12px] font-semibold text-coral-soft lg:block">{Math.ceil(remaining)}s left</span>
                </>
              )}

              {/* CENTRE OF THE FRAME — permission / the prompter */}
              {permState ? (
                <div className="rec-pop absolute inset-0 z-10 flex flex-col items-center justify-center gap-3.5 p-8 text-center">
                  <span className="grid h-16 w-16 place-items-center rounded-[22px] bg-white/[0.07]"><Camera className="h-7 w-7" /></span>
                  <h2 className="m-0 text-[22px] font-bold lg:text-[21px]">Camera needed to record</h2>
                  <p className="m-0 max-w-sm text-[14.5px] leading-normal text-sand-muted lg:text-sm">
                    <span className="lg:hidden">Allow your camera and microphone. Nothing leaves your phone until you stop a scene.</span>
                    <span className="hidden lg:inline">Allow your camera and microphone. Nothing leaves this computer until you stop a scene.</span>
                  </p>
                  {camError && <p className="m-0 max-w-sm text-[13px] text-coral-soft">{camError}</p>}
                  <button type="button" onClick={allowCamera} className="rec-btn rec-btnL mt-1 w-full max-w-sm lg:w-auto">Allow camera &amp; mic</button>
                  <span className="text-[12px] text-stone-dim">
                    <span className="lg:hidden">Hold your phone upright · screen stays awake</span>
                    <span className="hidden lg:inline">Portrait 9:16 · your screen stays awake while you record</span>
                  </span>
                </div>
              ) : !between && !setupState ? (
          <div className="absolute inset-x-0 top-[100px] z-10 flex h-[46%] flex-col justify-center px-6 lg:top-11 lg:px-[22px]" style={{ ['--rec-fs' as string]: `${FONT_PX[fontIdx][0]}px`, ['--rec-fsm' as string]: `${FONT_PX[fontIdx][1]}px` }}>
            <span className="mb-2.5 text-[12px] font-bold tracking-[0.1em] text-cream/60">{sceneNo} · {sceneName}</span>
            {/* ── THE PROMPTER CONTAINS ONLY WORDS TO SAY ──────────────────
                A beat with no words at all stays OFF the prompter entirely
                (`show_in_teleprompter: false`, pinned in
                theQuestionReachesTheTeleprompter.test.ts) and asks its question
                in the editor. A SCAFFOLD has real words AND a blank: its
                question is a LABEL above the scroll, never a line in it. */}
            {scene?.ask ? (
              <div className="mb-2.5 rounded-[11px] border border-amber/25 bg-amber/[0.08] px-3 py-2 text-[12.5px] leading-[1.45] text-amber-soft">
                <b>Only you know this part.</b>{' '}
                <span>{scene.ask}</span>
              </div>
            ) : null}
            {/* the script glides UP past a fixed read-line, soft-faded top + bottom */}
            <div ref={promptScrollRef} className="relative min-h-0 w-full flex-1 overflow-hidden [mask-image:linear-gradient(180deg,transparent,#000_22%,#000_78%,transparent)]">
              <p ref={textRef} className="absolute inset-x-0 top-0 m-0 text-[length:var(--rec-fsm)] font-semibold leading-[1.36] [text-shadow:0_2px_14px_rgba(0,0,0,0.7)] will-change-transform lg:text-[length:var(--rec-fs)]">
                {words.map((w, idx) => (
                  <span key={idx} className={recording && idx < readCount ? 'opacity-[0.22]' : recording && idx === readCount ? 'text-amber-soft' : 'text-cream'}>{w}{' '}</span>
                ))}
              </p>
            </div>
            <span className="mt-3.5 hidden text-[13px] leading-[1.4] text-cream/35 lg:block">{nextLine}</span>
          </div>
              ) : null}

              {/* COUNTDOWN */}
              {countdown > 0 && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2.5">
                  <span key={countdown} className="rec-cdz text-[130px] font-extrabold leading-none tabular-nums lg:text-[120px]">{countdown}</span>
                  <span className="hidden text-sm text-sand-muted lg:block">{sceneNo} · {sceneName}</span>
                </div>
              )}

              {/* desktop: setup + between cards sit at the bottom of the frame */}
              {setupState && <div className="absolute inset-x-3.5 bottom-3.5 z-20 hidden lg:block">{setupCard}</div>}
              {between && <div className="absolute inset-x-3.5 bottom-3.5 z-20 hidden lg:block">{nextCard}</div>}
            </div>

            {/* PHONE TOP BAR — close · scene pips · time left · flip */}
            <div className="absolute inset-x-4 top-[max(12px,env(safe-area-inset-top))] z-30 flex items-center gap-2.5 lg:hidden">
              <button type="button" onClick={() => setExitSheet(true)} aria-label="Close recorder" className="rec-btn grid h-11 w-11 place-items-center rounded-full bg-black/45">
                <X className="h-4 w-4" />
              </button>
              <span className="flex flex-1 justify-center">{pips}</span>
              {recording && (
                <span className="flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1.5 text-[12px] font-bold tabular-nums">
                  <span className="rec-dot h-[7px] w-[7px] rounded-full bg-[#FF3B5C]" />{Math.ceil(remaining)}s left
                </span>
              )}
              <button type="button" onClick={flipCamera} disabled={!canFlipNow} aria-label="Flip camera" className="rec-btn grid h-11 w-11 place-items-center rounded-full bg-black/45 disabled:opacity-[0.32]">
                <SwitchCamera className="h-4 w-4" />
              </button>
            </div>

            {/* CONTROLS — floating at the bottom on phone, a bar under the frame on desktop */}
            <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-3 bg-gradient-to-t from-black/85 to-transparent px-4 pb-[max(30px,env(safe-area-inset-bottom))] pt-16 lg:static lg:items-center lg:bg-none lg:p-0">
              {setupState && <div className="lg:hidden">{setupCard}</div>}
              {between && <div className="lg:hidden">{nextCard}</div>}
              {readyState && scene?.camera_framing && (
                <span className="text-center text-[12.5px] text-cream/70 lg:hidden"><b className="font-semibold text-cream">{scene.camera_framing}</b> · about {estSec}s</span>
              )}
              <div className="flex items-center justify-between lg:gap-[26px] lg:rounded-[22px] lg:border lg:border-white/[0.07] lg:bg-[#111115] lg:px-5 lg:py-2.5">
                <button type="button" onClick={goPrevScene} disabled={i === 0 || recording} className="rec-btn rec-ctl">
                  <span className="rec-ic"><ChevronLeft className="h-5 w-5" /></span>
                  <span className="lg:hidden">Back</span><span className="hidden lg:inline">Previous</span>
                </button>
                <button type="button" onClick={cycleSize} disabled={locked} aria-label={`Text size ${fontIdx + 1} of ${FONT_PX.length}`} className="rec-btn rec-ctl">
                  <span className="rec-ic !w-14 gap-1 lg:!w-[70px] lg:gap-[5px]">
                    {FONT_PX.map((_, j) => (
                      <span key={j} className="rounded-full" style={{ width: 5 + j * 2, height: 5 + j * 2, background: j === fontIdx ? '#F6F1E9' : 'rgba(255,255,255,0.3)' }} />
                    ))}
                  </span>
                  <span className="lg:hidden">Size</span><span className="hidden lg:inline">Text size</span>
                </button>

                {recording ? (
                  <button type="button" onClick={finishScene} aria-label={stopLabel}
                    className="rec-btn grid h-[76px] w-[76px] place-items-center rounded-full border-4 border-cream lg:flex lg:h-16 lg:w-auto lg:items-center lg:gap-2.5 lg:border-0 lg:bg-[#FF3B5C] lg:py-0 lg:pl-1.5 lg:pr-5 lg:text-sm lg:font-extrabold lg:text-ink">
                    <span className="hidden h-[52px] w-[52px] place-items-center rounded-full bg-black/[0.18] lg:grid"><span className="h-[18px] w-[18px] rounded-[5px] bg-ink" /></span>
                    <span className="h-7 w-7 rounded-[7px] bg-[#FF3B5C] lg:hidden" />
                    <span className="hidden lg:inline">{stopLabel}</span>
                  </button>
                ) : readyState ? (
                  <button type="button" onClick={beginScene} aria-label="Record this scene"
                    className="rec-btn h-[76px] w-[76px] rounded-full border-4 border-cream p-[5px] lg:h-[68px] lg:w-[68px] lg:border-white/85 lg:p-1">
                    <span className="rec-dot block h-full w-full rounded-full bg-[#FF3B5C]" />
                  </button>
                ) : (
                  <span aria-hidden className="h-[76px] w-[76px] rounded-full border-4 border-white/25 p-[5px] lg:h-[68px] lg:w-[68px] lg:p-1">
                    <span className="block h-full w-full rounded-full bg-[rgba(255,59,92,0.3)]" />
                  </span>
                )}

                <button type="button" onClick={cycleWpm} disabled={locked} aria-label={`Speed ${wpmVal} words per minute`} className="rec-btn rec-ctl">
                  <span className="rec-ic !w-14 flex-col lg:!w-[70px]">
                    <b className="text-[12px] lg:text-[13px]">{wpmVal} wpm</b>
                    <span className="hidden text-[12px] leading-none text-teal-soft lg:block">{wpmSub}</span>
                  </span>
                  <span className="lg:hidden">{wpmSub}</span><span className="hidden lg:inline">Speed</span>
                </button>
                <button type="button" onClick={toggleMirror} disabled={locked} aria-pressed={mirror} className="rec-btn rec-ctl">
                  <span className="rec-ic"><FlipHorizontal className="h-5 w-5" /></span>
                  <span className="lg:hidden">Mirror</span><span className="hidden lg:inline">Mirror {mirror ? 'On' : 'Off'}</span>
                </button>
              </div>
              {recording && <span className="text-center text-[12.5px] font-semibold text-coral-soft lg:hidden">Tap ■ to {stopLabel}</span>}
              {scene?.camera_framing && (
                <span className="hidden text-[12.5px] text-label lg:block">
                  <b className="font-semibold text-sand-soft">{scene.camera_framing}</b> · about {estSec}s, stops at {clock(sceneLimit)}{locked && ' · settings lock while recording'}
                </span>
              )}
            </div>
          </section>

          {/* DESKTOP · THIS SCENE */}
          <aside className="hidden w-[300px] shrink-0 flex-col gap-3.5 overflow-y-auto lg:flex">
            <span className="text-[12px] font-bold tracking-[0.1em] text-label">THIS SCENE</span>
            <span className="flex flex-col gap-[3px]">
              <span className="text-[12.5px] text-label">{sceneNo}</span>
              <span className="text-2xl font-bold tracking-[-0.02em]">{sceneName}</span>
            </span>
            {(scene?.camera_framing || hands) && (
              <div className="flex flex-col rounded-[18px] border border-white/[0.07] bg-[#111115] px-4 py-1">
                {scene?.camera_framing && (
                  <span className={cn('flex flex-col gap-[3px] py-3', hands && 'border-b border-white/[0.05]')}>
                    <span className="text-[12px] text-stone-dim">Framing</span>
                    <span className="text-sm leading-[1.4]">{scene.camera_framing}</span>
                  </span>
                )}
                {hands && (
                  <span className="flex flex-col gap-[3px] py-3">
                    <span className="text-[12px] text-stone-dim">Hands</span>
                    <span className="text-sm leading-[1.4]">{hands}</span>
                  </span>
                )}
              </div>
            )}
            <span className="text-[12.5px] leading-normal text-stone-dim">Fluffed a line? Keep going. Twin cuts the stumbles in the edit, or tap Retake after you stop.</span>
          </aside>
        </div>

        {/* DISCARD — a sheet on phone, a centred dialog on desktop */}
        {exitSheet && (
          <div className="absolute inset-0 z-50 flex items-end bg-black/60 lg:items-center lg:justify-center lg:backdrop-blur-md" onClick={() => setExitSheet(false)}>
            <div role="dialog" aria-modal="true" aria-label="Discard this take?" onClick={(e) => e.stopPropagation()}
              className="rec-pop flex w-full flex-col gap-2.5 rounded-t-[26px] bg-[#131318] px-5 pb-[max(34px,env(safe-area-inset-bottom))] pt-6 lg:w-[400px] lg:rounded-[22px] lg:border lg:border-white/10 lg:p-6">
              <h2 className="m-0 text-[21px] font-bold">Discard this take?</h2>
              <p className="m-0 text-[14.5px] leading-normal text-sand-muted lg:text-sm">
                <span className="lg:hidden">The scenes you recorded will be deleted from your phone. Your script stays.</span>
                <span className="hidden lg:inline">The scenes you recorded in this take will be deleted from this computer. Your script stays as it is.</span>
              </p>
              <span className="mt-2 flex flex-col gap-2.5 lg:flex-row lg:gap-2">
                <button type="button" autoFocus onClick={() => setExitSheet(false)} className="rec-btn rec-btnL lg:flex-1">Keep recording</button>
                <button type="button" onClick={onBack} className="rec-btn rec-btnG lg:flex-1" style={{ color: '#FF8FA4', borderColor: 'rgba(255,91,123,0.35)' }}>Discard</button>
              </span>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

function fmtBytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`
  return `${Math.round(n / 1e3)} KB`
}

function UploadMode({ genId, onBack }: { genId: string; onBack: () => void }) {
  const [busy, setBusy] = useState(false)
  const [pct, setPct] = useState(-1)        // 0..1 upload progress, -1 = not started/indeterminate
  const [file, setFile] = useState<File | null>(null)
  const [drag, setDrag] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const cancelRef = useRef(false)
  // One recording attempt per PICKED FILE: retrying the same file reuses the
  // same attempt id, so the server resumes the same asset/object instead of
  // minting a duplicate. Picking a different file is a new attempt.
  const attemptRef = useRef<{ key: string; id: string } | null>(null)

  const onFile = async (f: File | undefined) => {
    if (!f || busy) return
    if (!f.type.startsWith('video/')) { setErr('That’s not a video file — pick an MP4 or MOV.'); return }
    setFile(f); setBusy(true); setErr(null); setPct(0); cancelRef.current = false
    try {
      // One durable upload through the editor-v2 source-asset flow (intent →
      // signed PUT → finalize → worker validation). The progress callback
      // drives the real % bar so a big upload never looks frozen. No legacy
      // fallback: on failure the user retries the SAME attempt — the file is
      // still in their hands, and a second persistence system would leave
      // recordings the editor can't find.
      const contentType = f.type || 'video/mp4'
      const key = `${f.name}:${f.size}:${f.lastModified}`
      if (attemptRef.current?.key !== key) attemptRef.current = { key, id: newRecordingAttemptId() }
      // Uploaded sources carry an EXPLICIT upload-origin capture intent (no
      // accepted windows) — the editor uses evidence-based inference, never
      // mistaking a real upload for lost teleprompter provenance.
      const capture: CaptureUploadPayload = { origin: 'upload', recording_script_sha256: null, recorder_clock: 'none', accepted_segments: [] }
      const intent = await uploadSourceRecording(genId, attemptRef.current.id, { blob: f, contentType, sizeBytes: f.size }, (p) => setPct(p), capture)
      if (cancelRef.current) return
      saveTakePointer(genId, { takePath: intent.path, contentType, sourceAssetId: intent.assetId })
      onBack()
    } catch (e) {
      if (!cancelRef.current) { setErr(e instanceof Error ? e.message : 'Source not saved — retry the upload.'); setBusy(false) }
    }
  }

  const uploading = busy
  const showPct = pct >= 0 && pct < 1
  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden bg-ink text-cream flex flex-col">
      {/* Ambient depth so the screen isn't a dead black void — matches the Create /
          Building screens' signature glow. */}
      <Aurora className="opacity-70" />
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/3 h-[26rem] w-[26rem] -translate-x-1/2 rounded-full bg-coral/10 blur-[150px]" />
        <div className="absolute right-1/4 bottom-1/4 h-[18rem] w-[18rem] rounded-full bg-teal/10 blur-[130px]" />
      </div>

      <div className="relative mx-auto flex w-full max-w-xl items-center justify-between px-4 pt-4 text-sm text-white/60 lg:pt-6">
        <button onClick={onBack} aria-label="Back" className="h-11 w-11 grid place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20">←</button>
        <span className="font-medium text-cream">Upload your clip</span>
        <span className="w-11" />
      </div>

      {/* One centered card with real presence — not a small box stranded in black. */}
      <div className="relative flex-1 grid place-items-center px-5 pb-16">
        <div className="w-full max-w-xl">
          <input ref={inputRef} type="file" accept="video/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />

          {!uploading ? (
            <button
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]) }}
              className={cn(
                'group flex w-full flex-col items-center justify-center rounded-3xl border px-8 py-16 text-center backdrop-blur-sm transition-all',
                drag ? 'border-coral/60 bg-coral/[0.08]' : 'border-white/12 bg-white/[0.04] hover:border-coral/40 hover:bg-white/[0.06]',
              )}
            >
              <span className={cn('grid h-20 w-20 place-items-center rounded-3xl shadow-glow transition-transform group-hover:scale-105',
                drag ? 'bg-coral/25' : 'bg-signature')}>
                <UploadCloud className={cn('h-9 w-9', drag ? 'text-coral' : 'text-ink')} />
              </span>
              <p className="mt-6 font-display text-2xl">Drop a clip, or tap to browse</p>
              <p className="mt-2 max-w-sm text-sm text-stone">MP4 or MOV · saved privately with this video's plan.</p>
            </button>
          ) : (
            <div className="w-full rounded-3xl border border-white/10 bg-white/[0.03] p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-signature-soft"><Film className="h-5 w-5 text-cream" /></span>
                <div className="min-w-0 flex-1 text-left">
                  <p className="truncate text-sm font-semibold text-cream">{file?.name ?? 'Your clip'}</p>
                  <p className="text-xs text-stone">{file ? fmtBytes(file.size) : ''}{showPct ? ` · ${Math.round(pct * 100)}%` : ' · finishing up…'}</p>
                </div>
                <button onClick={() => { cancelRef.current = true; setBusy(false); setPct(-1); setFile(null) }} aria-label="Cancel upload" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20"><X className="h-4 w-4" /></button>
              </div>
              <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div className={cn('h-full rounded-full bg-gradient-to-r from-amber via-coral to-teal transition-[width] duration-200 ease-out', !showPct && 'animate-pulse')}
                  style={{ width: showPct ? `${Math.max(4, Math.round(pct * 100))}%` : '100%' }} />
              </div>
              <p className="mt-3 text-center text-xs text-stone">{showPct ? 'Uploading your clip…' : 'Upload complete — saving…'}</p>
            </div>
          )}

          {err && <p className="mt-4 text-center text-sm text-coral">{err}</p>}
        </div>
      </div>
    </div>
  )
}

function sceneTypeLabel(t?: RecordingScene['scene_type']) {
  switch (t) {
    case 'talking_head': return 'Talking'
    case 'cta': return 'Final action'
    case 'product_demo': return 'Show the product'
    case 'screen_recording': return 'Screen recording'
    default: return 'Scene'
  }
}
