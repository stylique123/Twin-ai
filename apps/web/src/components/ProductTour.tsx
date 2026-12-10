import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { listGenerations, markTourSeen } from '../lib/api'
import '../styles/tour.css'

// First-run welcome tour (Tour / MTour boards). A welcome card, five spotlight
// stops on Home, then a "You're set" card. Shown ONCE PER ACCOUNT, on the first
// arrival at Home after onboarding: the "seen" flag is the profile's
// `tour_seen_at` (written by markTourSeen), so a new browser never replays it.
// Writing the flag can fail; that never blocks the page or the tour closing.

/** Settings → How it works dispatches this to replay the tour on demand. */
export const REPLAY_TOUR_EVENT = 'twinai:replay-tour'

type Stop = {
  t: string
  b: string
  /** CSS selectors for the thing the stop points at, tried in order. The first
   *  VISIBLE match gets the spotlight; none visible → the card sits centred. */
  targets: string[]
}

// Board copy, word for word.
export const TOUR_STOPS: Stop[] = [
  {
    t: 'Start every video here',
    b: 'Pick a thought, a video you liked, something you sell, or what’s happening in your niche. Twin writes the script in your voice.',
    targets: ['nav a[href="/app"]'],
  },
  {
    t: 'Your first script is ready',
    b: 'Twin already wrote one from your own videos. Open it, pick how you open, read it once, then film.',
    targets: ['main a[href^="/result/"]'],
  },
  {
    t: 'Every script, one place',
    b: 'Each script shows exactly what’s left: open, read, film, post. Nothing gets lost.',
    targets: ['nav a[href="/history"]'],
  },
  {
    t: 'Your week, posted on time',
    b: 'Finished videos go out here, to every account, at the times your viewers watch most.',
    // On phone Calendar lives in the "More" sheet, so point at that button.
    targets: ['nav a[href="/calendar"]', 'button[aria-label="More"]'],
  },
  {
    t: 'Everything Twin knows about you',
    b: 'Your voice, your topics, what works for you. Anything that isn’t right, turn it off.',
    targets: ['nav a[href="/brain"]'],
  },
]

const END = 'end'
type Phase = 'start' | number | typeof END

function visibleRect(selectors: string[]): DOMRect | null {
  for (const sel of selectors) {
    for (const el of Array.from(document.querySelectorAll(sel))) {
      if (el.closest('.tour-root')) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) return r
    }
  }
  return null
}

const FOCUSABLE = 'a[href], button:not([disabled])'

export function ProductTour() {
  const { session, profile } = useAuth()
  const { pathname } = useLocation()
  const [phase, setPhase] = useState<Phase | null>(null)
  const [firstScriptId, setFirstScriptId] = useState<string | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const handled = useRef(false)
  const returnTo = useRef<Element | null>(null)
  const dialog = useRef<HTMLDivElement>(null)

  const open = useCallback(() => {
    returnTo.current = document.activeElement
    setPhase('start')
  }, [])

  // First arrival at Home after onboarding, and only if never seen.
  useEffect(() => {
    if (handled.current || !session || !profile?.onboarded) return
    if (profile.tour_seen_at || pathname !== '/dashboard') return
    handled.current = true
    open()
  }, [session, profile?.onboarded, profile?.tour_seen_at, pathname, open])

  // Replay on request (Settings → How it works).
  useEffect(() => {
    if (!session) return
    window.addEventListener(REPLAY_TOUR_EVENT, open)
    return () => window.removeEventListener(REPLAY_TOUR_EVENT, open)
  }, [session, open])

  // The creator's real newest script, for stop 2 and "Open my first script".
  // No script → stop 2 is left out (nothing to point at, see the PR).
  useEffect(() => {
    if (phase !== 'start') return
    let live = true
    Promise.resolve()
      .then(() => listGenerations())
      .then((g) => { if (live) setFirstScriptId(g.length ? g[g.length - 1].id : null) })
      .catch(() => { if (live) setFirstScriptId(null) })
    return () => { live = false }
  }, [phase])

  const stops = TOUR_STOPS.filter((_, i) => i !== 1 || firstScriptId)

  const markSeen = useCallback(() => {
    handled.current = true
    try {
      void Promise.resolve(markTourSeen()).catch(() => {})
    } catch { /* storage refused — the tour still closes */ }
  }, [])

  const close = useCallback(() => {
    markSeen()
    setPhase(null)
    const back = returnTo.current as HTMLElement | null
    returnTo.current = null
    if (back && typeof back.focus === 'function' && document.contains(back)) back.focus()
  }, [markSeen])

  const skip = useCallback(() => { markSeen(); setPhase(END) }, [markSeen])

  // Spotlight geometry follows the page (resize, scroll, rotation).
  useLayoutEffect(() => {
    if (typeof phase !== 'number') { setRect(null); return }
    const measure = () => setRect(visibleRect(stops[phase]?.targets ?? []))
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, firstScriptId])

  // Focus the card on every stop.
  useEffect(() => {
    if (phase === null) return
    const first = dialog.current?.querySelector<HTMLElement>('[data-tour-primary]')
      ?? dialog.current?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()
  }, [phase])

  // Esc closes; Tab stays inside the card.
  useEffect(() => {
    if (phase === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return }
      if (e.key !== 'Tab' || !dialog.current) return
      const els = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (!els.length) return
      const first = els[0]
      const last = els[els.length - 1]
      const active = document.activeElement
      if (!dialog.current.contains(active)) { e.preventDefault(); first.focus() }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [phase, close])

  if (phase === null) return null

  if (phase === 'start' || phase === END) {
    const start = phase === 'start'
    const first = profile?.display_name?.trim().split(/\s+/)[0]
    const t = start ? (first ? `Welcome, ${first}` : 'Welcome') : 'You’re set'
    const b = start
      ? 'Here’s how your twin works, in five quick stops. It takes about a minute.'
      : 'Replay this tour any time from Settings → How it works.'
    return (
      <div className="tour-root tour-veil">
        <div ref={dialog} className="tour-pop tour-modal" role="dialog" aria-modal="true" aria-label={t}>
          <span className="tour-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="34" height="34"><rect x="6" y="4.6" width="12" height="2.7" rx="1.35" fill="currentColor" /><rect x="10.65" y="7.3" width="2.7" height="9.4" fill="currentColor" /><rect x="6" y="16.7" width="12" height="2.7" rx="1.35" fill="currentColor" /></svg>
          </span>
          <b className="tour-modal-title">{t}</b>
          <span className="tour-modal-body">{b}</span>
          {start ? (
            <span className="tour-actions-col">
              <button type="button" data-tour-primary className="tour-cta" onClick={() => setPhase(0)}>Show me around</button>
              <button type="button" className="tour-quiet" onClick={skip}>Skip, I’ll explore</button>
            </span>
          ) : (
            <span className="tour-actions-col">
              <Link data-tour-primary className="tour-cta" to={firstScriptId ? `/result/${firstScriptId}` : '/app'} onClick={close}>
                {firstScriptId ? 'Open my first script' : 'Make my first script'}
              </Link>
              <button type="button" className="tour-quiet" onClick={() => setPhase('start')}>Replay the tour</button>
              <button type="button" className="tour-quiet" onClick={close}>Done</button>
            </span>
          )}
        </div>
      </div>
    )
  }

  const s = stops[phase]
  const last = phase === stops.length - 1
  // Card placement: beside a sidebar item, under/over a page item, above a tab bar.
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900
  let pos: React.CSSProperties = {}
  if (rect) {
    if (vw >= 768 && rect.right < 300) pos = { left: rect.right + 28, top: Math.max(16, Math.min(rect.top - 20, vh - 300)) }
    else {
      const left = Math.max(16, Math.min(rect.left, vw - 396))
      pos = rect.top > vh / 2 ? { left, bottom: vh - rect.top + 18 } : { left, top: Math.min(rect.bottom + 18, vh - 300) }
    }
  }
  return (
    <div className={rect ? 'tour-root' : 'tour-root tour-veil'}>
      {rect && (
        <div className="tour-spot" aria-hidden="true"
          style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }} />
      )}
      <div ref={dialog} className={rect ? 'tour-pop tour-card tour-card-placed' : 'tour-pop tour-card'}
        style={pos} role="dialog" aria-modal="true" aria-label={s.t}>
        <span className="tour-card-head">
          <span className="tour-dots" aria-hidden="true">
            {stops.map((_, k) => (
              <span key={k} className={k < phase ? 'tour-dot tour-dot-done' : k === phase ? 'tour-dot tour-dot-on' : 'tour-dot'} />
            ))}
          </span>
          <span className="tour-count">{phase + 1} of {stops.length}</span>
        </span>
        <b className="tour-card-title">{s.t}</b>
        <span className="tour-card-body">{s.b}</span>
        <span className="tour-actions">
          <button type="button" className="tour-skip" onClick={skip}>Skip tour</button>
          <span className="tour-grow" />
          {phase > 0 && <button type="button" className="tour-btn tour-btn-ghost" onClick={() => setPhase(phase - 1)}>Back</button>}
          <button type="button" data-tour-primary className="tour-btn tour-btn-light" onClick={() => { if (last) { markSeen(); setPhase(END) } else setPhase(phase + 1) }}>
            {last ? 'Finish' : 'Next'}
          </button>
        </span>
      </div>
    </div>
  )
}
