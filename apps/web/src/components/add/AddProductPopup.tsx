// "Add a product": the ONE add-product pop-up, used on the Brands & products page
// and on Create. Link first: paste it and Twin reads the page for the options, sizes,
// sets and a price for each. Everything it finds is shown for her to check; she can
// switch fields off. Options and switches are their own pop-ups, not part of this one.
//
// ⚠️ REAL WRITES ONLY. `claimProductEntity` is the one door into product_entities from a
// creator's answer; the page read is the worker's `extract_product` job, which writes
// only what the shop's own data and the page say (never a model's guess at a price).
import { useState } from 'react'
import { claimProductEntity, listBrandVoices, setProductBrand, requestProductExtraction, uploadProductImage, updateEntityPresentation, type ProductEntityRecord } from '../../lib/api'
import { looksLikeLink, normalizeLink, type EntityRelationship, type EntityType } from '@twinai/shared'
import { loadVariants, waitForPageRead, type BrandTie } from '../../lib/productAdd'
import { cn } from '../../lib/cn'
import { Sheet, DoorRow, fld, lbl, ghost } from './Sheet'
import { OptionsPopup } from './OptionsPopup'
import { SwitchesPopup } from './SwitchesPopup'

type Whose = 'own' | 'affiliate' | 'sponsored'
const WHOSE: Array<[Whose, string, string]> = [
  ['own', 'Mine. I make or sell it.', 'Twin talks about it as yours.'],
  ['affiliate', 'I promote it (affiliate).', 'Twin adds the disclosure line.'],
  ['sponsored', 'A brand pays me for it.', 'Twin adds #ad.'],
]
const KINDS: Array<[EntityType, string]> = [
  ['PHYSICAL_PRODUCT', 'Something physical'], ['SERVICE', 'A service'], ['DIGITAL_PRODUCT', 'A digital product'],
  ['COURSE', 'A course'], ['SAAS', 'Software or an app'], ['OTHER', 'Something else'],
]

export function AddProductPopup({ ownerId, brands, brandTies, brandId, whose: whoseIn, prefillUrl, initialName, initialLine, onClose, onAdded }: {
  ownerId: string | null
  brands: Array<{ id: string; name: string; website?: string | null }>
  brandTies?: Record<string, BrandTie>
  /** Open already filed under this brand. */
  brandId?: string | null
  /** The door she came in by: a brand's tie decides whose it is. */
  whose?: Whose
  prefillUrl?: string
  /** A suggestion she is claiming: what Twin saw, editable. */
  initialName?: string
  initialLine?: string
  onClose: () => void
  onAdded: (p: ProductEntityRecord) => void
}) {
  const startBrand = brandId ?? null
  const [link, setLink] = useState(prefillUrl ?? '')
  const [name, setName] = useState(initialName ?? '')
  const [line, setLine] = useState(initialLine ?? '')
  const [price, setPrice] = useState('')
  const [whose, setWhose] = useState<Whose>(whoseIn ?? (startBrand ? (brandTies?.[startBrand] ?? 'own') : 'own'))
  const [brand, setBrand] = useState<string | null>(startBrand)
  const [kind, setKind] = useState<EntityType>('PHYSICAL_PRODUCT')
  const [photos, setPhotos] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [saved, setSaved] = useState<ProductEntityRecord | null>(null)
  const [read, setRead] = useState<'reading' | 'read' | 'failed' | 'waiting' | null>(null)
  const [found, setFound] = useState(0)
  const [door, setDoor] = useState<'options' | 'switches' | null>(null)

  const pickBrand = (id: string | null) => {
    setBrand(id)
    if (id && brandTies?.[id]) setWhose(brandTies[id])
  }
  const addPhotos = async (files: FileList | null) => {
    if (!files) return
    setErr(null)
    try {
      for (const f of Array.from(files).slice(0, 4 - photos.length)) {
        const dataUrl = await new Promise<string>((ok, no) => {
          const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('That photo could not be read.')); r.readAsDataURL(f)
        })
        const path = await uploadProductImage(dataUrl)
        setPhotos((p) => [...p, path])
      }
    } catch (e) { setErr(e instanceof Error ? e.message : 'That photo could not be added.') }
  }

  const save = async () => {
    const url = link.trim() ? normalizeLink(link.trim()) : ''
    if (url && !looksLikeLink(link.trim())) { setErr('That link does not look like a web address. Try yourshop.com/product.'); return }
    if (!name.trim() && !url && photos.length === 0) { setErr('Add a link, a photo or a name first.'); return }
    if (!ownerId) { setErr('Please sign in again before adding a product.'); return }
    setBusy(true); setErr(null)
    try {
      let voiceId: string | null = null
      if (whose === 'own') {
        voiceId = (await listBrandVoices())[0]?.id ?? null
        if (!voiceId) { setErr('We could not find your brand voice, so this cannot be saved as yours yet.'); setBusy(false); return }
      }
      const relationship: EntityRelationship = whose === 'own' ? (kind === 'SERVICE' ? 'OWN_SERVICE' : 'OWN_PRODUCT') : whose === 'sponsored' ? 'SPONSOR' : 'AFFILIATE'
      const rec = await claimProductEntity(ownerId, voiceId, {
        relationship, personalUse: 'NOT_CONFIRMED', type: kind,
        name: name.trim(), creatorSummary: line.trim() || null, offer: price.trim() || null,
        productUrl: url || null,
      })
      if (!rec) { setErr('That product could not be saved. Please try again.'); setBusy(false); return }
      let out = rec
      if (photos.length > 0) {
        // Same attach the Library always did: the photos are evidence about the thing.
        try {
          const stored = await updateEntityPresentation(rec.id, {
            evidence: { form: 'images', linkRole: 'knowledge', url: null, capturedAt: new Date().toISOString(),
              sections: photos.map((imagePath, order) => ({ order, label: '', imagePath })) },
          })
          if (stored) out = stored
        } catch { setErr('Added, but the photos could not be attached. Open the product and add them again.') }
      }
      if (brand) { try { await setProductBrand(rec.id, brand); out = { ...rec, brandId: brand } } catch { /* stays unfiled, never unsaved */ } }
      setSaved(out)
      const brandSite = brands.find((b) => b.id === brand)?.website ?? ''
      const readUrl = url || (brandSite ? normalizeLink(brandSite) : '')
      if (readUrl || photos.length > 0) {
        setRead('reading')
        try {
          await requestProductExtraction(out.id, readUrl, photos)
          const r = await waitForPageRead(out.id)
          setRead(r); setFound((await loadVariants(out.id)).length)
        } catch { setRead('failed') }
      } else onAdded(out)
      setBusy(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That product could not be saved.'); setBusy(false)
    }
  }

  if (saved) {
    return (
      <>
        <Sheet title={read === 'reading' ? 'Twin is reading the link' : 'Added'} sub={(saved.name ?? name).trim() || 'Your product'} onClose={() => onAdded(saved)}>
          {read === 'reading' && <span className="text-[14px] text-label" role="status">Looking for options, sizes, sets and a price for each. This can take a minute. You can close this and it keeps going.</span>}
          {read === 'read' && <span className="text-[14px] text-sand" role="status">{found > 0 ? `Twin found ${found} option${found === 1 ? '' : 's'} with prices. Check them.` : 'Twin read the page. No separate options or prices came up; you can add them yourself.'}</span>}
          {(read === 'failed' || read === 'waiting') && <span className="text-[14px] text-amber-soft" role="status">{read === 'failed' ? 'Twin could not read that page. Nothing was guessed.' : 'Still reading. Check back in a minute.'} You can add the options yourself.</span>}
          {read !== 'reading' && <DoorRow title="Options and prices" line={found > 0 ? `${found} found. Check each price.` : 'Sizes, sets and a price for each'} onClick={() => setDoor('options')} />}
          {read !== 'reading' && <DoorRow title="What Twin can use" line="Switch off what you don’t want in your videos" onClick={() => setDoor('switches')} />}
          <div className="flex justify-end pt-1"><button type="button" onClick={() => onAdded(saved)} className="btn-board-light min-h-11">{read === 'reading' ? 'Keep going in the background' : 'Done'}</button></div>
        </Sheet>
        {door === 'options' && ownerId && <OptionsPopup productId={saved.id} ownerId={ownerId} onClose={() => { setDoor(null); void loadVariants(saved.id).then((v) => setFound(v.length)) }} />}
        {door === 'switches' && <SwitchesPopup productId={saved.id} onClose={() => setDoor(null)} />}
      </>
    )
  }

  return (
    <Sheet title="Add a product" sub="Paste the link and Twin reads it. You check what it found." onClose={onClose}>
      <label className={lbl}>Product link<input className={fld} value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="yourshop.com/product" autoFocus /></label>
      <label className={lbl}>Name<input className={fld} value={name} onChange={(e) => setName(e.target.value)} placeholder="Twin fills this from the link if you leave it" /></label>
      <label className={lbl}>What it is, in one line<input className={fld} value={line} onChange={(e) => setLine(e.target.value)} /></label>
      <label className={lbl}>Price (optional)<input className={fld} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Twin takes each option’s price from the page" /></label>
      <div className="flex flex-col gap-2">
        <span className="text-[12.5px] text-label">What is it?</span>
        <div className="flex flex-wrap gap-2">
          {KINDS.map(([id, t]) => (
            <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}
              className={cn('min-h-11 rounded-full border px-[14px] font-[inherit] text-[13.5px] text-cream [touch-action:manipulation]', kind === id ? 'border-[rgba(255,91,123,0.5)] bg-row' : 'border-white/[0.12] bg-transparent')}>{t}</button>
          ))}
        </div>
      </div>
      {brands.length > 0 && (
        <label className={lbl}>Which brand is it under?
          <select className={fld} value={brand ?? ''} onChange={(e) => pickBrand(e.target.value || null)}>
            <option value="">No brand, on its own</option>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      )}
      <div role="radiogroup" aria-label="Whose is it?" className="flex flex-col gap-2">
        {WHOSE.map(([id, t, d]) => (
          <button key={id} type="button" role="radio" aria-checked={whose === id} onClick={() => setWhose(id)}
            className={cn('flex min-h-11 flex-col items-start gap-[2px] rounded-[12px] border bg-row px-[14px] py-[10px] text-left font-[inherit] text-cream [touch-action:manipulation]', whose === id ? 'border-[rgba(255,91,123,0.5)]' : 'border-white/[0.08]')}>
            <span className="text-[14px] font-semibold">{t}</span><span className="text-[12.5px] text-label">{d}</span>
          </button>
        ))}
      </div>
      <label className={lbl}>Photos (optional, up to 4)
        <input type="file" accept="image/*" multiple disabled={photos.length >= 4} onChange={(e) => { void addPhotos(e.target.files) }} className="text-[13px] text-sand" />
        {photos.length > 0 && <span className="text-[12.5px] text-teal">{photos.length} added</span>}
      </label>
      {err && <span role="alert" className="text-[13px] text-amber-soft">{err}</span>}
      <div className="flex justify-end gap-[10px] pt-1">
        <button type="button" onClick={onClose} className={ghost}>Cancel</button>
        <button type="button" onClick={() => { void save() }} disabled={busy} className="btn-board-light min-h-11 disabled:opacity-50">{busy ? 'Adding…' : link.trim() ? 'Add and read the link' : 'Add'}</button>
      </div>
    </Sheet>
  )
}
