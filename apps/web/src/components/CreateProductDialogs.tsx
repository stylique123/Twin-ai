// The Create screen's two product pop-ups (v4 board, spec A2):
//  · "Add a product": a centred dialog on desktop, a bottom sheet on a phone.
//  · "Edit what Twin knows": a side panel (a bottom sheet on a phone).
//
// ⚠️ REAL WRITES ONLY, THROUGH THE SAME API THE PRODUCT LIBRARY USES.
// `claimProductEntity` is the one door into `product_entities` from a creator's
// answer; `updateEntityPresentation` and `saveProductDetail` are the Library's
// own edit paths. Nothing here invents a field the database does not hold.
import { useEffect, useState } from 'react'
import {
  claimProductEntity, listBrandVoices, setProductBrand, updateEntityPresentation, saveProductDetail,
  type ProductEntityRecord,
} from '../lib/api'
import { cn } from '../lib/cn'

const fld = 'ob-inp min-h-11 w-full min-w-0 rounded-[12px] border border-white/10 bg-row px-[14px] py-[11px] font-[inherit] text-[16px] text-cream outline-none placeholder:text-stone-dim md:text-[15px]'
const lbl = 'flex flex-col gap-[6px] text-[12.5px] text-label'
const ghost = 'min-h-11 rounded-[12px] border border-white/[0.12] bg-transparent px-4 py-[11px] font-[inherit] text-[14px] font-semibold text-sand-soft [touch-action:manipulation]'

function Radio({ on }: { on: boolean }) {
  return (
    <span className={cn('flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2', on ? 'border-coral' : 'border-white/25')}>
      <span className={cn('h-2 w-2 rounded-full', on ? 'bg-coral' : 'bg-transparent')} />
    </span>
  )
}

/** "Add a product". Saves the product and hands it back so Create selects it. */
export function AddProductDialog({ ownerId, brandId, onClose, onAdded }: {
  ownerId: string | null
  /** Her one brand, if she has exactly one: an owned product is filed under it. */
  brandId: string | null
  onClose: () => void
  onAdded: (p: ProductEntityRecord) => void
}) {
  const [name, setName] = useState('')
  const [line, setLine] = useState('')
  const [price, setPrice] = useState('')
  const [link, setLink] = useState('')
  const [who, setWho] = useState<0 | 1>(0)
  const [brand, setBrand] = useState('')
  const [deal, setDeal] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const WHO: Array<[string, string]> = [
    ['It’s mine. I make or sell it.', 'Twin talks about it as yours.'],
    ['I promote it for someone else.', 'Twin says it’s a partnership in the video.'],
  ]

  const save = async () => {
    if (!name.trim()) { setErr('Give it a name first.'); return }
    if (!ownerId) { setErr('Please sign in again before adding a product.'); return }
    setBusy(true); setErr(null)
    try {
      const mine = who === 0
      // An OWNED product is scoped to her voice, exactly as the Library does it.
      let voiceId: string | null = null
      if (mine) {
        voiceId = (await listBrandVoices())[0]?.id ?? null
        if (!voiceId) { setErr('We could not find your brand voice, so this cannot be saved as a product you own yet.'); setBusy(false); return }
      }
      // ⚖️ Brand and deal are her own words about the partnership; the table has
      // no column for either, so they ride in her one-line description.
      const extra = !mine ? [brand.trim() ? `For ${brand.trim()}.` : '', deal.trim() ? `Deal: ${deal.trim()}.` : ''].filter(Boolean).join(' ') : ''
      const summary = [line.trim(), extra].filter(Boolean).join(' ') || null
      const rec = await claimProductEntity(ownerId, voiceId, {
        relationship: mine ? 'OWN_PRODUCT' : (/sponsor/i.test(deal) ? 'SPONSOR' : 'AFFILIATE'),
        personalUse: 'NOT_CONFIRMED',
        type: 'OTHER',
        name: name.trim(),
        creatorSummary: summary,
        offer: price.trim() || null,
        productUrl: link.trim() ? (/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`) : null,
      })
      if (!rec) { setErr('That product could not be saved. Please try again.'); setBusy(false); return }
      let out = rec
      if (mine && brandId) {
        try { await setProductBrand(rec.id, brandId); out = { ...rec, brandId } } catch { /* stays unfiled, never unsaved */ }
      }
      onAdded(out)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That product could not be saved.')
      setBusy(false)
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-[rgba(5,5,8,0.6)]" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add a product"
        className="ob-pop fixed z-[61] flex flex-col gap-[14px] overflow-auto border border-white/[0.12] bg-dialog p-6 shadow-[0_40px_90px_-20px_rgba(0,0,0,0.95)] max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[90dvh] max-md:rounded-t-[20px] max-md:pb-[calc(env(safe-area-inset-bottom)+24px)] md:left-1/2 md:top-[120px] md:w-[500px] md:max-w-[calc(100vw-32px)] md:-translate-x-1/2 md:rounded-[20px]"
      >
        <div className="flex items-start justify-between gap-[10px]">
          <span className="flex flex-col gap-1">
            <span className="text-[18px] font-bold">Add a product</span>
            <span className="text-[13.5px] text-label">Just the basics. Twin asks for the rest when a video needs it.</span>
          </span>
          <button type="button" onClick={onClose} className="min-h-11 border-0 bg-transparent font-[inherit] text-[13.5px] text-label">Close</button>
        </div>
        <label className={lbl}>Name<input className={fld} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
        <label className={lbl}>What it is, in one line<input className={fld} value={line} onChange={(e) => setLine(e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-[10px]">
          <label className={lbl}>Price<input className={fld} value={price} onChange={(e) => setPrice(e.target.value)} /></label>
          <label className={lbl}>Link (optional)<input className={fld} value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" /></label>
        </div>
        <div role="radiogroup" aria-label="Whose is it?" className="flex flex-col gap-2">
          <span className="text-[12.5px] text-label">Whose is it?</span>
          {WHO.map(([t, d], i) => (
            <button key={t} type="button" role="radio" aria-checked={who === i} onClick={() => setWho(i as 0 | 1)}
              className={cn('flex min-h-11 items-center gap-3 rounded-[12px] border bg-row px-[14px] py-[11px] text-left font-[inherit] text-cream [touch-action:manipulation]', who === i ? 'border-[rgba(255,91,123,0.5)]' : 'border-white/[0.08]')}>
              <Radio on={who === i} />
              <span className="flex flex-col gap-[2px]"><span className="text-[14px] font-semibold">{t}</span><span className="text-[12.5px] text-label">{d}</span></span>
            </button>
          ))}
          {who === 1 && (
            <div className="ob-pop grid grid-cols-2 gap-[10px]">
              <label className={lbl}>Brand<input className={fld} value={brand} onChange={(e) => setBrand(e.target.value)} /></label>
              <label className={lbl}>Deal<input className={fld} value={deal} onChange={(e) => setDeal(e.target.value)} /></label>
            </div>
          )}
        </div>
        {err && <span role="alert" className="text-[13px] text-amber-soft">{err}</span>}
        <div className="flex justify-end gap-[10px] pt-1">
          <button type="button" onClick={onClose} className={ghost}>Cancel</button>
          <button type="button" onClick={() => { void save() }} disabled={busy} className="btn-board-light min-h-11 disabled:opacity-50">{busy ? 'Adding…' : 'Add and use it'}</button>
        </div>
      </div>
    </>
  )
}

const factOf = (p: ProductEntityRecord, field: string): string =>
  ((p.knowledge ?? []).filter((f) => f.field === field).map((f) => f.value).join(' · '))

/** "Edit what Twin knows" for one of her products. */
export function EditKnowsDrawer({ product, onClose, onSaved }: {
  product: ProductEntityRecord
  onClose: () => void
  onSaved: (p: ProductEntityRecord) => void
}) {
  const [what, setWhat] = useState(product.creatorSummary ?? '')
  const [size, setSize] = useState(factOf(product, 'plan'))
  const [price, setPrice] = useState(product.offer ?? '')
  const [use, setUse] = useState(factOf(product, 'use_case'))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  // Facts Twin already holds, with where each came from.
  const facts = (product.knowledge ?? []).filter((f) => !['plan', 'use_case', 'name'].includes(f.field)).slice(0, 8)

  const save = async () => {
    setBusy(true); setErr(null)
    try {
      let out: ProductEntityRecord | null = await updateEntityPresentation(product.id, {
        creatorSummary: what.trim() || null, offer: price.trim() || null,
      })
      if (size.trim() !== factOf(product, 'plan')) out = (await saveProductDetail(product.id, 'plan', size)) ?? out
      if (use.trim() !== factOf(product, 'use_case')) out = (await saveProductDetail(product.id, 'use_case', use)) ?? out
      onSaved(out ?? product)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That could not be saved.')
      setBusy(false)
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-[70] bg-[rgba(5,5,8,0.55)]" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Edit what Twin knows"
        className="fixed z-[71] flex flex-col gap-4 overflow-auto border-white/10 bg-drawer p-6 max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[90dvh] max-md:rounded-t-[20px] max-md:border-t max-md:pb-[calc(env(safe-area-inset-bottom)+24px)] md:bottom-0 md:right-0 md:top-0 md:w-[470px] md:max-w-full md:border-l"
      >
        <div className="flex items-center gap-3">
          <span className="h-10 w-10 shrink-0 rounded-[11px] bg-[linear-gradient(150deg,#3A2A22,#160E0C)]" aria-hidden="true" />
          <span className="flex min-w-0 flex-grow flex-col">
            <span className="text-[12px] font-bold tracking-[.1em] text-label">EDIT WHAT TWIN KNOWS</span>
            <span className="truncate text-[17px] font-bold">{(product.name ?? '').trim() || 'Not named yet'}</span>
          </span>
          <button type="button" onClick={onClose} className="min-h-11 border-0 bg-transparent font-[inherit] text-[13.5px] text-label">Close</button>
        </div>
        <label className={lbl}>What it is<input className={fld} value={what} onChange={(e) => setWhat(e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-[10px]">
          <label className={lbl}>Size<input className={fld} value={size} onChange={(e) => setSize(e.target.value)} /></label>
          <label className={lbl}>Price<input className={fld} value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        </div>
        <label className={lbl}>How people use it<input className={fld} value={use} onChange={(e) => setUse(e.target.value)} /></label>
        {facts.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-bold tracking-[.12em] text-label">SAVED FACTS</span>
            {facts.map((f, i) => (
              <div key={`${f.field}-${i}`} className="flex flex-col gap-[1px] border-b border-white/5 py-[9px]">
                <span className="text-[14px]">{f.value}</span>
                <span className="text-[12px] text-label">{f.source === 'user_confirmed' ? 'You told Twin' : f.trust === 'usable' ? 'From your product page' : 'From your product page, not confirmed'}</span>
              </div>
            ))}
          </div>
        )}
        {err && <span role="alert" className="text-[13px] text-amber-soft">{err}</span>}
        <div className="mt-auto flex justify-end gap-[10px] pt-2">
          <button type="button" onClick={onClose} className={ghost}>Cancel</button>
          <button type="button" onClick={() => { void save() }} disabled={busy} className="btn-board-light min-h-11 disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </aside>
    </>
  )
}
