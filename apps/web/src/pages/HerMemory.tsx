// WHAT TWIN KNOWS (second brain, owner approved 12 Dec 2026).
// Design: phone canvas 7.6 (list), 7.7 (one story), 7.8 (running low);
// laptop canvas D15 (list + story open on the right), D16 (running low).
// Only her own words. She can change, hide or remove anything. Brand tokens unchanged.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Lightbulb, Play, Plus } from 'lucide-react'
import { listBrandVoices, loadPreScriptBrief, storyQuestionFor, type StoryQuestion } from '@twinai/shared'
import {
  addStory, itemsFor, loadMemoryView, markNotMe, saveMemoryText, setMemoryHidden, sourceLabel, usedLabel,
  TAB_LABEL, MEMORY_TEXT_MAX, type MemoryItem, type MemoryTab, type MemoryView,
} from '../lib/herMemoryScreen'
import { markQuestionAnswered } from '../lib/creatorAnswers'
import { cn } from '../lib/cn'

const TABS: MemoryTab[] = ['stories', 'beliefs', 'methods', 'offers']
const WEEKLY = 3

function Pill({ children, tone = 'plain' }: { children: React.ReactNode; tone?: 'plain' | 'teal' | 'dim' }) {
  return (
    <span className={cn('inline-flex h-7 items-center whitespace-nowrap rounded-full px-[11px] text-[12.5px] font-semibold',
      tone === 'teal' ? 'bg-teal/10 text-teal' : tone === 'dim' ? 'bg-white/[0.06] text-stone' : 'bg-white/[0.06] text-sand')}>{children}</span>
  )
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-sand">{children}</p>
}

function Runway({ unused }: { unused: number }) {
  const weeks = Math.floor(unused / WEEKLY)
  const span = weeks >= 2 ? `About ${weeks} weeks of videos at ${WEEKLY} a week` : weeks === 1 ? `About a week of videos at ${WEEKLY} a week` : 'Less than a week of videos'
  return (
    <div className="rounded-[18px] border border-white/[0.1] bg-white/[0.04] p-4 md:p-[18px]">
      <div className="flex flex-col gap-1 md:flex-row md:items-baseline md:justify-between">
        <span className="text-[16px] font-bold md:text-[17px]">{unused} {unused === 1 ? 'story' : 'stories'} not used yet</span>
        <span className="text-[13px] text-sand-muted">{span}</span>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-white/[0.08]"><div className="h-1.5 rounded-full bg-teal" style={{ width: `${Math.min(100, (unused / 10) * 100)}%` }} /></div>
    </div>
  )
}

function LowCard({ left }: { left: number }) {
  return (
    <Link to="?ask=1" data-testid="running-low" className="flex items-center justify-between gap-3 rounded-[18px] border border-dashed border-white/25 p-4 text-cream no-underline md:p-[18px]">
      <span className="flex flex-col gap-0.5">
        <span className="text-[16px] font-bold">{left === 0 ? 'No stories left' : `Running low: ${left} ${left === 1 ? 'story' : 'stories'} left`}</span>
        <span className="text-[13px] text-sand-muted">Answer one question to add a new one</span>
      </span>
      <ArrowRight size={20} className="shrink-0 text-sand" />
    </Link>
  )
}

function Row({ item, selected, onOpen }: { item: MemoryItem; selected: boolean; onOpen: () => void }) {
  const used = item.hidden || item.used > 0
  return (
    <button type="button" onClick={onOpen} aria-pressed={selected}
      className={cn('flex w-full cursor-pointer flex-col gap-3 rounded-[20px] border p-4 text-left text-cream transition md:p-[18px]',
        selected ? 'border-cream/35 bg-white/[0.07]' : 'border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.06]', used && !selected && 'opacity-60')}>
      <span className="text-[15.5px] font-medium leading-[1.45] md:text-[16px]">{item.text}</span>
      <span className="flex flex-wrap gap-2"><Pill>{sourceLabel(item)}</Pill><Pill tone={used ? 'dim' : 'teal'}>{usedLabel(item)}</Pill></span>
    </button>
  )
}

function Detail({ item, tab, onBack, onChanged, onReplaced }: { item: MemoryItem; tab: MemoryTab; onBack: () => void; onChanged: (msg: string) => void; onReplaced: (id: string) => void }) {
  const [text, setText] = useState(item.text)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { setText(item.text); setErr(null) }, [item.id, item.text])
  const run = async (fn: () => Promise<void>, msg: string) => {
    setBusy(true); setErr(null)
    try { await fn(); onChanged(msg) } catch { setErr('Could not save. Try again.') } finally { setBusy(false) }
  }
  const label = TAB_LABEL[tab].replace(/s$/, '').toLowerCase()
  return (
    <div data-testid="memory-detail" className="flex h-full flex-col gap-5">
      <button type="button" onClick={onBack} className="flex w-fit cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-[14px] font-semibold text-sand lg:hidden"><ArrowLeft size={18} />All {TAB_LABEL[tab].toLowerCase()}</button>
      <div className="flex flex-col gap-2.5">
        <Eyebrow>{tab === 'stories' ? 'A story' : `A ${label}`}</Eyebrow>
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={MEMORY_TEXT_MAX} rows={5} aria-label="Edit in your own words"
          className="min-h-[120px] w-full resize-y rounded-[18px] border border-white/[0.16] bg-white/[0.04] p-4 font-[inherit] text-[16px] leading-[1.5] text-cream outline-none focus:border-coral/60 md:text-[15.5px]" />
      </div>
      <div className="flex flex-col gap-2.5">
        <Eyebrow>Where it came from</Eyebrow>
        <div className="flex items-center gap-3.5 rounded-[18px] border border-white/[0.1] bg-white/[0.04] p-3.5">
          <span className="grid h-[54px] w-[54px] shrink-0 place-items-center rounded-[12px] bg-[#1E1C24] text-sand"><Play size={18} /></span>
          <span className="flex min-w-0 flex-col gap-0.5"><b className="text-[15px]">{sourceLabel(item)}</b><span className="text-[13px] text-sand-muted">In your own words</span></span>
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        <Eyebrow>How Twin uses it</Eyebrow>
        <p className="m-0 rounded-[18px] border border-white/[0.1] bg-white/[0.04] px-4 py-3.5 text-[14px] leading-[1.45] text-sand">
          {item.hidden ? 'Hidden. Twin will not use it in scripts until you turn it back on.'
            : item.used > 0 ? `Used in ${item.used} script${item.used === 1 ? '' : 's'}. Twin saves it for later and picks your unused ones first.`
            : tab === 'stories' ? 'Not used yet. Twin picks your strongest unused stories first.' : 'Twin uses this to keep your scripts true to you.'}
        </p>
      </div>
      {err && <p role="alert" className="m-0 text-[13px] text-coral-soft">{err}</p>}
      <div className="mt-auto flex flex-col gap-2.5 pt-2">
        <button type="button" disabled={busy || !text.trim() || text.trim() === item.text}
          onClick={() => void run(async () => { onReplaced(await saveMemoryText(item.id, text)) }, 'Saved. Your first version is kept.')}
          className="h-[52px] cursor-pointer rounded-[18px] border-0 bg-cream text-[15.5px] font-bold text-ink transition disabled:cursor-default disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" disabled={busy} onClick={() => void run(() => setMemoryHidden(item.id, !item.hidden), item.hidden ? 'Back in your scripts.' : 'Hidden from scripts.')}
            className="h-[50px] cursor-pointer whitespace-nowrap rounded-[18px] border border-white/20 bg-transparent text-[14.5px] font-bold text-cream disabled:opacity-50">{item.hidden ? 'Use in scripts' : 'Don’t use in scripts'}</button>
          <button type="button" disabled={busy} onClick={() => void run(() => markNotMe(item.id), 'Removed. Twin won’t use it again.')}
            className="h-[50px] cursor-pointer whitespace-nowrap rounded-[18px] border border-white/20 bg-transparent text-[14.5px] font-bold text-coral disabled:opacity-50">This isn’t me</button>
        </div>
      </div>
    </div>
  )
}

function AddStory({ voiceId, onDone }: { voiceId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="flex h-[52px] cursor-pointer items-center justify-center gap-2 rounded-[18px] border border-dashed border-white/30 bg-transparent text-[15px] font-semibold text-cream"><Plus size={18} />Add a story</button>
    )
  }
  const save = async () => {
    setBusy(true); setErr(null)
    try { await addStory(voiceId, text, `typed:memory:${Date.now()}`); setText(''); setOpen(false); onDone() }
    catch { setErr('Could not save. Try again.') } finally { setBusy(false) }
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-[18px] border border-dashed border-white/25 p-3.5">
      <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={MEMORY_TEXT_MAX} placeholder="Say it like you’d tell a friend"
        aria-label="Your story" className="w-full resize-y rounded-[14px] border border-white/[0.1] bg-[#0B0B0E] p-3.5 font-[inherit] text-[16px] text-cream outline-none focus:border-coral/60 md:text-[15px]" />
      {err && <p role="alert" className="m-0 text-[13px] text-coral-soft">{err}</p>}
      <div className="flex gap-2.5">
        <button type="button" onClick={() => setOpen(false)} className="h-[46px] flex-1 cursor-pointer rounded-[14px] border border-white/20 bg-transparent text-[14.5px] font-semibold text-cream">Cancel</button>
        <button type="button" disabled={busy || text.trim().length < 20} onClick={() => void save()}
          className="h-[46px] flex-[2] cursor-pointer rounded-[14px] border-0 bg-cream text-[14.5px] font-bold text-ink disabled:opacity-40">{busy ? 'Saving…' : 'Save to my stories'}</button>
      </div>
    </div>
  )
}

function AskStory({ voiceId, q, left, onDone }: { voiceId: string; q: StoryQuestion | null; left: number; onDone: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const save = async () => {
    if (!q) return
    setBusy(true); setErr(null)
    try {
      await addStory(voiceId, text, `asked:${q.sourceRef}`)
      void markQuestionAnswered(`scan_${q.slug}_story`)
      setSaved(true)
    } catch { setErr('Could not save. Try again.') } finally { setBusy(false) }
  }
  return (
    <div data-testid="story-ask" className="mx-auto flex w-full max-w-[620px] flex-col items-center pt-4 md:pt-16">
      <span className="grid h-[68px] w-[68px] place-items-center rounded-[20px] border border-white/[0.1] bg-white/[0.04] text-amber"><Lightbulb size={28} /></span>
      <h1 className="mt-[18px] text-center text-[30px] font-extrabold tracking-[-0.03em] md:text-[36px]">{saved ? 'Saved to your stories' : left === 0 ? 'No stories left' : `${left} ${left === 1 ? 'story' : 'stories'} left`}</h1>
      <p className="mt-2 text-center text-[15px] text-sand">{saved ? 'Twin can use it in your next video.' : 'Tell Twin one more, so next week’s videos are ready.'}</p>
      {!saved && q && (
        <div className="mt-6 w-full rounded-[24px] border border-white/[0.1] bg-white/[0.04] p-4 md:p-6">
          <Eyebrow>One question</Eyebrow>
          <p className="mt-2 text-[20px] font-extrabold leading-[1.25] tracking-[-0.02em] md:text-[22px]">{q.question}</p>
          <p className="mt-2 text-[13.5px] text-stone">{q.why}</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={MEMORY_TEXT_MAX} placeholder="Say it like you’d tell a friend" aria-label="Your answer"
            className="mt-4 w-full resize-y rounded-[18px] border border-white/[0.1] bg-[#0B0B0E] p-4 font-[inherit] text-[16px] text-cream outline-none focus:border-coral/60 md:text-[15px]" />
          {err && <p role="alert" className="mt-2 text-[13px] text-coral-soft">{err}</p>}
          <button type="button" disabled={busy || text.trim().length < 20} onClick={() => void save()}
            className="mt-3.5 h-[50px] w-full cursor-pointer rounded-[16px] border-0 bg-cream text-[15.5px] font-bold text-ink disabled:opacity-40">{busy ? 'Saving…' : 'Save to my stories'}</button>
        </div>
      )}
      {!saved && !q && <p className="mt-6 text-center text-[14px] text-sand-muted">You have enough stories for now.</p>}
      <button type="button" onClick={onDone} className="mt-4 h-12 cursor-pointer border-0 bg-transparent text-[15px] font-semibold text-cream">{saved ? 'Back to what Twin knows' : 'Not now'}</button>
    </div>
  )
}

export default function HerMemory() {
  const [params, setParams] = useSearchParams()
  const [voiceId, setVoiceId] = useState<string | null | undefined>(undefined)
  const [pillars, setPillars] = useState<string[]>([])
  const [view, setView] = useState<MemoryView | null>(null)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<MemoryTab>('stories')
  const [openId, setOpenId] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void listBrandVoices().then((vs) => {
      const v = vs.find((x) => x.is_default) ?? vs[0]
      if (alive) setVoiceId(v?.id ?? null)
    }).catch(() => { if (alive) setVoiceId(null) })
    return () => { alive = false }
  }, [])

  const reload = useCallback(async () => {
    if (!voiceId) return
    try { setView(await loadMemoryView(voiceId)); setFailed(false) } catch { setFailed(true) }
  }, [voiceId])

  useEffect(() => {
    if (!voiceId) return
    void reload()
    void loadPreScriptBrief(voiceId).then((b) => setPillars([...(b.contentPillars ?? [])])).catch(() => setPillars([]))
  }, [voiceId, reload])

  const items = useMemo(() => (view ? itemsFor(view, tab) : []), [view, tab])
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t, view ? itemsFor(view, t).length : 0])) as Record<MemoryTab, number>, [view])
  const open = items.find((i) => i.id === openId) ?? null
  const question = useMemo(() => (view ? storyQuestionFor(view.memory, pillars) : null), [view, pillars])
  const asking = params.get('ask') === '1'

  if (voiceId === undefined || (voiceId && !view && !failed)) return <p className="p-6 text-sm text-stone" aria-live="polite">Loading what Twin knows…</p>
  if (!voiceId) return <p className="p-6 text-sm text-sand-muted">Finish setting up your twin first. Then everything it learns about you shows here.</p>
  if (failed || !view) return <p role="alert" className="p-6 text-sm text-coral-soft">Could not load what Twin knows. Refresh to try again.</p>

  if (asking) {
    return <div className="px-4 pb-24 md:px-8"><AskStory voiceId={voiceId} q={question} left={view.memory.unusedStories} onDone={() => { setParams({}); void reload() }} /></div>
  }

  const onChanged = (msg: string) => { setNote(msg); void reload() }

  return (
    <div className="flex w-full gap-10 px-4 pb-24 pt-2 text-cream md:px-8 md:pt-6">
      <div className={cn('flex min-w-0 flex-1 flex-col', open && 'hidden lg:flex')}>
        <Link to="/brain" className="mb-3 flex w-fit items-center gap-2 text-[14px] font-semibold text-sand no-underline"><ArrowLeft size={18} />My Twin</Link>
        <h1 className="m-0 text-[30px] font-extrabold tracking-[-0.03em] md:text-[34px]">What Twin knows</h1>
        <p className="mt-1.5 text-[15px] text-sand">Only your own words. Change or hide anything.</p>
        <div role="tablist" className="-mx-4 mt-[18px] flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          {TABS.filter((t) => t === 'stories' || counts[t] > 0).map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => { setTab(t); setOpenId(null) }}
              className={cn('flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-[14.5px]',
                tab === t ? 'border-transparent bg-cream font-bold text-ink' : 'border-white/[0.1] bg-white/[0.06] font-semibold text-sand')}>
              {TAB_LABEL[t]}<span className="opacity-70">{counts[t]}</span>
            </button>
          ))}
        </div>
        {tab === 'stories' && (
          <div className="mt-[18px] flex flex-col gap-3">
            <Runway unused={view.memory.unusedStories} />
            {view.memory.runningLow && question && <LowCard left={view.memory.unusedStories} />}
          </div>
        )}
        {note && <p role="status" className="mt-3 text-[13px] text-teal-soft">{note}</p>}
        <div className="mt-[22px]"><Eyebrow>Your {TAB_LABEL[tab].toLowerCase()}</Eyebrow></div>
        <div className="mt-2.5 flex flex-col gap-3">
          {items.length === 0 && <p className="text-[14px] text-sand-muted">Nothing here yet. Twin adds to this from your videos and your answers.</p>}
          {items.map((i) => <Row key={i.id} item={i} selected={i.id === openId} onOpen={() => { setOpenId(i.id); setNote(null) }} />)}
          {tab === 'stories' && <AddStory voiceId={voiceId} onDone={() => onChanged('Saved to your stories.')} />}
        </div>
      </div>
      <aside className={cn('w-full shrink-0 lg:sticky lg:top-6 lg:block lg:h-[calc(100dvh-80px)] lg:w-[360px]', open ? 'block' : 'hidden')}>
        {open && <Detail item={open} tab={tab} onBack={() => setOpenId(null)} onChanged={(m) => { onChanged(m); if (m.startsWith('Removed')) setOpenId(null) }} onReplaced={setOpenId} />}
      </aside>
    </div>
  )
}
