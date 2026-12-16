// "Add your brand": its own pop-up. Brand first (own, one she promotes, or one
// that sponsors her), its main link and a short "about". Products come after.
import { useState } from 'react'
import { saveBrand, type Brand } from '../../lib/api'
import { looksLikeLink, normalizeLink } from '@twinai/shared'
import { saveBrandTie, type BrandTie } from '../../lib/productAdd'
import { cn } from '../../lib/cn'
import { Sheet, fld, lbl, ghost } from './Sheet'

const TIES: Array<[BrandTie, string, string]> = [
  ['own', 'My own brand', 'The business behind your videos.'],
  ['affiliate', 'A brand I promote', 'You earn from sales. Twin adds the disclosure line.'],
  ['sponsored', 'A brand that pays me', 'A sponsorship. Twin adds #ad.'],
]

export function AddBrandPopup({ ownerId, initialTie = 'own', onClose, onSaved }: {
  ownerId: string | null
  initialTie?: BrandTie
  onClose: () => void
  onSaved: (b: Brand, tie: BrandTie) => void
}) {
  const [tie, setTie] = useState<BrandTie>(initialTie)
  const [name, setName] = useState('')
  const [link, setLink] = useState('')
  const [about, setAbout] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    if (!ownerId) { setErr('Please sign in again first.'); return }
    if (name.trim() === '') { setErr('Give the brand a name first.'); return }
    if (link.trim() !== '' && !looksLikeLink(link.trim())) { setErr('That link does not look like a web address. Try yourshop.com.'); return }
    setBusy(true); setErr(null)
    try {
      const b = await saveBrand(ownerId, {
        name, description: about.trim() || null, confirmed: true,
        website: link.trim() ? normalizeLink(link.trim()).replace(/^https?:\/\//, '').replace(/\/$/, '') : null,
      })
      if (!b) { setErr('That brand could not be saved.'); setBusy(false); return }
      if (tie !== 'own') await saveBrandTie(b.id, tie).catch(() => { /* saved as hers; she can change it */ })
      else await saveBrandTie(b.id, 'own').catch(() => {})
      onSaved(b, tie)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That brand could not be saved.'); setBusy(false)
    }
  }
  return (
    <Sheet title="Add your brand" sub="Add its products next." onClose={onClose}>
      <div role="radiogroup" aria-label="Whose brand is it?" className="flex flex-col gap-2">
        {TIES.map(([id, t, d]) => (
          <button key={id} type="button" role="radio" aria-checked={tie === id} onClick={() => setTie(id)}
            className={cn('flex min-h-11 flex-col items-start gap-[2px] rounded-[12px] border bg-row px-[14px] py-[10px] text-left font-[inherit] text-cream [touch-action:manipulation]',
              tie === id ? 'border-[rgba(255,91,123,0.5)]' : 'border-white/[0.08]')}>
            <span className="text-[14px] font-semibold">{t}</span><span className="text-[12.5px] text-label">{d}</span>
          </button>
        ))}
      </div>
      <label className={lbl}>Brand name<input className={fld} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <label className={lbl}>Main link (optional)<input className={fld} value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="yourshop.com" /></label>
      <label className={lbl}>About, in a line or two (optional)
        <textarea className={fld + ' py-3'} rows={2} value={about} onChange={(e) => setAbout(e.target.value)} placeholder="What it makes, who it is for" />
      </label>
      {err && <span role="alert" className="text-[13px] text-amber-soft">{err}</span>}
      <div className="flex justify-end gap-[10px] pt-1">
        <button type="button" onClick={onClose} className={ghost}>Cancel</button>
        <button type="button" onClick={() => { void save() }} disabled={busy} className="btn-board-light min-h-11 disabled:opacity-50">{busy ? 'Saving…' : 'Save brand'}</button>
      </div>
    </Sheet>
  )
}
