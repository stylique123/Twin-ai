// "I POSTED IT" (owner, 11 Dec 2026). Post used to open only after a finished
// AI edit, and edits have never finished, so no post was ever recorded. Once
// she has filmed, "Post as it is" opens this sheet: she pastes the link to the
// video she posted herself. It saves through markPosted (the one write path),
// with generation_id set, so the 1/3/7-day view checks (#1492) reach this script.
// Design: canvas TDL4Bbdnvyy7XmwLVDm6qh, row 6 "P5-Posted-link".
import { useState } from 'react'
import { Link2 } from 'lucide-react'
import { markPosted } from '../lib/api'
import { readPostedLink } from '../lib/postedLink'

const LINK_TRIGGER = 'min-h-12 self-start border-0 bg-transparent p-0 font-[inherit] text-[14.5px] font-semibold text-cream underline underline-offset-4 touch-manipulation'

export default function IPostedIt({ generationId, onPosted, triggerClassName = LINK_TRIGGER, trigger = 'Post as it is' }: {
  generationId: string
  onPosted: () => void
  /** The opener's look: a quiet link by default; a button where the frame puts one (laptop D5/D6). */
  triggerClassName?: string
  trigger?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [link, setLink] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const read = readPostedLink(link)
  const problem = read.ok ? null : read.reason
  const close = () => { setOpen(false); setLink(''); setErr(null) }

  const save = async () => {
    if (!read.ok || saving) return
    setSaving(true); setErr(null)
    try {
      await markPosted({ generationId, platform: read.platform, externalUrl: read.url })
      onPosted()
    } catch {
      setErr('That didn’t save. Check your connection and try again.')
      setSaving(false)
    }
  }

  return (
    <>
      <button type="button" data-testid="i-posted-it" onClick={() => setOpen(true)} className={triggerClassName}>
        {trigger}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" role="dialog" aria-modal="true" aria-labelledby="posted-title"
          onClick={(e) => { if (e.target === e.currentTarget) close() }}>
          <div data-testid="i-posted-it-form"
            className="flex w-full max-w-[480px] flex-col gap-3 rounded-t-[22px] border border-white/10 bg-[#121116] p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] text-cream md:rounded-[22px]">
            <b id="posted-title" className="text-[19px]">I posted it</b>
            <span className="text-[14px] text-sand">We check your views 1, 3 and 7 days after you post. Paste your video link so we can find it.</span>
            <label className={`flex min-h-12 items-center gap-2 rounded-[14px] border bg-row px-4 ${problem ? 'border-amber-soft' : 'border-white/10'}`}>
              <Link2 className="h-4 w-4 shrink-0 text-label" aria-hidden />
              <input type="url" inputMode="url" value={link} onChange={(e) => { setLink(e.target.value); setErr(null) }} autoFocus
                data-testid="post-link" aria-label="Link to your post" placeholder="Paste the link"
                className="min-h-12 w-full border-0 bg-transparent font-[inherit] text-[16px] text-cream outline-none placeholder:text-label" />
            </label>
            {problem && <span role="alert" className="text-[13px] text-amber-soft">{problem}</span>}
            {err && <span role="alert" className="text-[13px] text-amber-soft">{err}</span>}
            <span className="text-[12.5px] text-label">Works with links like tiktok.com/@you/video/… · instagram.com/reel/… · youtube.com/shorts/…</span>
            <button type="button" data-testid="post-link-save" onClick={() => void save()} disabled={!read.ok || saving}
              className="ob-cta ob-gbtn min-h-12 w-full touch-manipulation rounded-[14px] border-0 px-5 py-3 text-[15px] font-bold text-ink disabled:opacity-40">
              {saving ? 'Saving…' : 'Save link'}
            </button>
            <button type="button" onClick={close} className="min-h-12 border-0 bg-transparent font-[inherit] text-[14.5px] text-sand-soft">Cancel</button>
          </div>
        </div>
      )}
    </>
  )
}
