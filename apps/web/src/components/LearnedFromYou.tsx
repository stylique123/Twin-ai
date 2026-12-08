// WHAT TWIN LEARNED FROM YOU (0250). Every lesson the writer is given, with
// where it came from, so she can see her ratings working and switch off one
// that is wrong. Only the worker's learner writes lessons; she toggles them.
// Drawn as section 1 of the My Twin board (MyTwin / MTwin).
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { cn } from '../lib/cn'
import { groupLessons, GROUP_TITLE, type LessonGroup } from '../lib/lessonGroups'
import { MyTwinSection } from './MyTwinSection'

interface Lesson {
  id: string; kind: string; text: string; phrase: string | null; source: string
  weight: number; heard: number; times_used: number; active: boolean
}

const FROM: Record<string, string> = {
  rating: 'your rating note', rating_tag: 'your rating tags', audience: 'your test viewers', hook_pick: 'a hook you picked', angle_pick: 'a direction you picked',
}
// The board's dot per group.
const DOT: Record<LessonGroup, string> = { openings: 'bg-amber', voice: 'bg-coral', endings: 'bg-teal', leave_out: 'bg-sand-muted' }

// A 44px tap area around a small text button, without moving the layout.
const HIT = "relative after:absolute after:-inset-x-2 after:-inset-y-[14px] after:content-['']"

export function LearnedFromYou({ onLoaded }: { onLoaded?: (shown: number) => void } = {}) {
  const [rows, setRows] = useState<Lesson[] | null>(null)
  // Lessons she had to correct AGAIN on a later script (0266): the writer had
  // the rule and did not follow it. Shown on the lesson, not buried.
  const [misses, setMisses] = useState<Record<string, number>>({})

  useEffect(() => {
    let alive = true
    void supabase.from('creator_lessons')
      .select('id, kind, text, phrase, source, weight, heard, times_used, active')
      .order('weight', { ascending: false }).limit(60)
      .then(({ data }) => { if (alive) setRows((data ?? []) as Lesson[]) }, () => { if (alive) setRows([]) })
    void supabase.from('lesson_misses').select('lesson_id').limit(500)
      .then(({ data }) => {
        if (!alive) return
        const m: Record<string, number> = {}
        for (const r of (data ?? []) as Array<{ lesson_id: string }>) m[r.lesson_id] = (m[r.lesson_id] ?? 0) + 1
        setMisses(m)
      }, () => {})
    return () => { alive = false }
  }, [])

  const toggle = async (l: Lesson) => {
    setRows((rs) => rs?.map((r) => (r.id === l.id ? { ...r, active: !l.active } : r)) ?? rs)
    const { error } = await supabase.from('creator_lessons').update({ active: !l.active }).eq('id', l.id)
    if (error) setRows((rs) => rs?.map((r) => (r.id === l.id ? { ...r, active: l.active } : r)) ?? rs)
  }

  const groups = rows ? groupLessons(rows).map(({ group, items }) => ({ group, items: items.slice(0, group === 'openings' ? 6 : 12) })) : []
  const shown = groups.flatMap((g) => g.items)
  const on = shown.filter((l) => l.active).length
  useEffect(() => { if (rows !== null) onLoaded?.(shown.length) }, [rows, shown.length, onLoaded])

  if (rows === null) return null
  return (
    <MyTwinSection
      id="twin-learned" n={1} tone="about" testId="learned-from-you"
      title="What Twin learned from you"
      sub="From your script ratings (stars, tags and notes), your test viewers, and the hooks you pick over Twin’s."
      mobileSub={['From your ratings, test viewers and opening picks.', 'Every rule that’s on goes into every new script.']}
      uses="Every rule that’s on goes into every new script."
    >
      {shown.length === 0 && (
        <p className="m-0 rounded-[14px] border border-white/[0.07] bg-card px-[14px] py-3 text-[13px] leading-[1.45] text-label md:rounded-[16px] md:px-[18px] md:py-[14px]">
          Nothing yet. Rate a script and say what you would change; Twin learns from it within a few minutes.
        </p>
      )}
      <div className={cn('grid gap-3 md:grid-cols-2', shown.length === 0 && 'hidden')}>
        {groups.map(({ group, items }) => (
          <div key={group} data-testid={`lesson-group-${group}`} className="flex flex-col gap-[10px] rounded-[14px] border border-white/[0.07] bg-card p-[14px] md:gap-[14px] md:rounded-[16px] md:px-5 md:py-[18px]">
            <h3 className="m-0 flex items-center gap-2 text-[14px] font-bold md:gap-[9px] md:text-[15px]">
              <span className={cn('h-[7px] w-[7px] rounded-[9px] md:h-2 md:w-2', DOT[group])} />{GROUP_TITLE[group]}
            </h3>
            {items.map((l) => (
              <div key={l.id} className="flex flex-col gap-[5px] border-t border-white/[0.05] pt-[10px] md:gap-[6px] md:pt-3">
                <span className={cn('text-[14px] leading-[1.45] transition-opacity duration-200 md:text-[14.5px] md:leading-[1.5]', !l.active && 'line-through opacity-[0.42]')}>{l.shown}</span>
                {(misses[l.id] ?? 0) > 0 && (
                  <span className="block text-[12px] text-coral" data-testid="lesson-missed">
                    You had to correct this again {misses[l.id] === 1 ? 'once' : `${misses[l.id]} times`} after Twin learned it, so it now counts for more in every script, and the miss is flagged for review.
                  </span>
                )}
                <span className="flex items-start gap-[10px] text-[12px] leading-[1.4] text-stone-dim md:items-center md:leading-normal">
                  <span className="flex-1">
                    From {FROM[l.source] ?? 'you'}{l.heard > 1 ? ` · heard ${l.heard}×` : ''}{l.times_used > 0 ? ` · used in ${l.times_used} script${l.times_used === 1 ? '' : 's'}` : ''}
                  </span>
                  {!l.active && <span className="hidden text-label md:inline">Off · left out of scripts</span>}
                  <button type="button" onClick={() => void toggle(l)}
                    className={cn(HIT, 'shrink-0 cursor-pointer touch-manipulation border-0 bg-transparent p-0 font-[inherit] text-[12.5px] font-semibold text-sand-soft underline underline-offset-[3px]')}>
                    {l.active ? 'Turn off' : 'Turn on'}
                  </button>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <span className="text-[12px] leading-[1.45] text-label md:hidden">
        <b className="text-sand-soft">Twin’s own rules</b> — never invent a detail, a number or a quote you did not give — always apply and are not listed here.
      </span>
      <div className="hidden items-center gap-3 rounded-[12px] bg-white/[0.025] px-4 py-3 text-[13px] text-sand-muted md:flex">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8D8475" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4" /></svg>
        <span className="flex-1"><b className="text-cream">Twin’s own rules</b> — never invent a detail, a number or a quote you did not give — always apply and are not listed here.</span>
        {shown.length > 0 && <span className="shrink-0 font-semibold text-teal-soft">{on} of {shown.length} on</span>}
      </div>
    </MyTwinSection>
  )
}
