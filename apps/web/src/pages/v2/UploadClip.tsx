// Upload your clip — the Upload (desktop) / MUpload (phone) boards.
//
// Built on the upload logic that lived inside V2Capture's UploadMode: one
// durable editor-v2 source upload (intent → signed PUT → finalize) with an
// explicit upload-origin capture intent, one attempt id per picked file.
//
// ⚖️ THE LIMITS ARE THE SERVER'S, NOT THE BOARD'S. `SOURCE_MAX_BYTES` and
// `normalizeSourceMime` are the shared copies of what the `source-asset` edge
// function and `editor_create_source_asset` enforce (600 * 1024 * 1024 bytes;
// video/mp4, video/quicktime, video/webm). Checking them here only lets the
// creator hear "too big" / "wrong type" before a byte is sent.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SOURCE_MAX_BYTES, normalizeSourceMime } from '@twinai/shared'
import { uploadSourceRecording, newRecordingAttemptId } from '../../lib/api'
import type { CaptureUploadPayload } from '../../lib/api'
import { saveTakePointer } from '../../lib/savedTake'

const MB = 1024 * 1024
const GB = 1024 * MB
// File extensions the picker may hand over with an empty `type` (some OS/browser
// pairs do this for .mov). Mapped onto the same three types the server accepts.
const EXT_MIME: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }

export function fmtSize(n: number): string {
  if (n >= GB) return `${(n / GB).toFixed(1)} GB`
  if (n >= MB) return `${Math.round(n / MB)} MB`
  return `${Math.max(1, Math.round(n / 1024))} KB`
}

export const LIMIT_LABEL = fmtSize(SOURCE_MAX_BYTES) // "600 MB"

function extOf(name: string): string | null {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name)
  return m ? m[1].toLowerCase() : null
}

export type ClipCheck =
  | { ok: true; contentType: string }
  | { ok: false; kind: 'type'; ext: string | null }
  | { ok: false; kind: 'big'; size: number }

/** What the server would say about this file, before it is sent. */
export function checkClip(f: { name: string; type: string; size: number }): ClipCheck {
  const ext = extOf(f.name)
  const fromType = normalizeSourceMime(f.type)
  const fromExt = !f.type && ext && EXT_MIME[ext] ? normalizeSourceMime(EXT_MIME[ext]) : null
  const norm = fromType ?? fromExt
  if (!norm) return { ok: false, kind: 'type', ext }
  if (f.size > SOURCE_MAX_BYTES) return { ok: false, kind: 'big', size: f.size }
  return { ok: true, contentType: f.type || norm.baseMime }
}

function fmtDuration(sec: number): string {
  const s = Math.round(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

type Phase = 'empty' | 'moving' | 'done'

export default function UploadClip({ genId, onBack }: { genId: string; onBack: () => void }) {
  const nav = useNavigate()
  const onRecordInstead = () => nav(`/record/${genId}`)
  const [phase, setPhase] = useState<Phase>('empty')
  const [pct, setPct] = useState(-1) // 0..1 upload progress, -1 = not started
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [duration, setDuration] = useState<number | null>(null)
  const [drag, setDrag] = useState(false)
  const [problem, setProblem] = useState<Exclude<ClipCheck, { ok: true }> | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const cancelRef = useRef(false)
  // One recording attempt per PICKED FILE: retrying the same file reuses the
  // same attempt id, so the server resumes the same asset/object instead of
  // minting a duplicate. Picking a different file is a new attempt.
  const attemptRef = useRef<{ key: string; id: string } | null>(null)

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  const onFile = async (f: File | undefined) => {
    if (!f || phase === 'moving') return
    const check = checkClip(f)
    if (!check.ok) { setProblem(check); setErr(null); return }
    setProblem(null); setErr(null); setDuration(null)
    setFile(f); setPhase('moving'); setPct(0); cancelRef.current = false
    try { setUrl(URL.createObjectURL(f)) } catch { setUrl(null) }
    try {
      const contentType = check.contentType
      const key = `${f.name}:${f.size}:${f.lastModified}`
      if (attemptRef.current?.key !== key) attemptRef.current = { key, id: newRecordingAttemptId() }
      // Uploaded sources carry an EXPLICIT upload-origin capture intent (no
      // accepted windows) — the editor uses evidence-based inference, never
      // mistaking a real upload for lost teleprompter provenance.
      const capture: CaptureUploadPayload = { origin: 'upload', recording_script_sha256: null, recorder_clock: 'none', accepted_segments: [] }
      const intent = await uploadSourceRecording(genId, attemptRef.current.id, { blob: f, contentType, sizeBytes: f.size }, (p) => setPct(p), capture)
      if (cancelRef.current) return
      saveTakePointer(genId, { takePath: intent.path, contentType, sourceAssetId: intent.assetId })
      setPhase('done')
    } catch (e) {
      if (!cancelRef.current) { setErr(e instanceof Error ? e.message : 'Source not saved — retry the upload.'); setPhase('empty') }
    }
  }

  const cancel = () => { cancelRef.current = true; setPhase('empty'); setPct(-1); setFile(null) }
  const uploading = pct >= 0 && pct < 1
  const name = file?.name ?? ''
  const line = `${name}${file ? ` · ${fmtSize(file.size)}` : ''}${uploading ? ` · ${Math.round(pct * 100)}%` : ''}`

  const thumb = (
    <span className="upl-thumb" aria-hidden>
      {url && <video src={url} muted playsInline preload="metadata" onLoadedMetadata={(e) => {
        const d = e.currentTarget.duration
        if (Number.isFinite(d) && d > 0) setDuration(d)
      }} />}
    </span>
  )

  return (
    <div className="upl-root bg-ink">
      {/* Phone header (MUpload) */}
      <header className="upl-mhead">
        <button type="button" onClick={onBack} aria-label="Back" className="upl-mback">
          <Chevron />
        </button>
        <span className="upl-mtitle">Upload your clip</span>
      </header>
      {/* Desktop header (Upload) */}
      <header className="upl-dhead">
        <button type="button" onClick={onBack} className="upl-dback">
          <Chevron />
          <span className="upl-dback-lbl">Back to script</span>
        </button>
        <ol className="upl-steps" aria-label="Steps">
          <li className="upl-step is-on" aria-current="step">Record</li>
          <li className="upl-step-sep" aria-hidden />
          <li className="upl-step">Check &amp; edit</li>
          <li className="upl-step-sep" aria-hidden />
          <li className="upl-step">Post</li>
          <li className="upl-step-sep" aria-hidden />
          <li className="upl-step">Results</li>
        </ol>
        <span className="upl-dhead-end" />
      </header>

      <main className="upl-main">
        <section className="upl-sec">
          <div className="upl-intro">
            <span className="upl-lbl upl-d">ALREADY FILMED IT?</span>
            <h1 className="upl-h1 upl-d">Upload your clip</h1>
            <p className="upl-p upl-d">One finished take of this script. Twin uses the whole video as it is, no scenes, and edits it the same way.</p>
            <p className="upl-p upl-m">One finished take. Twin uses the whole video, no scenes, and edits it the same way.</p>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
            className="hidden"
            data-testid="upl-input"
            onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }}
          />

          {phase === 'empty' && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); void onFile(e.dataTransfer.files?.[0]) }}
              className={`upl-drop${drag ? ' is-drag' : ''}${problem ? ' is-bad' : ''}`}
            >
              <span className="upl-drop-ic" aria-hidden>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>
              </span>
              <span className="upl-drop-t upl-d">Drop a clip, or click to browse</span>
              <span className="upl-drop-t upl-m">Tap to choose a clip</span>
              <span className="upl-drop-s">MP4, MOV or WebM · up to {LIMIT_LABEL}<span className="upl-d-inline"> · portrait looks best</span></span>
            </button>
          )}

          {problem?.kind === 'big' && (
            <span role="alert" className="upl-msg is-bad">
              That clip is {fmtSize(problem.size)}. The limit is {LIMIT_LABEL}.<span className="upl-d-inline"> Try exporting at 1080p.</span>
            </span>
          )}
          {problem?.kind === 'type' && (
            <span role="alert" className="upl-msg is-bad">
              {problem.ext ? <>That’s an .{problem.ext} file.</> : <>That file isn’t a video.</>} Use MP4, MOV or WebM.
            </span>
          )}
          {err && <span role="alert" className="upl-msg is-bad">{err}</span>}

          {phase === 'moving' && (
            <div className="upl-card upl-moving">
              {thumb}
              <div className="upl-moving-body">
                <span className="upl-moving-top">
                  <span className="upl-line">{line}</span>
                  <button type="button" onClick={cancel} className="upl-cancel">Cancel</button>
                </span>
                <div className="upl-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploading ? Math.round(pct * 100) : 100}>
                  <div className={`upl-bar-fill${uploading ? '' : ' is-indet'}`} style={{ width: uploading ? `${Math.max(2, Math.round(pct * 100))}%` : '100%' }} />
                </div>
                {!uploading && <span className="upl-sub">Upload complete — saving…</span>}
              </div>
            </div>
          )}

          {phase === 'done' && (
            <>
              <div className="upl-card upl-done">
                <span className="upl-d-flex">{thumb}</span>
                <span className="upl-done-body">
                  <b className="upl-done-t">Saved to your library</b>
                  <span className="upl-sub2">{name}{duration != null ? ` · ${fmtDuration(duration)}` : ''}</span>
                </span>
                <span className="upl-check" aria-hidden>✓</span>
              </div>
              <button type="button" onClick={onBack} className="upl-cta upl-d-flex">Turn this into a video →</button>
            </>
          )}

          <div className="upl-foot upl-d-flex">
            <button type="button" onClick={onRecordInstead} className="upl-alt">Record with the teleprompter instead</button>
          </div>
        </section>
      </main>

      <div className="upl-mfoot">
        {phase === 'done' && <button type="button" onClick={onBack} className="upl-cta">Turn this into a video →</button>}
        <button type="button" onClick={onRecordInstead} className="upl-alt">Record with the teleprompter instead</button>
      </div>
    </div>
  )
}

function Chevron() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
}
