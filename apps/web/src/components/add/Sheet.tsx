// One pop-up frame for every step of adding a brand or product: a bottom sheet
// on a phone, a centred dialog on a laptop. Each step is its own pop-up, so
// nothing is bundled into a wizard (owner, 15 Dec).
import { useEffect, type ReactNode } from 'react'

export const fld = 'ob-inp min-h-11 w-full min-w-0 rounded-[12px] border border-white/10 bg-row px-[14px] py-[11px] font-[inherit] text-[16px] text-cream outline-none placeholder:text-stone-dim md:text-[15px]'
export const lbl = 'flex flex-col gap-[6px] text-[12.5px] text-label'
export const ghost = 'min-h-11 rounded-[12px] border border-white/[0.12] bg-transparent px-4 py-[11px] font-[inherit] text-[14px] font-semibold text-sand-soft [touch-action:manipulation]'

export function Sheet({ title, sub, onClose, children, z = 60 }: {
  title: string; sub?: string; onClose: () => void; children: ReactNode; z?: number
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <>
      <div className="fixed inset-0 bg-[rgba(5,5,8,0.6)]" style={{ zIndex: z }} onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={title} style={{ zIndex: z + 1 }}
        className="ob-pop fixed flex flex-col gap-[14px] overflow-auto border border-white/[0.12] bg-dialog p-6 shadow-[0_40px_90px_-20px_rgba(0,0,0,0.95)] max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[92dvh] max-md:rounded-t-[20px] max-md:pb-[calc(env(safe-area-inset-bottom)+24px)] md:left-1/2 md:top-[8vh] md:max-h-[84vh] md:w-[520px] md:max-w-[calc(100vw-32px)] md:-translate-x-1/2 md:rounded-[20px]">
        <div className="flex items-start justify-between gap-[10px]">
          <span className="flex flex-col gap-1">
            <span className="text-[18px] font-bold">{title}</span>
            {sub && <span className="text-[13.5px] text-label">{sub}</span>}
          </span>
          <button type="button" onClick={onClose} className="min-h-11 border-0 bg-transparent font-[inherit] text-[13.5px] text-label">Close</button>
        </div>
        {children}
      </div>
    </>
  )
}

/** A row that opens its own pop-up ("Options and prices", "What Twin can use"). */
export function DoorRow({ title, line, onClick }: { title: string; line: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="flex min-h-11 items-center gap-3 rounded-[12px] border border-white/[0.08] bg-row px-[14px] py-[11px] text-left font-[inherit] text-cream [touch-action:manipulation]">
      <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
        <span className="text-[14px] font-semibold">{title}</span>
        <span className="truncate text-[12.5px] text-label">{line}</span>
      </span>
      <span className="text-stone" aria-hidden="true">›</span>
    </button>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={'relative h-[26px] w-[44px] shrink-0 rounded-full border-0 transition-colors ' + (on ? 'bg-teal' : 'bg-white/20')}>
      <span className={'absolute top-[3px] h-5 w-5 rounded-full bg-ink transition-all ' + (on ? 'left-[21px]' : 'left-[3px]')} />
    </button>
  )
}
