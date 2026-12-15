// A video she liked that Twin will not use, and what to paste instead.
// Design: phone canvas 3.13–3.20, laptop/iPad canvas row "A video you liked
// that Twin cannot use". Copy: REFERENCE_REFUSAL_TEXT (script/referenceGate.ts).
// Replaces the old "use it anyway" talking-head and low-speech warnings.
import { X, Check } from 'lucide-react'
import { REFERENCE_REFUSAL_TEXT, refusalChip, type ReferenceRefusal } from '@twinai/shared'
import { cn } from '../lib/cn'

const tap = 'min-h-12 [touch-action:manipulation]'

export function ReferenceRefused({
  reason, url, durationSec, onPasteAnother, onPickFromNiche,
}: {
  reason: ReferenceRefusal
  url: string
  durationSec?: number | null
  /** "Paste another link" (or "Try again" for our-side failures). */
  onPasteAnother: () => void
  onPickFromNiche: () => void
}) {
  const t = REFERENCE_REFUSAL_TEXT[reason]
  const shortUrl = url.replace(/^https?:\/\/(www\.)?/, '')
  return (
    <div className="flex flex-col md:min-h-[60vh] md:justify-center" data-testid="reference-refused" data-reason={reason}>
      <div className="ob-pop flex items-center gap-3 rounded-[18px] border border-white/12 bg-white/[0.05] px-[14px] py-3">
        <span className="grid h-14 w-10 shrink-0 place-items-center rounded-[10px] border border-white/12 bg-gradient-to-b from-[#24222B] to-[#15141A]">
          <X className="h-[18px] w-[18px] text-coral" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-[14px] text-sand-soft">{shortUrl}</span>
          <span className="w-fit rounded-full bg-coral/15 px-[10px] py-[3px] text-[12.5px] font-bold text-[#FF8DA4]" data-testid="reference-refused-chip">
            {refusalChip(reason, durationSec)}
          </span>
        </div>
      </div>

      <h1 className="m-0 mt-7 text-[28px] font-extrabold leading-[1.12] tracking-[-0.03em] md:text-[40px]">{t.title}</h1>
      <p className="m-0 mt-[10px] text-[16px] leading-[1.5] text-sand-soft md:text-[17px]">{t.why}</p>

      <div className="ob-pop mt-[22px] flex flex-col gap-[10px] rounded-[24px] border border-teal/25 bg-teal/[0.06] p-4">
        <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-teal">Paste this instead</span>
        {t.instead.map((line) => (
          <span key={line} className="flex items-start gap-[10px] text-[15px] leading-[1.4]">
            <Check className="mt-[2px] h-4 w-4 shrink-0 text-teal" aria-hidden="true" />{line}
          </span>
        ))}
      </div>

      <div className="mt-8 flex flex-col gap-1 md:flex-row md:items-center md:gap-3">
        <button type="button" onClick={onPasteAnother}
          className={cn(tap, 'ob-cta ob-gbtn rounded-[18px] border-0 px-8 py-4 font-[inherit] text-[17px] font-bold text-ink')}>
          {t.cta}
        </button>
        <button type="button" onClick={onPickFromNiche}
          className={cn(tap, 'rounded-[18px] border-0 bg-transparent px-6 font-[inherit] text-[15px] font-semibold text-cream md:border md:border-solid md:border-white/20')}>
          Pick one from your niche instead
        </button>
        <span className="mt-1 text-center text-[13px] text-stone md:ml-auto md:mt-0">Nothing was charged.</span>
      </div>
    </div>
  )
}
