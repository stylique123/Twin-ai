// A typed answer with a speak option beside it (owner rule, 16 Dec: every written
// question has a mic). Speech goes in as text through the browser's own
// recogniser, so nothing is recorded or uploaded by Twin. Where the browser has
// none (Firefox), the mic is simply not drawn and the field still types.
import { useEffect, useRef, useState } from 'react'
import { cn } from '../lib/cn'
import { joinSpoken } from '../lib/joinSpoken'

type Rec = {
  lang: string; continuous: boolean; interimResults: boolean
  start: () => void; stop: () => void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
}
type RecCtor = new () => Rec

function recogniser(): RecCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function MicField({
  value, onChange, label, placeholder, maxLength = 600, rows = 3, single = false, autoFocus = false,
}: {
  value: string
  onChange: (v: string) => void
  /** Spoken to screen readers and used as the field's name. */
  label: string
  placeholder?: string
  maxLength?: number
  rows?: number
  /** One line instead of a box. */
  single?: boolean
  autoFocus?: boolean
}) {
  const [on, setOn] = useState(false)
  const [heard, setHeard] = useState('')
  const rec = useRef<Rec | null>(null)
  const base = useRef('')
  const supported = recogniser() !== null

  useEffect(() => () => { try { rec.current?.stop() } catch { /* already stopped */ } }, [])

  const stop = () => { try { rec.current?.stop() } catch { /* already stopped */ } setOn(false); setHeard('') }
  const start = () => {
    const Ctor = recogniser()
    if (!Ctor) return
    const r = new Ctor()
    r.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US'
    r.continuous = true
    r.interimResults = true
    base.current = value
    r.onresult = (e) => {
      let finals = ''
      let interim = ''
      for (let i = 0; i < e.results.length; i++) {
        const part = e.results[i]
        if (part.isFinal) finals += part[0].transcript
        else interim += part[0].transcript
      }
      onChange(joinSpoken(base.current, finals).slice(0, maxLength))
      setHeard(interim)
    }
    r.onend = () => { setOn(false); setHeard('') }
    r.onerror = () => { setOn(false); setHeard('') }
    rec.current = r
    try { r.start(); setOn(true) } catch { setOn(false) }
  }

  const fieldCls = cn('ob-fld w-full resize-none', supported && 'pr-[58px]')
  return (
    <div className="relative">
      {single ? (
        <input className={fieldCls} type="text" aria-label={label} maxLength={maxLength} autoFocus={autoFocus}
          value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value.slice(0, maxLength))} />
      ) : (
        <textarea className={cn(fieldCls, '!leading-[1.5]')} rows={rows} aria-label={label} maxLength={maxLength} autoFocus={autoFocus}
          value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value.slice(0, maxLength))} />
      )}
      {supported && (
        <button type="button" onClick={on ? stop : start} aria-pressed={on}
          aria-label={on ? 'Stop listening' : `Speak your answer: ${label}`}
          className={cn(
            'absolute right-2 top-2 grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-white/[0.14] text-cream transition-colors',
            on ? 'ob-ringp bg-coral text-ink' : 'bg-white/[0.06]',
          )}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="3" width="6" height="12" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
          </svg>
        </button>
      )}
      {on && <span className="mt-1 block text-[12.5px] text-sand-muted" aria-live="polite">Listening… {heard}</span>}
    </div>
  )
}
