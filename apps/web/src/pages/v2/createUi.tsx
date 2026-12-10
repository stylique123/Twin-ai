// CREATE, LAYOUT A "BOLD TILES" (owner's pick, 10 Dec 2026, 6:38 PM PKT).
//
// Handoff: /mnt/project-files/screens/create-redesign-handoff.md. Every piece
// the Create screens share lives here, so a later restyle changes this file and
// not the flow. Existing tokens only (tailwind.config.js); one gradient element
// per screen.
import { useEffect, type ReactNode } from 'react'
import { ChevronLeft, Check } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { Ingredient } from '../../lib/createFlowV1'

export const tap = 'min-h-11 [touch-action:manipulation] transition-transform active:scale-[.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral'
export const hairline = 'border border-white/[.12]'
export const eyebrow = 'text-[12px] font-semibold uppercase tracking-[.06em]'
export const titleCls = 'm-0 text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-cream md:text-[30px] lg:text-[44px]'

/** The page: 20px sides, centred column (560px), safe-area bottom. `aside` is the laptop's left column. */
export function CreatePage({ children, aside, testid, wide = false }: { children: ReactNode; aside?: ReactNode; testid?: string; wide?: boolean }) {
  return (
    <div className="relative min-h-[100dvh] bg-ink text-cream">
      <div className={cn('mx-auto flex w-full', wide ? 'max-w-[1180px]' : aside ? 'max-w-[560px] lg:max-w-[1180px]' : 'max-w-[560px]')}>
        {aside && (
          <aside className="hidden w-[360px] shrink-0 border-r border-white/[.12] px-8 pt-10 lg:block" data-testid="create-aside">{aside}</aside>
        )}
        <main className="relative flex min-w-0 flex-1 flex-col gap-6 px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-5 md:pt-7 lg:px-12 lg:pt-10" data-testid={testid}>
          {children}
        </main>
      </div>
    </div>
  )
}

/** Back button and the 3-part progress bar (steps 2 to 4). */
export function StepHeader({ step, onBack }: { step: 1 | 2 | 3; onBack: () => void }) {
  return (
    <div className="flex items-center gap-4">
      <button type="button" aria-label="Back" onClick={onBack}
        className={cn(tap, hairline, 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink3 p-0 text-cream')}>
        <ChevronLeft className="h-5 w-5" />
      </button>
      <div className="flex flex-1 gap-[6px]" role="progressbar" aria-label={`Step ${step} of 3`} aria-valuemin={1} aria-valuemax={3} aria-valuenow={step}>
        {[1, 2, 3].map((n) => <span key={n} className={cn('h-1 flex-1 rounded-full', n <= step ? 'bg-coral' : 'bg-white/[.12]')} />)}
      </div>
    </div>
  )
}

/** The one gradient button. Pinned to the bottom on a phone; inline from 768px. */
export function MainButton({ children, pinned = true, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { pinned?: boolean }) {
  const btn = (
    <button type="button" {...rest}
      className={cn(tap, 'btn-gradient flex h-[58px] w-full items-center justify-center gap-2 !rounded-[18px] border-0 !px-6 !py-0 font-[inherit] text-[17px] font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-40', rest.className)}>
      {children}
    </button>
  )
  if (!pinned) return btn
  return (
    <div className="sticky bottom-0 z-10 -mx-5 mt-auto bg-gradient-to-t from-ink via-ink to-ink/0 px-5 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-4 md:static md:mx-0 md:bg-none md:p-0">
      {btn}
    </div>
  )
}

export function QuietButton({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest}
      className={cn(tap, 'h-12 w-full rounded-[18px] border-0 bg-transparent font-[inherit] text-[15px] font-semibold text-cream disabled:opacity-40', rest.className)}>
      {children}
    </button>
  )
}

/** "1 video" inside the Write button. */
export const CostPill = () => <span className="rounded-full bg-ink px-[10px] py-[3px] text-[12.5px] font-semibold text-cream">1 video</span>

/** A bottom sheet on a phone, a centred dialog from 768px. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 md:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className={cn(hairline, 'flex max-h-[85dvh] w-full max-w-[560px] flex-col gap-4 overflow-y-auto rounded-t-[24px] bg-ink3 px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-5 md:rounded-[24px]')}>
        <div className="mx-auto h-1 w-10 rounded-full bg-white/20 md:hidden" />
        <h2 className="m-0 text-[20px] font-bold text-cream">{title}</h2>
        {children}
      </div>
    </div>
  )
}

const PARTS: ReadonlyArray<readonly [Ingredient, string]> = [['hook', 'Hook'], ['problem', 'Problem'], ['proof', 'Proof'], ['payoff', 'Payoff']]

/** Hook, Problem, Proof, Payoff: ticked when she has it, filled for the one this question fills, dashed when missing. */
export function PartsRow({ have, current }: { have: readonly Ingredient[]; current: Ingredient | null }) {
  return (
    <div className="flex flex-wrap gap-2" data-testid="script-parts" aria-label="Script parts">
      {PARTS.map(([id, label]) => {
        const on = id === current
        const got = !on && have.includes(id)
        return (
          <span key={id} data-part={id} data-state={on ? 'now' : got ? 'have' : 'missing'}
            className={cn('flex h-8 items-center gap-1 rounded-full px-3 text-[13px] font-semibold',
              on ? 'bg-cream text-ink' : got ? cn(hairline, 'text-cream') : 'border border-dashed border-white/30 text-sand')}>
            {got && <Check className="h-[14px] w-[14px] text-teal" aria-hidden />}{label}
          </span>
        )
      })}
    </div>
  )
}

/** The laptop's left column: what she has picked so far. */
export function SoFar({ rows, onChange, parts }: { rows: ReadonlyArray<readonly [string, string]>; onChange?: () => void; parts?: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <span className={cn(eyebrow, 'text-sand')}>Your video so far</span>
      {rows.filter(([, v]) => v).map(([k, v]) => (
        <div key={k} className="flex flex-col gap-1">
          <span className={cn(eyebrow, 'text-stone')}>{k}</span>
          <span className="break-words text-[15px] text-cream">{v}</span>
        </div>
      ))}
      {parts}
      {onChange && (
        <button type="button" onClick={onChange} className={cn(tap, 'w-fit border-0 bg-transparent p-0 font-[inherit] text-[15px] font-semibold text-coral')}>Change any of this</button>
      )}
    </div>
  )
}
