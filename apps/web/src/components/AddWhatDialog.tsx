// "What are you adding?" — the one Add on the laptop "Brands & products" page
// (canvas frame D18). Three doors, each opening the library's own form:
// her brand, something she sells, or a brand she works with.
import { useEffect } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { ProductKindIcon } from './ProductKindIcon'
import type { ProductKind } from '../lib/productKind'

export type AddWhat = 'brand' | 'own' | 'promote'

const CHOICES: Array<{ id: AddWhat; kind: ProductKind; title: string; line: string }> = [
  { id: 'brand', kind: 'brand', title: 'Your brand', line: 'The business behind your videos. Add its products after.' },
  { id: 'own', kind: 'product', title: 'A product or service', line: 'Something you sell. Inside your brand or on its own.' },
  { id: 'promote', kind: 'sponsor', title: 'A brand you work with', line: 'Affiliate or sponsored. Twin adds the disclosure.' },
]

export function AddWhatDialog({ onPick, onClose }: { onPick: (w: AddWhat) => void; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(7,7,10,0.72)] p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="add-what-title"
        className="pl-pop flex w-full max-w-[560px] flex-col rounded-[28px] border border-white/[0.14] bg-[#17171D] px-[26px] pb-[26px] pt-6 shadow-[0_40px_80px_rgba(0,0,0,0.5)]">
        <div className="flex items-start gap-3">
          <div className="flex flex-1 flex-col gap-[5px]">
            <h2 id="add-what-title" className="m-0 text-[24px] font-extrabold tracking-[-0.02em]">What are you adding?</h2>
            <p className="m-0 text-[14.5px] leading-[1.45] text-sand">Your brand, what you sell, or a brand you work with.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose}
            className="pl-tap grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/[0.12] bg-[#13131A] text-cream"><X size={18} /></button>
        </div>
        <div className="mt-5 flex flex-col gap-[10px]">
          {CHOICES.map((c) => (
            <button key={c.id} type="button" onClick={() => onPick(c.id)}
              className="pl-tap flex items-center gap-[14px] rounded-[20px] border border-white/[0.12] bg-[#13131A] p-4 text-left hover:border-white/25">
              <ProductKindIcon kind={c.kind} size="md" />
              <span className="flex flex-1 flex-col gap-1">
                <span className="text-[17px] font-bold text-cream">{c.title}</span>
                <span className="text-[14px] leading-[1.4] text-sand">{c.line}</span>
              </span>
              <ChevronRight size={20} className="shrink-0 text-stone" aria-hidden="true" />
            </button>
          ))}
        </div>
        <p className="m-0 mt-4 text-center text-[13.5px] text-stone">Twin only talks about these when you pick one for a video.</p>
      </section>
    </div>
  )
}
