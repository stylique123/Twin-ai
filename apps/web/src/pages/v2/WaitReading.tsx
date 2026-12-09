// Wait 1 · Reading (Create board, design-preview strip "Wait 1 · Reading").
//
// ⚖️ PROGRESS STAYS REAL. This screen draws what V2Building already knows: the
// percent it computes and the label of the reading step it is on. It owns no
// timer that moves anything. The board's per-mode result lines ("Found 6
// things Twin can say", "Found 2 stories") are left out: the app has no data
// for them yet.
import { useState } from 'react'
import { Check } from 'lucide-react'
import { LogoMark } from '../../components/Logo'
import '../../styles/wait.css'

// The ring is the real percent drawn as a stroke length, not a spinner.
export function WaitRing({ pct, small = false }: { pct: number; small?: boolean }) {
  const r = 60
  const len = 2 * Math.PI * r
  return (
    <div className={`wt-ring ${small ? 'wt-ring--sm' : ''}`} aria-hidden="true">
      <div className="wt-ring-glow" />
      <svg viewBox="0 0 130 130">
        <defs><linearGradient id={small ? 'wt-ring-s' : 'wt-ring-l'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFB347" /><stop offset="0.5" stopColor="#FF5B7B" /><stop offset="1" stopColor="#65E5D8" /></linearGradient></defs>
        <circle cx="65" cy="65" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
        <circle cx="65" cy="65" r={r} fill="none" stroke={`url(#${small ? 'wt-ring-s' : 'wt-ring-l'})`} strokeWidth="3" strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * len} ${len}`} style={{ transition: 'stroke-dasharray .2s ease-out' }} />
      </svg>
      <span className="wt-ring-mid">
        <LogoMark size={small ? 26 : 44} />
        <span className="wt-pct">{pct}%</span>
      </span>
    </div>
  )
}

export function WaitStep({ label, state, result }: { label: string; state: 'done' | 'run' | 'wait'; result?: string }) {
  return (
    <li className="wt-step">
      <span className={`wt-ic wt-ic--${state}`}>
        {state === 'done' ? <Check className="h-[14px] w-[14px] text-ink" /> : state === 'run' ? <span className="wt-spin" /> : '·'}
      </span>
      <span className="wt-step-text">
        <span className={`wt-step-t ${state === 'wait' ? 'text-label' : 'text-cream'}`}>{label}</span>
        {state === 'run' && <span className="wt-step-r text-label">Working…</span>}
        {state === 'done' && <span className="wt-step-r text-teal-soft">{result ?? 'Done'}</span>}
      </span>
    </li>
  )
}

export default function WaitReading({ pct, step, slow, onBack }: {
  /** The percent V2Building already computes. */
  pct: number
  /** The label of the reading step V2Building is on. */
  step: string
  /** V2Building's own "taking longer" flag (90 s). */
  slow: boolean
  /** Leaves the wait (V2Building's Cancel). */
  onBack: () => void
}) {
  // "Keep waiting" only hides the notice; it changes nothing about the work.
  const [keepWaiting, setKeepWaiting] = useState(false)
  return (
    <section className="wt-screen wt-read" data-testid="wait-reading">
      <div className="flex flex-col items-center gap-[18px]">
        <WaitRing pct={pct} />
        <h1 className="wt-now"><span className="wt-dots" aria-hidden="true"><span /><span /><span /></span>{step}</h1>
      </div>
      <div className="wt-bar" aria-hidden="true"><div style={{ width: `${pct}%` }} /></div>
      <div className="wt-card">
        <ul role="status" aria-live="polite" className="wt-steps">
          <WaitStep label={step} state="run" />
        </ul>
      </div>
      {slow && !keepWaiting && (
        <div className="wt-slow w-full max-w-[460px]">
          <span className="wt-slow-t">This is taking longer than usual.</span>
          <button type="button" onClick={() => setKeepWaiting(true)} className="wt-btn wt-btn--light text-ink">Keep waiting</button>
          <button type="button" onClick={onBack} className="wt-btn wt-btn--ghost">Go back</button>
        </div>
      )}
      <div className="flex flex-col items-center gap-2">
        <button type="button" onClick={onBack} className="wt-btn wt-btn--text">← Back</button>
      </div>
    </section>
  )
}
