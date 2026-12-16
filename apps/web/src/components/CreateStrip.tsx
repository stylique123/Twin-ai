// The 5-step strip on every Create screen (owner, 16 Dec 2026):
// Start · Goal · Questions · Angle · Write.
import { cn } from '../lib/cn'

export const CREATE_STEPS = ['Start', 'Goal', 'Questions', 'Angle', 'Write'] as const
export type CreateStep = 1 | 2 | 3 | 4 | 5

export function CreateStrip({ step }: { step: CreateStep }) {
  return (
    <ol aria-label={`Step ${step} of 5: ${CREATE_STEPS[step - 1]}`} data-testid="create-strip" className="m-0 flex list-none items-center gap-1 p-0">
      {CREATE_STEPS.map((name, i) => {
        const n = i + 1
        const state = n < step ? 'done' : n === step ? 'now' : 'next'
        return (
          <li key={name} aria-current={state === 'now' ? 'step' : undefined} data-state={state} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className={cn('block h-1 rounded-full', state === 'next' ? 'bg-white/[0.12]' : state === 'now' ? 'bg-[linear-gradient(90deg,#FFB347,#FF5B7B)]' : 'bg-cream/70')} />
            <span className={cn('truncate text-[11.5px] font-semibold', state === 'now' ? 'text-cream' : 'text-label')}>{name}</span>
          </li>
        )
      })}
    </ol>
  )
}
