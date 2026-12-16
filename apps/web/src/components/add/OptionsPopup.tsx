// "Options and prices": every size, set or SKU Twin read off the page with its own
// price. She can fix a row, switch it off, remove it or add one. A row she touches
// is hers: a later page read never overwrites it.
import { useEffect, useState } from 'react'
import { Sheet, Switch, fld, ghost } from './Sheet'
import { loadVariants, setVariantEnabled, saveVariantText, addVariant, deleteVariant, type VariantRow } from '../../lib/productAdd'

export function OptionsPopup({ productId, ownerId, onClose }: { productId: string; ownerId: string; onClose: () => void }) {
  const [rows, setRows] = useState<VariantRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [price, setPrice] = useState('')
  const reload = async () => setRows(await loadVariants(productId))
  useEffect(() => { void reload() }, [productId]) // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (f: () => Promise<void>) => {
    setErr(null)
    try { await f(); await reload() } catch (e) { setErr(e instanceof Error ? e.message : 'That could not be saved.') }
  }
  return (
    <Sheet z={80} title="Options and prices" sub="Each option with its own price. Twin names an option only with the price listed here." onClose={onClose}>
      {rows === null && <span className="text-[14px] text-label">Loading…</span>}
      {rows !== null && rows.length === 0 && (
        <span className="text-[14px] text-label">Nothing here yet. Twin only lists what your page shows or what you add. Add one below.</span>
      )}
      {(rows ?? []).map((r) => (
        <div key={r.id} className="flex items-center gap-2" data-testid={`variant-${r.id}`}>
          <input className={fld} aria-label="Option" defaultValue={r.label}
            onBlur={(e) => { if (e.target.value !== r.label) void run(() => saveVariantText(r.id, e.target.value, r.priceText)) }} />
          <input className={fld + ' !w-[110px]'} aria-label="Price" defaultValue={r.priceText} placeholder="No price"
            onBlur={(e) => { if (e.target.value !== r.priceText) void run(() => saveVariantText(r.id, r.label, e.target.value)) }} />
          <Switch on={r.enabled} label={`Use ${r.label}`} onChange={(v) => void run(() => setVariantEnabled(r.id, v))} />
          <button type="button" aria-label={`Remove ${r.label}`} onClick={() => void run(() => deleteVariant(r.id))}
            className="min-h-11 border-0 bg-transparent px-1 font-[inherit] text-[16px] text-label">×</button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <input className={fld} aria-label="New option" placeholder="Add an option, e.g. 16 oz" value={label} onChange={(e) => setLabel(e.target.value)} />
        <input className={fld + ' !w-[110px]'} aria-label="New price" placeholder="Price" value={price} onChange={(e) => setPrice(e.target.value)} />
        <button type="button" className={ghost} disabled={label.trim() === ''}
          onClick={() => void run(async () => { await addVariant(productId, ownerId, label, price, (rows ?? []).length); setLabel(''); setPrice('') })}>Add</button>
      </div>
      {err && <span role="alert" className="text-[13px] text-amber-soft">{err}</span>}
      <div className="flex justify-end pt-1"><button type="button" onClick={onClose} className="btn-board-light min-h-11">Done</button></div>
    </Sheet>
  )
}
