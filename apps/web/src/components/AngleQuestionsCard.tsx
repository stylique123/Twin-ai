import { useEffect, useState } from 'react'
import { loadAnglePlan, sendAngleAnswer, type AngleCardView, type AngleQuestionView } from '../lib/angleQuestions'

// Plan v5.1 M+N (trial only). Three angle cards; after she picks one, the
// questions under it, each with Skip. Answers and skips go to the server
// (angle_answer); answered text is handed up as `mn_answers` for the build.
// Renders nothing when the server says the trial is off for this account.
/** Skip caution on; `VITE_SKIP_CAUTION_KILL=1` turns it off (skip then records at once, as before). */
export function skipCautionOn(): boolean {
  return String(import.meta.env.VITE_SKIP_CAUTION_KILL ?? '').trim() !== '1'
}

export function AngleQuestionsCard(props: {
  goal?: string
  objective?: string
  productId?: string
  /** Plan v7.1 §3: the door and what she typed, so the questions fit this request. */
  door?: string
  idea?: string
  onAnswers: (answers: Record<string, string>) => void
}) {
  const { goal, objective, productId, door, idea, onAnswers } = props
  const [cards, setCards] = useState<AngleCardView[]>([])
  const [picked, setPicked] = useState<string | null>(null)
  const [questions, setQuestions] = useState<AngleQuestionView[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [done, setDone] = useState<Record<string, 'answered' | 'skipped'>>({})
  const [answers, setAnswers] = useState<Record<string, string>>({})
  // Skip caution (plan v5.4 O): the key she is about to skip, and keys reopened for one line.
  const [cautionFor, setCautionFor] = useState<string | null>(null)
  const [oneLine, setOneLine] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let live = true
    loadAnglePlan({ goal, objective, product_id: productId }).then((p) => { if (live) setCards(p.disabled ? [] : p.cards) })
    return () => { live = false }
  }, [goal, objective, productId])

  useEffect(() => {
    if (!picked) return
    let live = true
    loadAnglePlan({ goal, objective, product_id: productId, angle: picked, door, idea }).then((p) => { if (live) setQuestions(p.questions) })
    return () => { live = false }
  }, [picked, goal, objective, productId, door, idea])

  useEffect(() => { onAnswers(answers) }, [answers, onAnswers])

  if (!cards.length) return null
  const finish = (q: AngleQuestionView, text: string | null) => {
    void sendAngleAnswer(q, text, productId)
    setDone((d) => ({ ...d, [q.key]: text ? 'answered' : 'skipped' }))
    if (text) setAnswers((a) => ({ ...a, [q.key]: text }))
    setCautionFor(null)
  }
  // Every question under an angle is one the angle needs, so a skip asks first.
  const skip = (q: AngleQuestionView) => (skipCautionOn() ? setCautionFor(q.key) : finish(q, null))
  const anotherAngle = () => {
    setCautionFor(null); setPicked(null); setQuestions([]); setDrafts({}); setOneLine({})
  }
  // Angles (Create board): three direction cards, then the question panel
  // under the one she picked.
  return (
    <div className="mt-2 flex flex-col gap-4" data-testid="mn-angles">
      <span className="text-[16.5px] font-bold text-cream">Pick an angle</span>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {cards.map((c) => {
          const on = picked === c.angle
          return (
            <button key={c.angle} type="button" aria-pressed={on} onClick={() => setPicked(c.angle)}
              className={'flex min-h-11 flex-col gap-3 rounded-[18px] border p-5 text-left font-[inherit] ' + (on ? 'border-coral bg-[rgba(255,91,123,0.05)]' : 'border-white/[0.08] bg-[#131318] app-hover-row')}>
              <span className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold uppercase tracking-[.14em] text-amber">{c.label}</span>
                {c.twins_pick ? <span className="ob-gbtn shrink-0 rounded-full px-2 py-[2px] text-[12px] font-bold text-ink">Twin's pick</span> : null}
              </span>
              {c.opening.text && (
                <span className="flex flex-col gap-2 rounded-[14px] border border-white/[0.06] bg-ink px-4 py-[14px]">
                  <span className="text-[12px] font-bold tracking-[.14em] text-label">THE VIDEO OPENS LIKE THIS</span>
                  <span className="text-[15px] font-semibold leading-[1.45] text-cream">{c.opening.text}</span>
                </span>
              )}
            </button>
          )
        })}
      </div>
      {picked && questions.length > 0 && (
        <div className="flex flex-col gap-5 rounded-[20px] border border-[rgba(255,91,123,0.35)] bg-[#17151B] p-5 md:p-[30px]" data-testid="mn-questions">
          {questions.map((q) => (
            <div key={q.key} className="flex flex-col gap-3">
              <span className="text-[12px] font-bold tracking-[.14em] text-amber">ONE QUESTION</span>
              <span className="text-[19px] font-bold leading-[1.35] text-cream">{q.text}</span>
              {cautionFor === q.key ? (
                <div className="ob-pop flex flex-col gap-[10px] rounded-[14px] border border-[rgba(255,179,71,0.3)] bg-[rgba(255,179,71,0.07)] p-4" data-testid="skip-caution">
                  <span className="text-[14px] text-[#FFCB85]">This angle needs this. Without it, Twin can:</span>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => finish(q, null)} className="btn-board-ghost !px-[14px] !py-[9px] !text-[13.5px]">Write a general version</button>
                    <button type="button" onClick={() => { setCautionFor(null); setOneLine((o) => ({ ...o, [q.key]: true })) }} className="btn-board-ghost !px-[14px] !py-[9px] !text-[13.5px]">Add one more line</button>
                    <button type="button" onClick={anotherAngle} className="btn-board-ghost !px-[14px] !py-[9px] !text-[13.5px]">Try another angle</button>
                  </div>
                </div>
              ) : done[q.key] ? (
                <span className="text-[14px] text-teal-soft">{done[q.key] === 'answered' ? 'Saved' : 'Skipped'}</span>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                  <textarea aria-label={q.text} rows={2} placeholder={oneLine[q.key] ? 'Just one line is enough' : 'Type your answer… long answers are fine'}
                    className="ob-inp min-h-[70px] min-w-0 flex-grow resize-y rounded-[12px] border border-white/10 bg-ink px-4 py-3 font-[inherit] text-[16px] text-cream outline-none placeholder:text-label md:text-[15px]"
                    value={drafts[q.key] ?? ''} onChange={(e) => setDrafts((d) => ({ ...d, [q.key]: e.target.value }))} />
                  <span className="flex gap-2">
                    <button type="button" disabled={!(drafts[q.key] ?? '').trim()} onClick={() => finish(q, (drafts[q.key] ?? '').trim())}
                      className="btn-board-light disabled:opacity-50">Save</button>
                    <button type="button" onClick={() => skip(q)} className="min-h-11 border-0 bg-transparent px-3 font-[inherit] text-[14px] text-label">Skip</button>
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
