// "I POSTED IT" (owner, 11 Dec 2026). Post used to open only after a finished
// AI edit, and edits have never finished, so no post was ever recorded. Once
// she has filmed, she can tell Twin she posted it herself and paste the link.
// It saves through markPosted (the one write path), with generation_id set, so
// the 1/3/7-day view checks reach this script.
import { useState } from 'react'
import { markPosted } from '../lib/api'
import { readPostedLink } from '../lib/postedLink'

export default function IPostedIt({ generationId, onPosted }: { generationId: string; onPosted: () => void }) {
  const [open, setOpen] = useState(false)
  const [link, setLink] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const read = readPostedLink(link)
  const problem = read.ok ? null : read.reason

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

  if (!open) {
    return (
      <button type="button" data-testid="i-posted-it" onClick={() => setOpen(true)}
        className="btn-board-light min-h-12 self-start touch-manipulation">
        I posted it myself
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-2" data-testid="i-posted-it-form">
      <label className="flex flex-col gap-2">
        <b className="text-[15px]">Paste the link to your post</b>
        <span className="text-[13px] text-label">Twin checks its views 1, 3 and 7 days from now.</span>
        <input type="url" inputMode="url" value={link} onChange={(e) => { setLink(e.target.value); setErr(null) }}
          data-testid="post-link" placeholder="tiktok.com/@you/video/…"
          className="min-h-12 w-full rounded-[14px] border border-white/10 bg-row px-4 font-[inherit] text-[16px] text-cream placeholder:text-label" />
      </label>
      {problem && <span role="alert" className="text-[13px] text-amber-soft">{problem}</span>}
      {err && <span role="alert" className="text-[13px] text-amber-soft">{err}</span>}
      <span className="flex flex-wrap gap-2">
        <button type="button" data-testid="post-link-save" onClick={() => void save()} disabled={!read.ok || saving}
          className="ob-cta ob-gbtn min-h-12 touch-manipulation rounded-[12px] border-0 px-5 py-3 text-[14.5px] font-bold text-ink disabled:opacity-40">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={() => { setOpen(false); setLink(''); setErr(null) }} className="btn-board-ghost min-h-12">Cancel</button>
      </span>
    </div>
  )
}
