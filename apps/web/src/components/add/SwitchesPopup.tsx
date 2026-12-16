// "What Twin can use": switch off what she doesn't want Twin to use for this
// product. Her own facts and her "never say" lines are not here on purpose.
import { useEffect, useState } from 'react'
import { Sheet, Switch } from './Sheet'
import { SWITCHES, loadHidden, saveHidden } from '../../lib/productAdd'

export function SwitchesPopup({ productId, onClose }: { productId: string; onClose: () => void }) {
  const [hidden, setHidden] = useState<string[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { void loadHidden(productId).then(setHidden) }, [productId])
  const flip = async (field: string, use: boolean) => {
    const next = use ? (hidden ?? []).filter((f) => f !== field) : [...new Set([...(hidden ?? []), field])]
    setHidden(next); setErr(null)
    try { await saveHidden(productId, next) } catch (e) { setErr(e instanceof Error ? e.message : 'That could not be saved.'); setHidden(hidden) }
  }
  return (
    <Sheet z={80} title="What Twin can use" sub="Switch off anything you don't want in your videos for this product." onClose={onClose}>
      {SWITCHES.map((s) => (
        <div key={s.field} className="flex items-center gap-3 border-b border-white/5 py-[10px]">
          <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
            <span className="text-[14.5px] font-semibold">{s.title}</span>
            <span className="text-[12.5px] text-label">{s.line}</span>
          </span>
          <Switch on={!(hidden ?? []).includes(s.field)} label={`Use ${s.title}`} onChange={(v) => void flip(s.field, v)} />
        </div>
      ))}
      {err && <span role="alert" className="text-[13px] text-amber-soft">{err}</span>}
      <div className="flex justify-end pt-1"><button type="button" onClick={onClose} className="btn-board-light min-h-11">Done</button></div>
    </Sheet>
  )
}
