// CREATE — the one flow for every account (owner, 10 Dec 2026).
//
//   1. Start    four big buttons; each opens its own FULL screen (idea / link /
//               product; "style" goes to the Gallery), then "Attach a product"
//               and the length. No pop-ups.
//   2. Goal     one list for every start: Sell / Get leads / Teach / Tell a
//               story / Get comments / Help them choose
//   3. Questions (V2Flow)  one per screen, skip allowed, a mic on each
//   4. Angle     (V2Flow)  "Choose an angle", three cards
//   5. Write     (V2Flow)  the only charged step
// A 5-step strip (components/CreateStrip) is on every one of these screens.
//
// Spec: /mnt/project-files/spec/create-flow-final.md. There is no other Create
// screen and no flag: the old four-door page is gone.
//
// ⚠️ A PRODUCT IS NEVER INFERRED FROM WHAT SHE TYPED. A product build carries
// claim rules and disclosure, so it travels only when she picked it here (or
// from a Library card, `?product=`). Review-only products are hidden: the server
// refuses them as a subject.
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Link2, Lightbulb, Package, Compass, ChevronLeft } from 'lucide-react'
import { MicButton } from '../../components/MicButton'
import { CreateStrip } from '../../components/CreateStrip'
import { ProductKindIcon, ProductKindTag } from '../../components/ProductKindIcon'
import { productKindOf, KIND_PROMISE, NO_PRICE_LINE, type ProductKind } from '../../lib/productKind'
import { AddProductDialog } from '../../components/CreateProductDialogs'
import { LogoMark } from '../../components/Logo'
import { useHideTabBar } from '../../components/tabBar'
import { useAuth } from '../../context/AuthContext'
import { listGenerations, loadProductEntities, loadBrands, BRAND_CHOICE_PREFIX } from '../../lib/api'
import type { ProductEntityRecord } from '../../lib/api'
import { videosFromCredits } from '../../lib/brand'
import { recordEntryDoor } from '../../lib/entryDoors'
import {
  looksLikeLink, ALL_DOORS, isSupportedReference,
  type EntryDoor, type TargetSeconds,
} from '@twinai/shared'
import '../../styles/onboarding.css'
import '../../styles/app.css'
import { cn } from '../../lib/cn'
import { GOALS_NEEDING_PRODUCT, type FlowSetup, type FlowGoal } from '../../lib/createFlowV1'
import { loadOpenIdeas, markIdeaUsed, dismissIdea, ideaText, goalForIdea, type CreatorIdea } from '../../lib/creatorIdeas'
import { readCreatorCtas } from '../../lib/creatorCtasRead'
import { pickableEndings, bestEnding, chosenEnding } from '../../lib/herEndings'

/** The four starts. Gallery is "a video I liked" with the link filled in. */
export type CreateStart = 'idea' | 'video' | 'gallery' | 'product'

export const STARTS: ReadonlyArray<{ id: CreateStart; label: string; blurb: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'idea', label: 'My idea', blurb: 'A line or two in your own words.', icon: Lightbulb },
  { id: 'video', label: 'A video I liked', blurb: 'Paste the link. Twin copies its pacing and shape, never its words.', icon: Link2 },
  { id: 'gallery', label: 'A style from my niche', blurb: 'Pick a video doing well in your niche to copy its shape.', icon: Compass },
  { id: 'product', label: 'Something I sell', blurb: 'Pick one thing you sell. It is the topic.', icon: Package },
]

/** The goal list: ONE for every start. Ids are the contract's goals (the server maps them);
 *  labels and the plain line under each are the owner's 16 Dec wording. */
export const GOALS: ReadonlyArray<{ id: FlowGoal; label: string; hint: string }> = [
  { id: 'sell', label: 'Sell', hint: 'Get someone to buy what you offer.' },
  { id: 'leads', label: 'Get leads', hint: 'Get people to message you or sign up.' },
  { id: 'teach', label: 'Teach', hint: 'Show them how, so they trust you.' },
  { id: 'story', label: 'Tell a story', hint: 'Share something that happened to you.' },
  { id: 'conversation', label: 'Get comments', hint: 'Get people replying and talking.' },
  { id: 'decide', label: 'Help them choose', hint: 'Help someone pick the right option.' },
]

/** A product is required for these goals, optional for the rest. */
export const PRODUCT_REQUIRED: ReadonlySet<string> = GOALS_NEEDING_PRODUCT

type Len = TargetSeconds | 'same'
export const lengthsFor = (start: CreateStart): ReadonlyArray<readonly [Len, string]> =>
  start === 'video' || start === 'gallery'
    ? [[30, '30s'], [60, '60s'], [90, '90s'], ['same', 'Same as theirs']]
    : [[30, '30s'], [60, '60s'], [90, '90s']]

const DOOR: Record<CreateStart, EntryDoor> = { idea: 'idea', video: 'reference', gallery: 'reference', product: 'product' }
const FLOW_START: Record<CreateStart, FlowSetup['start']> = { idea: 'idea', video: 'reference', gallery: 'gallery', product: 'product' }

/** What she still has to choose, in plain words (the whole flow). */
export function missingFor(o: { start: CreateStart; text: string; goalId: string | null; productId: string | null; len: Len | null }): string[] {
  return [...missingSource(o), ...missingGoal(o)].filter((x, i, a) => a.indexOf(x) === i)
}
/** Screen 1 (her own full screen): the source, the product if it is the topic, the length. */
export function missingSource(o: { start: CreateStart; text: string; productId: string | null; len: Len | null }): string[] {
  const t = o.text.trim()
  const isVideo = o.start === 'video' || o.start === 'gallery'
  return [
    o.start === 'idea' && t.replace(/[^a-z]/gi, '').length < 10 ? 'your idea' : null,
    isVideo && !(looksLikeLink(t) && isSupportedReference(t)) ? 'a TikTok, Instagram or YouTube link' : null,
    o.start === 'product' && !o.productId ? 'a product' : null,
    o.len === null ? 'a length' : null,
  ].filter((x): x is string => !!x)
}
/** Screen 2: the goal, and a product when the goal needs one. */
export function missingGoal(o: { goalId: string | null; productId: string | null }): string[] {
  return [
    !o.goalId ? 'what it should do' : null,
    o.goalId && PRODUCT_REQUIRED.has(o.goalId) && !o.productId ? 'a product' : null,
  ].filter((x): x is string => !!x)
}

const tap = 'min-h-12 [touch-action:manipulation]'

/** A laptop: 1024px and up. Phone and iPad keep the one-screen-at-a-time flow. Reads false where
 *  matchMedia is missing, so the phone flow is the default everywhere else. */
const LAPTOP_Q = '(min-width: 1024px)'
function useLaptop(): boolean {
  const mq = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(LAPTOP_Q) : null)
  const [on, setOn] = useState(() => mq()?.matches ?? false)
  useEffect(() => {
    const m = mq()
    if (!m) return
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return on
}

/** "Use my last choices": what she picked last time, kept on this device. */
const LAST_KEY = 'twinai_create_last'
type Last = { start: CreateStart; goalId: FlowGoal | null; len: number | 'same' | null }
const readLast = (): Last | null => {
  try { const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as Last | null; return v && typeof v.start === 'string' ? v : null } catch { return null }
}
const saveLast = (l: Last) => { try { localStorage.setItem(LAST_KEY, JSON.stringify(l)) } catch { /* private mode */ } }

export default function V2Create() {
  const nav = useNavigate()
  const { profile, session } = useAuth()
  const [params] = useSearchParams()
  const refParam = params.get('ref')
  const productParam = params.get('product')
  const refIsLink = !!refParam && looksLikeLink(refParam)
  const laptop = useLaptop()
  const [start, setStart] = useState<CreateStart | null>(
    refParam ? (refIsLink ? (params.get('from') === 'gallery' ? 'gallery' : 'video') : 'idea') : productParam ? 'product' : laptop ? 'idea' : null)
  const [text, setText] = useState(refParam ?? '')
  const [goalId, setGoalId] = useState<FlowGoal | null>(productParam ? 'sell' : null)
  const [productId, setProductId] = useState<string | null>(productParam)
  const [len, setLen] = useState<Len | null>(null)
  const [products, setProducts] = useState<ProductEntityRecord[] | null>([])
  const [brands, setBrands] = useState<Array<{ id: string; name: string }>>([])
  const [addOpen, setAddOpen] = useState(false)
  // 'source' = her own full screen for the start she chose; 'goal' = step 2.
  const [screen, setScreen] = useState<'source' | 'goal'>('source')
  const [checking, setChecking] = useState(false)
  const [dup, setDup] = useState<string | null>(null)
  const [ideas, setIdeas] = useState<CreatorIdea[]>([])
  const [ideaId, setIdeaId] = useState<string | null>(null)
  // How she ends her videos (her own, from her videos). `endPick` undefined = she has
  // not touched the row, so the best fit for the goal stands; null = "No ask".
  const [endings, setEndings] = useState<string[]>([])
  const [endPick, setEndPick] = useState<string | null | undefined>(undefined)
  // The goal step has its own sticky Continue: the phone tab bar must not cover it.
  useHideTabBar(start !== null && !laptop)

  useEffect(() => {
    let alive = true
    void loadProductEntities()
      .then((rows) => { if (alive) setProducts(rows.filter((r) => r.archivedAt === null && (r.name ?? '').trim() !== '')) })
      .catch(() => { if (alive) setProducts(null) })
    void loadBrands()
      .then((b) => { if (alive) setBrands(b.filter((x) => x.confirmed && (x.name ?? '').trim() !== '').map((x) => ({ id: x.id, name: x.name }))) })
      .catch(() => { /* brands are optional here */ })
    void loadOpenIdeas().then((rows) => { if (alive) setIdeas(rows) })
    void readCreatorCtas().then((c) => { if (alive) setEndings(pickableEndings(c)) })
    return () => { alive = false }
  }, [])

  // Owner, 9 Dec: review-only products are hidden (the server refuses them as a subject).
  const pickable = (products ?? []).filter((p) => p.relationship !== 'REVIEW_ONLY')
  const own = pickable.filter((p) => p.relationship === 'OWN_PRODUCT' || p.relationship === 'OWN_SERVICE' || !p.relationship)
  const others = pickable.filter((p) => !own.includes(p))
  const out = !!profile && videosFromCredits(profile?.credits ?? 0) <= 0

  const pickStart = (s: CreateStart) => {
    if (s === 'gallery') { void recordEntryDoor({ door: 'browse', source: 'chosen', offered: ALL_DOORS, text: '' }); nav('/gallery'); return }
    setStart(s)
    setScreen('source')
    setLen(null)
    // "My product" pre-selects Sell; she can change it.
    if (s === 'product' && !goalId) setGoalId('sell')
  }

  const frame = (step: 1 | 2, children: React.ReactNode, foot?: React.ReactNode) => (
    <div className="page-glow relative min-h-[100dvh] overflow-clip text-cream">
      <main className="relative mx-auto flex w-full max-w-[560px] flex-col gap-6 px-4 pb-[calc(env(safe-area-inset-bottom)+160px)] pt-4 md:max-w-[640px] md:pt-10">
        <CreateStrip step={step} />
        {children}
        {foot}
      </main>
    </div>
  )

  if (start === null) {
    return frame(1, <>
      <h1 className="m-0 text-[26px] font-extrabold leading-[1.15] tracking-[-0.03em] md:text-[32px]">What are you starting from?</h1>
      <div className="flex flex-col gap-3" data-testid="create-starts">
        {STARTS.map(({ id, label, blurb, icon: Icon }) => (
          <button
            key={id}
            type="button"
            data-testid={`start-${id}`}
            onClick={() => pickStart(id)}
            className={cn(tap, 'flex min-h-[72px] w-full items-center gap-4 rounded-[20px] border border-white/10 bg-[#13131A] px-4 py-4 text-left font-[inherit] text-cream')}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-white/[0.06]"><Icon className="h-5 w-5" /></span>
            <span className="flex min-w-0 flex-col gap-1">
              <b className="text-[17px]">{label}</b>
              <span className="text-[13.5px] leading-[1.4] text-sand-muted">{blurb}</span>
            </span>
          </button>
        ))}
      </div>
    </>)
  }

  const isVideo = start === 'video' || start === 'gallery'
  const productRequired = start === 'product' || (!!goalId && PRODUCT_REQUIRED.has(goalId))
  const productName = (id: string | null): string => {
    if (!id) return ''
    if (id.startsWith(BRAND_CHOICE_PREFIX)) return brands.find((b) => `${BRAND_CHOICE_PREFIX}${b.id}` === id)?.name ?? ''
    return (pickable.find((p) => p.id === id)?.name ?? '').trim()
  }
  const missingSrc = missingSource({ start, text, productId, len })
  const missingGl = missingGoal({ goalId, productId })
  const ready = missingSrc.length === 0 && missingGl.length === 0 && !out

  const best = bestEnding(goalId, endings, text)
  const ending = chosenEnding({ goal: goalId, endings, topic: text, picked: endPick })

  const go = async () => {
    if (!ready) return
    const t = text.trim()
    if (isVideo) {
      setChecking(true)
      try {
        const norm = (u: string) => u.trim().replace(/[/?#]+$/, '').toLowerCase()
        const existing = (await listGenerations()).find((g) => g.reference_url && norm(g.reference_url) === norm(t))
        if (existing && dup !== existing.id) { setDup(existing.id); setChecking(false); return }
      } catch { /* never block on a failed lookup */ }
      setChecking(false)
    }
    proceed()
  }
  const proceed = (o: { regenerate?: boolean } = {}) => {
    const door = DOOR[start]
    const t = text.trim()
    void recordEntryDoor({ door, source: 'chosen', offered: ALL_DOORS, text: t || productName(productId) })
    // She started from one of her ideas (edited or not): it is used, so it leaves the list.
    if (start === 'idea' && ideaId) void markIdeaUsed(ideaId)
    const setup: FlowSetup = {
      start: FLOW_START[start],
      ...(start === 'idea' ? { reference_note: t } : {}),
      ...(isVideo ? { reference_url: t } : {}),
      selected_product_id: productId,
      goal: (goalId ?? 'decide') as FlowGoal,
      target_seconds: len ?? 60,
      ...(o.regenerate ? { regenerate: true } : {}),
      ...(ending !== undefined ? { cta: ending } : {}),
    }
    saveLast({ start, goalId, len })
    nav('/v2/building', { state: { setup } })
  }

  const pickIdea = (i: CreatorIdea) => {
    setIdeaId(i.id)
    setText(ideaText(i))
    const g = goalForIdea(i)
    if (g && !goalId) setGoalId(g)
    if (i.product_id && !productId && pickable.some((p) => p.id === i.product_id)) setProductId(i.product_id)
  }
  const hideIdea = (id: string) => {
    setIdeas((prev) => prev.filter((x) => x.id !== id))
    if (ideaId === id) setIdeaId(null)
    void dismissIdea(id)
  }

  const row = (on: boolean) => cn(tap, 'flex w-full items-center gap-3 rounded-[14px] border px-4 py-3 text-left font-[inherit] text-[15px] text-cream',
    on ? 'border-coral bg-[rgba(255,91,123,0.10)]' : 'border-white/10 bg-row')
  const chip = (on: boolean) => cn(tap, 'rounded-full border px-4 py-3 font-[inherit] text-[14.5px] font-semibold',
    on ? 'border-cream bg-cream text-ink' : 'border-white/10 bg-row text-cream')
  // Owner 13 Dec (canvas frame 4): grouped by what it is, with a type tag and
  // icon. The icon, tag and disclosure line come from lib/productKind, shared
  // with the laptop "Brands & products" page.
  const productRow = (id: string, name: string, sub: string, kind: ProductKind, warn = false) => (
    <button key={id} type="button" role="radio" aria-checked={productId === id} data-testid={`product-${id}`}
      onClick={() => setProductId(productId === id && !productRequired ? null : id)} className={row(productId === id)}>
      <ProductKindIcon kind={kind} />
      <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
        <span className="flex min-w-0 items-center gap-2"><span className="truncate font-semibold">{name}</span><ProductKindTag kind={kind} /></span>
        {sub && <span className={cn('text-[12.5px]', warn ? 'text-amber' : 'text-label')}>{sub}</span>}
      </span>
    </button>
  )
  const groupLabel = (t: string) => <span className="mt-1 text-[11px] font-bold uppercase tracking-[0.08em] text-label">{t}</span>

  const productSection = (title: string, required: boolean, hint?: string, headless = false) => (
    <section className="flex flex-col gap-3" aria-label="Product">
      {!headless && (
        <div className="flex items-baseline justify-between gap-3">
          <b className="text-[18px]">{title}</b>
          <span className={cn('text-[12.5px] font-semibold', required ? 'text-coral-soft' : 'text-label')}>{required ? 'Required' : 'Optional'}</span>
        </div>
      )}
      {hint && <span className="-mt-1 text-[13.5px] text-sand-muted">{hint}</span>}
      {products === null ? (
        <p className="m-0 text-[14px] text-sand-muted">We could not read your products just now. <button type="button" onClick={() => nav('/products')} className="border-0 bg-transparent p-0 font-[inherit] text-coral-soft underline">Open your library</button></p>
      ) : (
        <div role="radiogroup" aria-label="Which product?" className="flex flex-col gap-2" data-testid="product-list">
          {brands.length > 0 && groupLabel('Your business')}
          {brands.map((b) => productRow(`${BRAND_CHOICE_PREFIX}${b.id}`, b.name, 'The whole business, not one item', 'brand'))}
          {own.length > 0 && groupLabel('Yours to sell')}
          {own.map((p) => {
            const offer = (p.offer ?? '').trim()
            return productRow(p.id, (p.name ?? '').trim(), offer || NO_PRICE_LINE, productKindOf(p), !offer)
          })}
          {others.length > 0 && groupLabel('You promote')}
          {others.map((p) => {
            const kind = productKindOf(p)
            return productRow(p.id, (p.name ?? '').trim(), KIND_PROMISE[kind] ?? '', kind)
          })}
          {pickable.length === 0 && brands.length === 0 && (
            <p className="m-0 text-[14px] text-sand">Nothing in your library yet. Add it once and Twin knows what it may say about it.</p>
          )}
        </div>
      )}
      <button type="button" onClick={() => setAddOpen(true)} className={cn(tap, 'rounded-[14px] border border-dashed border-white/20 bg-transparent px-4 font-[inherit] text-[15px] font-semibold text-sand-soft')}>+ Add a product or deal</button>
    </section>
  )

  const addDialog = addOpen && (
    <AddProductDialog
      ownerId={session?.user?.id ?? null}
      brandId={brands.length === 1 ? brands[0].id : null}
      onClose={() => setAddOpen(false)}
      onAdded={(p) => { setAddOpen(false); setProducts((prev) => [...(prev ?? []), p]); setProductId(p.id) }}
    />
  )
  const backBtn = (label: string, to: () => void) => (
    <button type="button" onClick={to} className={cn(tap, 'flex w-fit items-center gap-1 border-0 bg-transparent p-0 font-[inherit] text-[14px] text-label')}>
      <ChevronLeft className="h-4 w-4" /> {label}
    </button>
  )
  const footer = (note: string[], label: string, onClick: () => void, disabled: boolean, testid: string) => (
    <div className="fixed inset-x-0 bottom-0 z-[45] border-t border-white/10 bg-ink/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 md:static md:border-0 md:bg-transparent md:p-0">
      <div className="mx-auto flex max-w-[640px] flex-col gap-2">
        {note.length > 0 && <span className="text-[13px] text-label" data-testid="still-needed">Still needed: {note.join(', ')}.</span>}
        <button type="button" data-testid={testid} onClick={onClick} disabled={disabled}
          className={cn(tap, 'ob-cta ob-gbtn w-full rounded-[14px] border-0 px-6 py-4 font-[inherit] text-[16px] font-bold text-ink', disabled && 'cursor-not-allowed opacity-40')}>
          {label}
        </button>
      </div>
    </div>
  )

  const endingSection = (
    endings.length > 0 && (
      <section className="flex flex-col gap-3" aria-label="End this video with">
        <div className="flex items-baseline justify-between gap-3">
          <b className="text-[18px]">End this video with</b>
          <span className="text-[12.5px] text-label">From your videos</span>
        </div>
        <div role="radiogroup" aria-label="End this video with" className="flex flex-col gap-2" data-testid="ending-list">
          {[...endings, null].map((e) => {
            const on = ending === e
            return (
              <button key={e ?? 'none'} type="button" role="radio" aria-checked={on} onClick={() => setEndPick(e)} className={row(on)}>
                <span aria-hidden className={cn('h-[18px] w-[18px] shrink-0 rounded-full', on ? 'border-[5px] border-coral' : 'border-[1.5px] border-white/30')} />
                <span className="min-w-0 flex-1">{e ?? 'No ask'}</span>
                {e !== null && e === best && <span className="shrink-0 text-[11.5px] font-bold text-teal">Best fit</span>}
              </button>
            )
          })}
        </div>
        {ending === undefined && <span className="text-[13px] text-label">Twin picks the one that fits best.</span>}
      </section>
    )
  )
  const alerts = (
    <>
      {dup && (
        <div role="alert" className="flex flex-col gap-2 rounded-[14px] border border-white/10 bg-row p-4">
          <b>You already made a script from this link.</b>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => nav(`/result/${dup}`)} className={chip(false)}>Open it</button>
            <button type="button" onClick={() => { setDup(null); proceed({ regenerate: true }) }} className={chip(false)}>Make a new version</button>
          </div>
        </div>
      )}
      {out && (
        <p role="alert" className="m-0 text-[14px] text-amber-soft">You’ve used your free videos. <button type="button" onClick={() => nav('/billing')} className="border-0 bg-transparent p-0 font-[inherit] text-coral-soft underline">See plans</button></p>
      )}
    </>
  )

  // ---- Laptop: ONE centred card, numbered steps (owner's desktop design, 16 Dec) ----
  if (laptop) {
    const last = readLast()
    const useLast = () => {
      if (!last) return
      if (last.start === 'gallery') return
      setStart(last.start)
      if (last.goalId) setGoalId(last.goalId)
      if (last.len !== null && (last.len !== 'same' || last.start === 'video')) setLen(last.len as Len)
    }
    const tabs: ReadonlyArray<{ id: CreateStart; label: string; icon: React.ComponentType<{ className?: string }> }> = [
      { id: 'video', label: 'A video I liked', icon: Link2 },
      { id: 'idea', label: 'My own idea', icon: Lightbulb },
      { id: 'product', label: 'Brand or product', icon: Package },
      { id: 'gallery', label: 'A style from my niche', icon: Compass },
    ]
    const stepHead = (n: number, title: string, required: boolean) => (
      <div className="flex items-center gap-3">
        <span className="grid h-6 w-6 place-items-center rounded-[7px] bg-[rgba(255,179,71,0.14)] text-[12px] font-bold text-amber">{n}</span>
        <b className="text-[17px]">{title}</b>
        <span className={cn('rounded-full px-2 py-[2px] text-[11.5px] font-bold', required ? 'bg-[rgba(255,91,123,0.14)] text-coral-soft' : 'bg-white/[0.06] text-label')}>{required ? 'Required' : 'Optional'}</span>
      </div>
    )
    const stillNeeded = missingFor({ start, text, goalId, productId, len })
    const goalChosen = GOALS.find((g) => g.id === goalId)
    return <>{addDialog}
      <div className="page-glow relative min-h-[100dvh] overflow-clip text-cream" data-testid="create-laptop">
        <main className="relative mx-auto flex w-full max-w-[900px] flex-col gap-6 px-8 pb-16 pt-10">
          <CreateStrip step={1} />
          <div className="flex flex-col gap-2">
            <h1 className="m-0 text-[36px] font-extrabold leading-[1.1] tracking-[-0.03em]">What are we making today?</h1>
            <p className="m-0 text-[15px] text-sand-muted">Pick what the video is about, what it’s for, and how long.</p>
          </div>
          <div role="tablist" aria-label="Start from" data-testid="create-starts" className="grid grid-cols-4 gap-1 rounded-[18px] border border-white/10 bg-[#13131A] p-1">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" role="tab" aria-selected={start === id} data-testid={`start-${id}`} onClick={() => pickStart(id)}
                className={cn(tap, 'flex items-center justify-center gap-2 rounded-[14px] border-0 px-3 font-[inherit] text-[14.5px] font-semibold',
                  start === id ? 'ob-cta ob-gbtn text-ink' : 'bg-transparent text-cream')}>
                <Icon className="h-4 w-4" />{label}
              </button>
            ))}
          </div>

          <section className="flex flex-col gap-7 rounded-[24px] border border-white/10 bg-[#13131A] p-8">
            <div className="flex flex-col gap-3">
              {start === 'product' ? (
                <>
                  <div className="flex items-center justify-between">{stepHead(1, 'What’s it about?', true)}
                    <Link to="/brain/knows" className="text-[13.5px] text-sand-muted no-underline">Edit what Twin knows</Link></div>
                  {productSection('', true, undefined, true)}
                </>
              ) : start === 'idea' ? (
                <>
                  {stepHead(1, 'What’s your idea?', true)}
                  <div className="relative">
                    <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} data-testid="idea-box" aria-label="Your idea"
                      placeholder="A line or two, however it comes out."
                      className="w-full rounded-[16px] border border-white/10 bg-row p-4 pr-16 font-[inherit] text-[16px] text-cream placeholder:text-label" />
                    <MicButton value={text} onChange={setText} className="absolute bottom-3 right-3" />
                  </div>
                  {ideas.length > 0 && (
                    <div className="flex flex-col overflow-hidden rounded-[16px] border border-white/10 bg-row" data-testid="ideas">
                      {ideas.map((i, n) => (
                        <div key={i.id} className={cn('flex items-center', n > 0 && 'border-t border-white/[0.06]', ideaId === i.id && 'bg-[rgba(255,91,123,0.10)]')}>
                          <button type="button" data-testid={`idea-${i.id}`} aria-pressed={ideaId === i.id} onClick={() => pickIdea(i)}
                            className={cn(tap, 'flex min-w-0 flex-grow flex-col gap-[2px] border-0 bg-transparent py-3 pl-4 pr-1 text-left font-[inherit] text-cream')}>
                            <span className="break-words text-[15.5px] font-semibold leading-snug">{i.title}</span>
                            <span className="truncate text-[13px] text-sand">{i.why || i.premise}</span>
                          </button>
                          <button type="button" data-testid={`idea-hide-${i.id}`} aria-label="Hide this idea" onClick={() => hideIdea(i.id)}
                            className="grid h-11 w-11 shrink-0 place-items-center border-0 bg-transparent font-[inherit] text-[18px] text-label">×</button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {stepHead(1, 'Which video did you like?', true)}
                  <input type="url" inputMode="url" value={text} onChange={(e) => { setText(e.target.value); setDup(null) }} data-testid="link-box" aria-label="The video you liked"
                    placeholder="Paste a TikTok, Instagram or YouTube link"
                    className="min-h-12 w-full rounded-[14px] border border-white/10 bg-row px-4 font-[inherit] text-[16px] text-cream placeholder:text-label" />
                  <span className="text-[13px] text-label">Twin copies its pacing and shape. Every word is yours.</span>
                  {text.trim() !== '' && !(looksLikeLink(text.trim()) && isSupportedReference(text.trim())) && (
                    <span role="alert" className="text-[13.5px] text-amber-soft">That isn’t a TikTok, Instagram or YouTube video link.</span>
                  )}
                </>
              )}
            </div>

            {start !== 'product' && productSection('Attach a product', false, 'Only if the video should mention one. It will not become a sales pitch.')}

            <div className="flex flex-col gap-3">
              {stepHead(2, 'What’s it for?', true)}
              <div role="radiogroup" aria-label="What should it do?" data-testid="goal-list" className="flex flex-wrap gap-2">
                {GOALS.map((g) => (
                  <button key={g.id} type="button" role="radio" aria-checked={goalId === g.id} aria-label={g.label} title={g.hint} onClick={() => setGoalId(g.id)} className={chip(goalId === g.id)}>
                    {g.label}
                  </button>
                ))}
              </div>
              <span className="text-[13.5px] text-sand-muted">{goalChosen ? goalChosen.hint : 'Pick what it’s about first, and the right options show here.'}</span>
            </div>

            {endingSection}

            <div className="flex flex-col gap-3">
              {stepHead(3, 'How long?', true)}
              <div role="radiogroup" aria-label="How long should the video be?" className="flex flex-wrap gap-2">
                {lengthsFor(start).map(([id, label]) => (
                  <button key={String(id)} type="button" role="radio" aria-checked={len === id} onClick={() => setLen(id)} className={chip(len === id)}>{label}</button>
                ))}
              </div>
            </div>

            {last && (
              <button type="button" data-testid="use-last" onClick={useLast} className="w-fit border-0 bg-transparent p-0 font-[inherit] text-[14px] text-sand underline">↺ Use my last choices</button>
            )}

            {alerts}

            <div className="flex items-center justify-between gap-6 rounded-[18px] border border-white/10 bg-ink p-5">
              <div className="flex min-w-0 flex-col gap-1">
                <b className="text-[16px]">{start === 'idea' ? 'An idea.' : start === 'product' ? 'A product video.' : 'A video.'}</b>
                {stillNeeded.length > 0
                  ? <span className="text-[13.5px] text-amber" data-testid="still-needed">Still needed: {stillNeeded.join(', ')}.</span>
                  : <span className="text-[13.5px] text-teal">Ready.</span>}
              </div>
              <button type="button" data-testid="create-continue" onClick={() => void go()} disabled={!ready || checking}
                className={cn(tap, 'ob-cta ob-gbtn shrink-0 rounded-[14px] border-0 px-8 py-4 font-[inherit] text-[16px] font-bold text-ink', (!ready || checking) && 'cursor-not-allowed opacity-40')}>
                {checking ? 'Checking…' : 'Continue →'}
              </button>
            </div>
            <span className="text-[13px] text-label">Nothing is used until you choose an angle.</span>
          </section>
        </main>
      </div></>
  }

  // ---- Step 2: the goal (its own screen) ----
  if (screen === 'goal') {
    return <>{addDialog}{frame(2, <>
      {backBtn(STARTS.find((s) => s.id === start)?.label ?? 'Back', () => setScreen('source'))}
      <h1 className="m-0 text-[26px] font-extrabold leading-[1.15] tracking-[-0.03em]">What should this video do?</h1>
      <div role="radiogroup" aria-label="What should it do?" className="flex flex-col gap-2" data-testid="goal-list">
        {GOALS.map((g) => (
          <button key={g.id} type="button" role="radio" aria-checked={goalId === g.id} aria-label={g.label} onClick={() => setGoalId(g.id)}
            className={cn(row(goalId === g.id), 'min-h-[60px] flex-col items-start gap-[2px]')}>
            <b className="text-[16px]">{g.label}</b>
            <span className="text-[13.5px] text-sand-muted">{g.hint}</span>
          </button>
        ))}
      </div>

      {endingSection}

      {/* A goal that sells needs the thing it sells, and only that goal brings the picker here. */}
      {start !== 'product' && !!goalId && PRODUCT_REQUIRED.has(goalId) && productSection('Which product?', true)}

      {alerts}
    </>, footer(missingGl, checking ? 'Checking…' : 'Continue', () => void go(), !ready || checking, 'create-continue'))}</>
  }

  // ---- Step 1, her own full screen for the start she chose ----
  const title = start === 'idea' ? 'What is your idea?' : isVideo ? 'Which video did you like?' : 'Which thing do you sell?'
  return <>{addDialog}{frame(1, <>
    {backBtn('Back', () => setStart(null))}
    <h1 className="m-0 text-[26px] font-extrabold leading-[1.15] tracking-[-0.03em]">{title}</h1>

    {start === 'idea' && (
      <div className="flex flex-col gap-2">
        <div className="relative">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} data-testid="idea-box" aria-label="Your idea"
            placeholder="A line or two, however it comes out."
            className="w-full rounded-[18px] border border-white/10 bg-row p-4 pr-16 font-[inherit] text-[16px] text-cream placeholder:text-label" />
          <MicButton value={text} onChange={setText} className="absolute bottom-3 right-3" />
        </div>
        <span className="text-[13px] text-label">Type it or tap the mic and say it.</span>
      </div>
    )}
    {start === 'idea' && ideas.length > 0 && (
      <section className="flex flex-col gap-2" aria-label="Ideas for you" data-testid="ideas">
        <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-eyebrow text-label">
          <LogoMark size={16} /> {ideas.some((i) => i.story_label) ? 'Or start from one of your stories' : 'Or start from one of your ideas'}
        </span>
        <div className="flex flex-col overflow-hidden rounded-[18px] border border-white/10 bg-row">
          {ideas.map((i, n) => (
            <div key={i.id} className={cn('flex items-center', n > 0 && 'border-t border-white/[0.06]', ideaId === i.id && 'bg-[rgba(255,91,123,0.10)]')}>
              <button type="button" data-testid={`idea-${i.id}`} aria-pressed={ideaId === i.id} onClick={() => pickIdea(i)}
                className={cn(tap, 'flex min-w-0 flex-grow flex-col gap-[2px] border-0 bg-transparent py-3 pl-4 pr-1 text-left font-[inherit] text-cream')}>
                <span className="break-words text-[15.5px] font-semibold leading-snug">{i.title}</span>
                <span className="truncate text-[13px] text-sand">{i.why || i.premise}</span>
                {i.story_label && <span data-testid={`idea-story-${i.id}`} className="truncate text-[12.5px] font-semibold text-teal">Your story: {i.story_label}</span>}
              </button>
              <button type="button" data-testid={`idea-hide-${i.id}`} aria-label="Hide this idea" title="Hide this idea" onClick={() => hideIdea(i.id)}
                className="grid h-11 w-11 shrink-0 place-items-center border-0 bg-transparent font-[inherit] text-[18px] text-label [touch-action:manipulation]">×</button>
            </div>
          ))}
        </div>
      </section>
    )}
    {isVideo && (
      <label className="flex flex-col gap-2">
        <span className="flex items-center gap-2">
          <input type="url" inputMode="url" value={text} onChange={(e) => { setText(e.target.value); setDup(null) }} data-testid="link-box" aria-label="The video you liked"
            placeholder="Paste a TikTok, Instagram or YouTube link"
            className="min-h-12 w-full rounded-[14px] border border-white/10 bg-row px-4 font-[inherit] text-[16px] text-cream placeholder:text-label" />
        </span>
        <span className="text-[13px] text-label">Twin copies its pacing and shape. Every word is yours.</span>
        {text.trim() !== '' && !(looksLikeLink(text.trim()) && isSupportedReference(text.trim())) && (
          <span role="alert" className="text-[13.5px] text-amber-soft">That isn’t a TikTok, Instagram or YouTube video link.</span>
        )}
      </label>
    )}

    {start === 'product'
      ? productSection('Pick one', true, 'This is what the video is about.')
      : productSection('Attach a product', false, 'Only if the video should mention one. It will not become a sales pitch.')}

    <section className="flex flex-col gap-3" aria-label="How long?">
      <b className="text-[18px]">How long?</b>
      <div role="radiogroup" aria-label="How long should the video be?" className="flex flex-wrap gap-2">
        {lengthsFor(start).map(([id, label]) => (
          <button key={String(id)} type="button" role="radio" aria-checked={len === id} onClick={() => setLen(id)} className={chip(len === id)}>{label}</button>
        ))}
      </div>
    </section>
  </>, footer(missingSrc, 'Continue', () => setScreen('goal'), missingSrc.length > 0, 'create-next'))}</>
}
