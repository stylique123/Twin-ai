// REVIEW — "How did it go?" (Review / MReview boards).
//
// Pure view over the state V2Capture already owns: the raw take, the ONE shared
// upload's progress, and its saved / failed / stalled outcome. Every action is a
// handler passed in from V2Capture (retry reuses the same attempt id, download
// reads the in-memory Blob, re-record resets the take) — nothing here uploads,
// navigates or persists on its own.
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, Play } from 'lucide-react'
import { saveStageLabel, type SaveStage } from '@twinai/shared'
import { DidYouFilmIt } from '../../components/DidYouFilmIt'
import IPostedIt from '../../components/IPostedIt'
import './reviewTake.css'

export type ReviewSaveState = 'idle' | 'saving' | 'saved' | 'failed'

export interface ReviewTakeProps {
  reviewUrl: string
  /** The recording's script hook, used as the take's title. */
  title?: string | null
  /** Set when the MediaRecorder itself errored mid-take. */
  recError: string | null
  saveState: ReviewSaveState
  saveStage: Extract<SaveStage, 'uploading' | 'finishing'> | null
  /** 0..1 from the upload's onProgress. */
  savePct: number
  saveError: string | null
  /** Size of the recorded Blob in bytes. */
  sizeBytes: number
  /** Active recording time of the take, in seconds. */
  durationSec: number
  /** The accepted scene windows (seconds on the take's own timeline). */
  segments: { start: number; end: number; line: string }[]
  /** The script this take was recorded for. When set, Review asks "did you
   *  film it" (the same DidYouFilmIt panel and setGenerationFilmed RPC the old
   *  Result page used), so generation_outcomes.was_filmed gets real answers. */
  generationId?: string | null
  onBack: () => void
  onRetry: () => void
  onTurnIntoVideo: () => void
  onReRecord: () => void
  onDownload: () => void
}

/** V2Capture's stall watchdog fails the save with this sentence. */
export const STALL_PREFIX = 'The upload stopped partway'
export const isStalled = (saveState: ReviewSaveState, saveError: string | null) =>
  saveState === 'failed' && !!saveError && saveError.startsWith(STALL_PREFIX)

const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const mb = (bytes: number) => Math.round(bytes / (1024 * 1024))

export function ReviewTake(p: ReviewTakeProps) {
  const { saveState, saveStage, savePct, saveError } = p
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [played, setPlayed] = useState(0)
  const [posted, setPosted] = useState(false)

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const onTime = () => setPlayed(v.duration && Number.isFinite(v.duration) ? v.currentTime / v.duration : 0)
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    v.addEventListener('timeupdate', onTime)
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    return () => { v.removeEventListener('timeupdate', onTime); v.removeEventListener('play', onPlay); v.removeEventListener('pause', onPause) }
  }, [p.reviewUrl])

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) void v.play().catch(() => {})
    else v.pause()
  }

  const stalled = isStalled(saveState, saveError)
  const stallPct = Math.floor(Math.min(savePct, 0.99) * 100)
  const sceneCount = p.segments.length
  const dur = clock(p.durationSec)
  const totalMb = mb(p.sizeBytes)
  const sentMb = Math.floor(Math.min(savePct, 1) * totalMb)
  const segTotal = p.segments.reduce((a, s) => a + Math.max(0, s.end - s.start), 0)

  const backHeader = (
    <button type="button" onClick={p.onBack} className="rev-back" aria-label="Back to studio">
      <ChevronLeft className="h-[18px] w-[18px]" aria-hidden="true" />
      <span className="rev-back-txt rev-d">
        <span className="rev-back-k">Back to studio</span>
        {p.title && <span className="rev-back-t">{p.title}</span>}
      </span>
    </button>
  )

  return (
    <div className="rev-root bg-ink">
      <header className="rev-head">
        {backHeader}
        <span className="rev-m rev-head-title">How did it go?</span>
        <nav className="rev-d rev-steps" aria-label="Steps">
          <span className="rev-step rev-step-on" aria-current="step">Record</span><span className="rev-step-line" />
          <span className="rev-step">Check &amp; edit</span><span className="rev-step-line" />
          <span className="rev-step">Post</span><span className="rev-step-line" />
          <span className="rev-step">Results</span>
        </nav>
        <span className="rev-d rev-head-end" />
      </header>

      <main className="rev-body">
        <section className="rev-take">
          <div className="rev-player">
            <video
              ref={videoRef}
              src={p.reviewUrl}
              playsInline
              loop
              preload="metadata"
              className="rev-video"
              data-testid="review-video"
            />
            {p.durationSec > 0 && <span className="rev-d rev-chip">Raw take · {dur}</span>}
            {!playing ? (
              <button type="button" onClick={togglePlay} aria-label="Play your take" className="rev-play text-ink">
                <Play className="rev-play-ic" fill="currentColor" aria-hidden="true" />
              </button>
            ) : (
              <>
                <button type="button" onClick={togglePlay} aria-label="Pause" className="rev-pause" />
                <div className="rev-prog"><div style={{ width: `${played * 100}%` }} /></div>
              </>
            )}
          </div>
          {sceneCount > 0 && segTotal > 0 && (
            <div className="rev-d rev-segs" aria-label="Scenes in this take">
              {p.segments.map((s, k) => (
                <span key={k} title={s.line} style={{ flex: Math.max(0.01, s.end - s.start) }} />
              ))}
            </div>
          )}
          {/* Phone: the take's facts sit beside the thumbnail. */}
          <div className="rev-m rev-facts">
            <span className="rev-lbl">RAW TAKE</span>
            <span className="rev-facts-big">{sceneCount > 0 ? `${sceneCount} scene${sceneCount === 1 ? '' : 's'} · ${dur}` : dur}</span>
            <span className="rev-facts-sub">Watch it back if you like. Twin can make the video once it’s saved.</span>
          </div>
        </section>

        <section className="rev-side">
          <div className="rev-d rev-intro">
            <span className="rev-lbl">{sceneCount > 0 ? `${sceneCount} SCENE${sceneCount === 1 ? '' : 'S'} · ${dur}` : dur}</span>
            <h1 className="rev-h1">How did it go?</h1>
            <p className="rev-p">Watch it back if you like. When it’s safe in your library, Twin can turn it into a finished video.</p>
          </div>

          <div className="rev-card" role="status" aria-live="polite" data-testid="review-status">
            {p.recError ? (
              <div className="rev-stack">
                <b className="rev-err-t">Something went wrong while recording</b>
                <span className="rev-sub">{p.recError} Please re-record this take.</span>
              </div>
            ) : saveState === 'saving' ? (
              <div className="rev-stack">
                <span className="rev-row">
                  <span className="rev-up-t">
                    {saveStage === 'uploading'
                      && (savePct > 0
                        ? `${saveStageLabel('uploading')} ${Math.floor(savePct * 100)}%`
                        : saveStageLabel('uploading'))}
                    {saveStage === 'finishing' && saveStageLabel('finishing')}
                  </span>
                  {totalMb > 0 && <span className="rev-mb">{sentMb} of {totalMb} MB</span>}
                </span>
                <div className="rev-bar"><div className="rev-bar-fill rev-bar-moving" style={{ width: `${Math.max(2, Math.min(savePct, 1) * 100)}%` }} /></div>
                <span className="rev-note">
                  <span className="rev-d">Keep this tab open until it’s saved.</span>
                  <span className="rev-m">Keep the app open until it’s saved.</span>
                </span>
              </div>
            ) : saveState === 'saved' ? (
              <span className="rev-saved">
                <span className="rev-tick text-ink" aria-hidden="true">✓</span>
                <span className="rev-stack-tight">
                  <b className="rev-ok-t">Saved to your library</b>
                  <span className="rev-sub rev-d">Safe even if you close this tab.</span>
                  <span className="rev-sub rev-m">Safe even if you close the app.</span>
                </span>
              </span>
            ) : stalled ? (
              <div className="rev-stack" data-testid="review-stalled">
                <div className="rev-bar"><div className="rev-bar-fill rev-bar-stall" style={{ width: `${Math.max(2, stallPct)}%` }} /></div>
                <span className="rev-stack-tight">
                  <b className="rev-stall-t">{stallPct > 0 ? `The upload stopped partway, at ${stallPct}%` : 'The upload stopped partway'}</b>
                  <span className="rev-sub">Probably the connection. Your take is still on this device, and Download always works.</span>
                </span>
                <button type="button" onClick={p.onRetry} className="rev-btn-l text-ink">Retry upload</button>
              </div>
            ) : saveState === 'failed' && (
              <div className="rev-stack" data-testid="review-failed">
                <span className="rev-stack-tight">
                  <b className="rev-err-t">The upload didn’t finish</b>
                  <span className="rev-sub rev-d">Your take is still here on this computer, and Download always works.</span>
                  <span className="rev-sub rev-m">Your take is still on your phone, and Download always works.</span>
                  {/* The CAUSE, not just the outcome — some causes are not fixed by retrying. */}
                  {saveError && <span className="rev-cause">{saveError}</span>}
                </span>
                <button type="button" onClick={p.onRetry} className="rev-btn-l text-ink">Retry upload</button>
              </div>
            )}
            {!p.recError && saveState === 'idle' && (
              <span className="rev-sub">Download it to keep it, or record another take.</span>
            )}
          </div>

          {/* A take exists, so ask now rather than waiting days (recorded). */}
          {p.generationId && <DidYouFilmIt generationId={p.generationId} generatedAt={null} recorded />}

          <div className="rev-actions">
            {/* Always on screen; disabled (and saying why) until the take is saved. */}
            <button
              type="button"
              onClick={p.onTurnIntoVideo}
              disabled={saveState !== 'saved'}
              aria-disabled={saveState !== 'saved'}
              className="rev-go text-ink"
            >
              Turn this into a video →
            </button>
            {saveState === 'saving' && <span className="rev-hint">Opens as soon as it’s saved</span>}
            {saveState === 'idle' && <span className="rev-hint">Save this take first and Twin can edit it.</span>}
            <div className="rev-pair">
              <button type="button" onClick={p.onReRecord} className="rev-btn-g">Record again</button>
              {/* Posted it straight from the phone, no edit needed (owner, 11 Dec; frames G5 / D5-D6). */}
              {p.generationId && saveState === 'saved' && (posted
                ? <span className="rev-sub" data-testid="posted-done">✓ Posted. Twin checks its views 1, 3 and 7 days from now.</span>
                : <IPostedIt generationId={p.generationId} onPosted={() => setPosted(true)} triggerClassName="rev-btn-g"
                    trigger={<><span className="rev-d">I posted it myself</span><span className="rev-m">Post as it is</span></>} />)}
              <button type="button" onClick={p.onDownload} className="rev-btn-g">
                <span className="rev-d">Download raw video</span>
                <span className="rev-m">Download</span>
              </button>
            </div>
            <button type="button" onClick={p.onBack} className="rev-link">Back to studio</button>
          </div>
        </section>
      </main>
    </div>
  )
}

export default ReviewTake
