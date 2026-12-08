// One numbered section of My Twin (/brain), in the My Twin board's style.
// Phone (MTwin board): a small number beside the title, and one line under it
// whose second half says how Twin uses it. Wider (MyTwin board): a numbered
// tile, the title and line, and a "How Twin uses it" note on the right.
import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

export type SectionTone = 'about' | 'around'

export function MyTwinSection({
  id, n, tone, title, mobileTitle, sub, mobileSub, uses, gap = 'md:gap-4', className, children, testId,
}: {
  id: string; n: number; tone: SectionTone; title: string; mobileTitle?: string
  sub: ReactNode; mobileSub: [ReactNode, ReactNode]; uses?: ReactNode
  gap?: string; className?: string; children: ReactNode; testId?: string
}) {
  const accent = tone === 'about' ? 'text-teal-soft' : 'text-amber-soft'
  return (
    <section id={id} data-testid={testId} className={cn('flex scroll-mt-6 flex-col gap-3', gap, className)}>
      {/* Phone */}
      <div className="flex flex-col gap-1 md:hidden">
        <span className="flex items-center gap-[9px]">
          <b className={cn('text-[12px]', accent)}>{n}</b>
          <h2 className="m-0 text-[18px] font-bold tracking-[-0.015em]">{mobileTitle ?? title}</h2>
        </span>
        <span className="text-[12.5px] leading-[1.45] text-label">{mobileSub[0]} <span className="text-sand-muted">{mobileSub[1]}</span></span>
      </div>
      {/* iPad and desktop */}
      <div className="hidden items-start gap-[14px] md:flex md:flex-wrap lg:flex-nowrap">
        <span className={cn('flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] border border-white/[0.08] bg-white/[0.05] text-[13px] font-extrabold', accent)}>{n}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="m-0 text-[21px] font-bold tracking-[-0.02em]">{title}</h2>
          <span className="text-[13px] text-label">{sub}</span>
        </div>
        {uses && (
          <span className="max-w-[330px] shrink-0 rounded-[10px] border border-white/[0.07] bg-white/[0.03] px-[11px] py-[7px] text-[12px] leading-[1.4] text-sand-muted md:ml-11 lg:ml-0">
            <b className={cn('font-bold', accent)}>How Twin uses it · </b>{uses}
          </span>
        )}
      </div>
      {children}
    </section>
  )
}

/** A sideways-scrolling row on phone (the MTwin board's card rails); a grid from 768 up. */
export function RailGrid({ children, cols3 = true }: { children: ReactNode; cols3?: boolean }) {
  return (
    <div className={cn(
      '-mx-5 flex snap-x snap-mandatory scroll-pl-5 gap-[10px] overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
      'md:mx-0 md:grid md:snap-none md:gap-3 md:overflow-visible md:pb-0 md:grid-cols-2',
      cols3 && 'lg:grid-cols-3',
    )}>
      <span aria-hidden="true" className="w-[10px] shrink-0 md:hidden" />
      {children}
      <span aria-hidden="true" className="w-[10px] shrink-0 md:hidden" />
    </div>
  )
}
