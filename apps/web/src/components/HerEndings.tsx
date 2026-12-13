// MY TWIN → "HOW YOU END YOUR VIDEOS" (owner, 13 Dec; canvas frames H7 + H7d).
// Her own endings, found in her videos, at most three. She edits, removes or adds
// them here; Create lets her pick one per video. Saving marks them confirmed
// (`ctas_confirmed`), so the writer uses all of them as hers.
//
// ⚖️ null IS "NOT READ YET", NOT "NONE". A save from an unread list would erase
// endings nobody saw, so the editor stays shut until the list is read, and a
// failed read offers a retry instead.
import { useState } from 'react'
import { Pencil, X } from 'lucide-react'
import { cleanEndings, MAX_ENDINGS } from '../lib/herEndings'

export function HerEndingsRow({ endings, loadFailed, onRetry, onOpen }: {
  endings: string[] | null
  loadFailed: boolean
  onRetry: () => void
  onOpen: () => void
}) {
  const n = endings?.length ?? 0
  return (
    <section className="mt-8 rounded-[18px] border border-white/[0.08] bg-[#131318] p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-cream">How you end your videos</p>
          <p className="mt-1 text-sm text-sand" data-testid="endings-status">
            {loadFailed
              ? 'We could not load your endings.'
              : endings === null
              ? 'Loading your endings…'
              : n > 0
              ? `${n} saved, you pick one per video`
              : 'None yet. Add how you usually end a video.'}
          </p>
        </div>
        {loadFailed ? (
          <button type="button" onClick={onRetry} className="shrink-0 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-cream">Try again</button>
        ) : (
          <button type="button" disabled={endings === null} onClick={onOpen} data-testid="endings-open"
            className="shrink-0 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-cream disabled:opacity-40">
            {n > 0 ? 'Edit' : 'Add one'}
          </button>
        )}
      </div>
    </section>
  )
}

export function HerEndingsEditor({ endings, confirmed, onSave, onClose }: {
  endings: string[]
  confirmed: boolean
  /** Saves the whole list as hers (confirmed). Throws on a failed write. */
  onSave: (next: string[]) => Promise<void>
  onClose: () => void
}) {
  // Which row is being edited: an index, 'new' for the add box, or null.
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const save = async (next: string[]) => {
    setBusy(true); setErr(null)
    try {
      await onSave(cleanEndings(next))
      setEditing(null); setDraft('')
    } catch {
      setErr('Could not save that. Try again.')
    } finally { setBusy(false) }
  }
  const commitDraft = () => {
    const t = draft.trim()
    if (!t) { setEditing(null); return }
    void save(editing === 'new' ? [...endings, t] : endings.map((e, i) => (i === editing ? t : e)))
  }

  const box = (
    <div className="flex flex-col gap-2.5 px-3.5 py-3">
      <input autoFocus type="text" value={draft} onChange={(e) => setDraft(e.target.value)} data-testid="ending-draft"
        onKeyDown={(e) => { if (e.key === 'Enter') commitDraft() }}
        placeholder="How do you usually end a video?"
        className="min-h-12 w-full rounded-[14px] border-[1.5px] border-teal bg-white/[0.06] px-3.5 font-[inherit] text-[15.5px] text-cream outline-none placeholder:text-stone/60" />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => { setEditing(null); setDraft('') }} className="h-[38px] rounded-[14px] border border-white/10 bg-transparent px-3.5 text-sm font-semibold text-cream">Cancel</button>
        <button type="button" disabled={busy || !draft.trim()} onClick={commitDraft} data-testid="ending-save"
          className="h-[38px] rounded-[14px] border-0 bg-cream px-4 text-sm font-bold text-ink disabled:opacity-40">Save</button>
      </div>
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5" role="dialog" aria-modal aria-label="How you end your videos">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[20px] border border-white/[0.08] bg-ink p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="m-0 text-[24px] font-extrabold leading-[1.1] tracking-[-0.03em] text-cream">How you end your videos</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="h-9 w-9 shrink-0 rounded-full border-0 bg-transparent text-sand"><X className="mx-auto h-[18px] w-[18px]" /></button>
        </div>
        <p className="mt-2 text-[15px] leading-[1.45] text-sand">Twin ends each script with one of these. You pick which one when you make a video.</p>

        <div className="mt-5 flex flex-col rounded-[18px] border border-white/10 bg-[#131318]" data-testid="endings-list">
          {endings.map((e, i) => (
            <div key={e} className={i < endings.length - 1 || editing === 'new' || endings.length < MAX_ENDINGS ? 'border-b border-white/10' : ''}>
              {editing === i ? box : (
                <div className="flex min-h-[60px] items-center gap-2 pl-3.5 pr-2">
                  <p className="m-0 flex-1 py-2.5 text-[15.5px] font-semibold leading-[1.35] text-cream">{e}</p>
                  <button type="button" aria-label="Edit" disabled={busy} onClick={() => { setEditing(i); setDraft(e) }} className="h-9 w-9 rounded-full border-0 bg-transparent text-sand"><Pencil className="mx-auto h-[17px] w-[17px]" /></button>
                  <button type="button" aria-label="Remove" disabled={busy} onClick={() => void save(endings.filter((_, j) => j !== i))} className="h-9 w-9 rounded-full border-0 bg-transparent text-sand"><X className="mx-auto h-[17px] w-[17px]" /></button>
                </div>
              )}
            </div>
          ))}
          {editing === 'new' ? box : endings.length < MAX_ENDINGS && (
            <button type="button" disabled={busy} onClick={() => { setEditing('new'); setDraft('') }} data-testid="ending-add"
              className="min-h-[56px] border-0 bg-transparent px-3.5 text-left text-[15px] font-semibold text-sand">+ Add an ending</button>
          )}
        </div>
        <p className="mt-3 text-[13.5px] text-stone">Up to {MAX_ENDINGS}. Remove one to add another.</p>
        {err && <p role="alert" className="mt-2 text-sm text-coral">{err}</p>}
        {!confirmed && endings.length > 0 && editing === null && (
          <button type="button" disabled={busy} onClick={() => void save(endings)} data-testid="endings-confirm"
            className="mt-4 h-11 w-full rounded-[14px] border border-white/15 bg-transparent text-sm font-semibold text-cream">Yes, these are mine</button>
        )}
        <p className="mt-5 rounded-[18px] border border-white/10 bg-white/[0.04] px-4 py-3.5 text-sm leading-[1.45] text-sand">Found in your videos. Twin says them your way in each script, and never makes up a new ask.</p>
      </div>
    </div>
  )
}
