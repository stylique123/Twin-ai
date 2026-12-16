// A mic next to every typed question (owner, 16 Dec 2026). Speaks into the
// field using the browser's own speech recognition; where the browser has none
// (some desktop browsers), the button is not drawn rather than shown dead.
import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { cn } from '../lib/cn'

type Rec = {
  lang: string; interimResults: boolean; continuous: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>; resultIndex: number }) => void) | null
  onend: (() => void) | null; onerror: (() => void) | null
  start: () => void; stop: () => void
}
type RecCtor = new () => Rec

function recognitionCtor(): RecCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/** Joins a spoken phrase onto what is already typed. */
export function appendSpoken(current: string, spoken: string): string {
  const s = spoken.trim()
  if (!s) return current
  const c = current.replace(/\s+$/, '')
  return c ? `${c} ${s}` : s
}

export function MicButton({ value, onChange, className, label = 'Speak your answer' }: {
  value: string; onChange: (next: string) => void; className?: string; label?: string
}) {
  const Ctor = recognitionCtor()
  const [on, setOn] = useState(false)
  const rec = useRef<Rec | null>(null)
  const latest = useRef(value)
  latest.current = value
  useEffect(() => () => { rec.current?.stop() }, [])
  if (!Ctor) return null
  const toggle = () => {
    if (on) { rec.current?.stop(); return }
    const r = new Ctor()
    r.lang = navigator.language || 'en-US'
    r.interimResults = false
    r.continuous = true
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) onChange(appendSpoken(latest.current, e.results[i][0].transcript))
      }
    }
    r.onend = () => setOn(false)
    r.onerror = () => setOn(false)
    rec.current = r
    setOn(true)
    try { r.start() } catch { setOn(false) }
  }
  return (
    <button type="button" onClick={toggle} aria-pressed={on} aria-label={on ? 'Stop speaking' : label} data-testid="mic"
      className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-full border font-[inherit] [touch-action:manipulation]',
        on ? 'border-coral bg-[rgba(255,91,123,0.18)] text-coral-soft' : 'border-white/15 bg-white/[0.05] text-sand', className)}>
      {on ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
    </button>
  )
}
