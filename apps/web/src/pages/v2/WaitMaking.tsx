// Wait 2 · Making (Create board, design-preview strip "Wait 2 · Making").
//
// ⚖️ PROGRESS STAYS REAL. The steps, the active index and the percent are the
// ones V2Building already keeps; this screen owns no timer that moves them.
// The board's practice-viewer panel, "Show me the draft" and per-step result
// lines are left out: the app has no data for them yet.
//
// ⚠️ THE BAR STOPS WHEN THE REQUEST IS GONE. While `rescuing`, the ring and the
// step list are hidden and the only claim is that we are checking.
import { useState, type ReactNode } from 'react'
import { WaitRing, WaitStep } from './WaitReading'
import '../../styles/wait.css'

export default function WaitMaking({ pct, steps, active, slow, rescuing, aim, echo, onCancel, aside }: {
  pct: number
  /** Step labels, in order, as V2Building names them. */
  steps: string[]
  /** V2Building's active step index. */
  active: number
  slow: boolean
  rescuing: boolean
  /** "Aiming for about …" line, or null. */
  aim: string | null
  /** What she told Twin, said back. */
  echo: ReactNode
  onCancel: () => void
  /** The right-hand panel (what Twin heard from her). */
  aside?: ReactNode
}) {
  const [keepWaiting, setKeepWaiting] = useState(false)
  const now = active < steps.length ? steps[active] : 'Done'
  return (
    <div className="wt-screen" data-testid="wait-making">
      <div className="wt-head">
        <div className={rescuing ? 'hidden' : ''}><WaitRing pct={pct} small /></div>
        <div className="wt-head-text">
          <h1 className="wt-now justify-center md:justify-start">
            {!rescuing && <span className="wt-dots" aria-hidden="true"><span /><span /><span /></span>}
            {rescuing ? 'Checking whether your script finished' : now}
          </h1>
          {!rescuing && aim && <p className="m-0 text-[13px] text-label">{aim}</p>}
          <p className="m-0 text-[14px] text-sand-muted">
            {rescuing
              ? 'We lost touch with the server. Checking whether your script finished — one moment.'
              : echo}
          </p>
        </div>
      </div>

      <div className="wt-cols">
        <section className="wt-panel">
          <ul role="status" aria-live="polite" className={'wt-steps ' + (rescuing ? 'hidden' : '')}>
            {steps.map((label, i) => (
              <WaitStep key={i} label={label} state={i < active ? 'done' : i === active ? 'run' : 'wait'} />
            ))}
          </ul>
          {slow && !keepWaiting ? (
            <div className="wt-slow mt-[10px]">
              <span className="wt-slow-t">This is taking longer than usual.</span>
              <button type="button" onClick={() => setKeepWaiting(true)} className="wt-btn wt-btn--light text-ink">Keep waiting</button>
            </div>
          ) : null}
          <p className="wt-note pt-[10px]">
            {slow
              ? <>Writing is taking longer than usual (over 90 seconds). Keep this page open; if it has not finished in a few minutes, check your <a href="/history">Library</a> before trying again.</>
              : 'Writing your script usually takes 30–60 seconds. Please keep this page open.'}
          </p>
          <div className="flex flex-wrap gap-[10px] pt-[10px]">
            <button type="button" onClick={onCancel} className="wt-btn wt-btn--ghost">Cancel</button>
          </div>
        </section>
        {aside}
      </div>
    </div>
  )
}
