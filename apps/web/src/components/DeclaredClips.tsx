// DECLARED CLIPS — Phase 12 item 13, pointed at the slots the script declares.
//
// `[SHOW: the settings page]` is Phase 12 item 11's deliberate marker, and
// `containerResolution.ts` already classifies it as a declared clip rather than
// a gap — it survives the resolver on purpose. Until now nothing read the other
// end of that: the markers were parsed, kept, and shown to nobody.
//
// ── THE LIST IS THE FILMED SCRIPT'S, NOT THIS COMPONENT'S ────────────────
//
// Every slot comes from the canonical RecordingScript — the same script the
// editor above edits and the teleprompter scrolls — via `declaredSlots`. There
// is no second parser, no "common things creators capture", no suggested list.
// If the script does not declare a slot, no slot appears, so the way to add one
// is to edit the script directly above this on the same screen. A capture
// surface with its own idea of what to record would be a second source of truth
// about the video, competing with the one the creator is about to film.
//
// ── FILMED ON THE PHONE, NEVER A SCREEN RECORDING ──────────────────────
//
// Talking-head only (owner rule): everything is filmed on the phone. A slot
// the marker calls `screen` is not offered, and there is no browser capture.
// A camera or unmarked slot is a shot she films and adds as footage; only an
// explicit "I cannot film objects" (`can_film_objects` false) hides it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Check, TriangleAlert, Play, X, Camera } from 'lucide-react'
import { declaredSlots } from '../lib/declaredClips'
import {
  listGenerationClips, uploadClipRecording, newRecordingAttemptId,
  loadCapabilities, loadRecordingScript, signTakeUrl,
  isExplicitlyFalse, baseClipMime,
  type MediaAsset, type RecordingScript, type ResolvedCapabilities, type ClipSlot,
} from '../lib/api'

type SlotState =
  | { kind: 'idle' }
  | { kind: 'uploading'; fraction: number }
  | { kind: 'error'; message: string }

export function DeclaredClips({ generationId }: { generationId: string }) {
  // LOADED THROUGH THE CANONICAL LOADER, the same one the script editor uses.
  // `loadRecordingScript` validates the persisted `scene_timeline` against this
  // generation and returns null for anything malformed or foreign, so this
  // surface can never derive slots from a script belonging to something else.
  // Null — still loading, or no script — yields no slots, which is the honest
  // answer rather than a fallback to the model's plan.
  const [script, setScript] = useState<RecordingScript | null>(null)
  const slots = useMemo(() => declaredSlots(script), [script])
  const [caps, setCaps] = useState<ResolvedCapabilities | null>(null)
  const [clips, setClips] = useState<MediaAsset[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [state, setState] = useState<SlotState>({ kind: 'idle' })
  // The clip currently being watched back, if any. Signed ON DEMAND rather than
  // on load: signing every clip every time this screen renders is work nobody
  // asked for, and a 24-hour URL minted for something the creator never opens.
  const [preview, setPreview] = useState<{ label: string; url: string } | null>(null)
  const fileInput = useRef<HTMLInputElement | null>(null)
  const pendingUpload = useRef<string | null>(null)
  // The attempt id is kept PER LABEL and reused across retries of the same
  // capture, which is the whole idempotency story: a failed upload retried
  // converges on the one asset the first attempt created instead of leaving a
  // second half-uploaded row behind.
  const attempts = useRef<Map<string, string>>(new Map())

  const refreshClips = useCallback(async () => {
    setClips(await listGenerationClips(generationId))
  }, [generationId])

  useEffect(() => {
    let stopped = false
    void (async () => {
      const [loaded, resolved] = await Promise.all([
        loadRecordingScript(generationId).catch(() => null),
        loadCapabilities(generationId),
      ])
      if (stopped) return
      setScript(loaded)
      setCaps(resolved)
      if (loaded && declaredSlots(loaded).length > 0) void refreshClips()
    })()
    return () => { stopped = true }
  }, [generationId, refreshClips])

  const slotOf = useCallback((label: string): ClipSlot | null => {
    const slot = slots.find((s) => s.label.toLowerCase() === label.toLowerCase())
    return slot ? { label: slot.label, sceneNumber: slot.sceneNumber } : null
  }, [slots])

  const clipFor = useCallback((label: string): MediaAsset | undefined => (
    clips.find((c) => (c.clip_label ?? '').toLowerCase() === label.toLowerCase())
  ), [clips])

  const chooseFootage = async (file: File) => {
    const label = pendingUpload.current
    pendingUpload.current = null
    if (!label) return
    if (preview?.label.toLowerCase() === label.toLowerCase()) setPreview(null)
    setActive(label)
    await send(label, file)
  }

  const send = async (label: string, blob: Blob) => {
    setState({ kind: 'uploading', fraction: 0 })
    const attemptId = attempts.current.get(label) ?? newRecordingAttemptId()
    attempts.current.set(label, attemptId)
    try {
      await uploadClipRecording(
        generationId, attemptId,
        // The BARE type. `video/webm;codecs=vp9` is what the Blob carries and
        // what the create RPC's CHECK would refuse — the codec is the encoder's
        // property, not the file's kind.
        { contentType: baseClipMime(blob.type), blob, sizeBytes: blob.size },
        // THE SLOT, not just its name. The scene number is what lets the
        // compiler put this clip over the line it was recorded for; a capture
        // stored with only a label can be watched back and never appears in the
        // video. `null` when the script no longer declares this slot — the clip
        // is still worth keeping, it just has nowhere to go.
        slotOf(label),
        (fraction) => { setState({ kind: 'uploading', fraction }) },
      )
      // A NEW capture of this slot is a new attempt. Clearing it here — after
      // the upload landed — is what makes "record it again" produce a second
      // asset rather than colliding with the descriptor of the first.
      attempts.current.delete(label)
      setActive(null)
      setState({ kind: 'idle' })
      await refreshClips()
    } catch (e) {
      // The attempt id is deliberately KEPT on failure, so pressing the button
      // again retries the same capture rather than starting a new one.
      setState({ kind: 'error', message: e instanceof Error ? e.message : 'Could not save that capture.' })
    }
  }

  /**
   * Watch back what was actually captured.
   *
   * The upload cannot tell whether it is the right clip; one tap to check can.
   * Offered while the clip is still being measured too.
   */
  const watch = async (label: string) => {
    const clip = clipFor(label)
    if (!clip) return
    const url = await signTakeUrl(clip.storage_path)
    if (!url) {
      setState({ kind: 'error', message: 'Could not open that capture — try again in a moment.' })
      return
    }
    setPreview({ label, url })
  }

  // No screen slots (talking-head only). Silence SHOWS a camera shot; only an
  // explicit "I cannot film objects" removes it.
  const visible = caps
    ? slots.filter((slot) => slot.medium !== 'screen' && !isExplicitlyFalse(caps.can_film_objects))
    : []
  if (visible.length === 0) return null

  return (
    <div className="rounded-card border border-white/8 bg-white/[0.02] p-4">
      <input
        ref={fileInput}
        type="file"
        accept="video/mp4,video/quicktime,video/webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          // Cleared so choosing the SAME file twice still fires a change event —
          // otherwise a creator who picks the wrong clip, then re-picks the
          // right one, gets nothing.
          e.target.value = ''
          if (file) void chooseFootage(file)
        }}
      />
      <div className="flex items-start gap-2">
        <Camera className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sand" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-cream">
            {visible.length === 1
              ? 'Your script asks you to show one thing'
              : `Your script asks you to show ${visible.length} things`}
          </p>
            <ul className="mt-2 space-y-2">
              {visible.map((slot) => {
                const existing = clipFor(slot.label)
                const busy = active === slot.label && state.kind !== 'idle' && state.kind !== 'error'
                return (
                  <li key={slot.label} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 text-[11px] leading-relaxed text-sand">
                      <span className="text-stone">Scene {slot.sceneNumber}: </span>
                      “{slot.label}”
                      {existing && (
                        <span className="ml-2 inline-flex items-center gap-1 text-teal">
                          {existing.status === 'ready'
                            ? <><Check className="h-3 w-3" /> captured</>
                            : <><Loader2 className="h-3 w-3 animate-spin" /> checking it</>}
                        </span>
                      )}
                    </span>
                    {existing && (
                      <button
                        type="button"
                        className="btn-ghost !py-1 !text-[11px]"
                        onClick={() => { void watch(slot.label) }}
                      >
                        <Play className="h-3 w-3" /> Check it
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-ghost !py-1 !text-[11px]"
                      onClick={() => { pendingUpload.current = slot.label; fileInput.current?.click() }}
                      disabled={busy || (state.kind !== 'idle' && state.kind !== 'error')}
                    >
                      {busy && state.kind === 'uploading'
                        ? <><Loader2 className="h-3 w-3 animate-spin" /> Saving…</>
                        : <><Camera className="h-3 w-3" /> {existing ? 'Replace footage' : 'Add footage'}</>}
                    </button>
                  </li>
                )
              })}
          </ul>

          {preview && (
            <div className="mt-3 rounded-card border border-white/10 bg-black/40 p-2">
              <div className="flex items-center justify-between gap-2 px-1 pb-2">
                <p className="min-w-0 truncate text-[11px] text-sand">“{preview.label}”</p>
                <button
                  type="button"
                  className="shrink-0 text-stone transition-colors hover:text-cream"
                  onClick={() => setPreview(null)}
                  aria-label="Close the preview"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {/* `key` on the URL so switching clips REPLACES the element rather
                  than reusing it — a reused <video> keeps the previous source
                  buffered and can show the wrong clip for a moment, which is
                  precisely the confusion this preview exists to remove. */}
              <video
                key={preview.url}
                src={preview.url}
                controls
                className="max-h-64 w-full rounded"
              />
              <p className="mt-2 px-1 text-[11px] leading-relaxed text-stone">
                Not the right clip? Replace the footage — the new one replaces this one.
              </p>
            </div>
          )}

          {state.kind === 'error' && (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-coral">
              <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" /> {state.message}
            </p>
          )}

          {/* SAID RATHER THAN IMPLIED, AND NOW SAYING THE OPPOSITE.
              This paragraph read "Twin does not cut them into the edit yet"
              until 2026-08-06. That was true when written and became false when
              the compiler gained `placeClips` — the clips have been cut in since
              then, and the copy kept telling creators they were not. A stale
              promise is worse than no promise: someone who was told their
              capture would not appear has no reason to check that it appeared in
              the right place.

              What is stated is what `placeClips` actually does, and no more. The
              unplaced cases are named because a creator who captures three clips
              and sees two has to be able to tell which rule caught the third. */}
          <p className="mt-3 text-[11px] leading-relaxed text-stone">
            Captures are saved, checked, and cut into your video over the line you
            recorded them for. They play as picture only — your voice keeps running
            underneath. A capture longer than that line is trimmed to fit; a shorter
            one ends and returns to you.
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-stone">
            If the line it belongs to gets cut from the edit, the capture has nowhere
            to sit and is left out. Two captures on the same line means only the first
            plays.
          </p>
        </div>
      </div>
    </div>
  )
}
