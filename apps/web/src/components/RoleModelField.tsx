import { ROLE_MODEL_PLACEHOLDER } from '@twinai/shared'
import { cn } from '../lib/cn'

/**
 * ONE input for "a creator you want to be like", shared by onboarding (Ask, #1538)
 * and the My Twin card in Settings, so the two never drift (owner rule: reuse the
 * onboarding step, don't duplicate it). Hint text: ROLE_MODEL_HINT.
 */
export function RoleModelField({ value, onChange, n = 1, className, onEnter, autoFocus }: {
  value: string
  onChange: (v: string) => void
  n?: number
  className?: string
  onEnter?: () => void
  autoFocus?: boolean
}) {
  return (
    <input
      className={cn('ob-fld', className)}
      type="text"
      inputMode="url"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      aria-label={`Creator you want to be like ${n}`}
      maxLength={80}
      value={value}
      placeholder={ROLE_MODEL_PLACEHOLDER}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value.slice(0, 80))}
      onKeyDown={(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter() } }}
    />
  )
}
