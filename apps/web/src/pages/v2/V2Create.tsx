// CREATE — the one flow for every account (owner, 10 Dec 2026).
//
//   1. Start           (this screen)  four big buttons
//   2. What should it do? (this screen) one list for every start, the product
//                                       row and the length
//   3. Questions       (V2Flow)       one per screen, skip allowed
//   4. Pick a direction (V2Flow)      three cards
//   5. Write           (V2Flow)       the only charged step
//
// Look: layout A "Bold tiles" (owner, 10 Dec 6:38 PM PKT), pieces in createUi.tsx.
//
// Spec: /mnt/project-files/spec/create-flow-final.md. There is no other Create
// screen and no flag: the old four-door page is gone.
//
// ⚠️ A PRODUCT IS NEVER INFERRED FROM WHAT SHE TYPED. A product build carries
// claim rules and disclosure, so it travels only when she picked it here (or
// from a Library card, `?product=`). Review-only products are hidden: the server
// refuses them as a subject.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Link2, Lightbulb, Package, LayoutGrid, Check, Plus } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { CreatePage, StepHeader, MainButton, Sheet, SoFar, tap, hairline, eyebrow, titleCls } from './createUi'
import { AddProductDialog } from '../../components/CreateProductDialogs'
import { useAuth } from '../../context/AuthContext'
import { listGenerations, loadProductEntities, loadBrands, BRAND_CHOICE_PREFIX } from '../../lib/api'
import type { ProductEntityRecord } from '../../lib/api'
import { videosFromCredits } from '../../lib/brand'
import { recordEntryDoor } from '../../lib/entryDoors'
import {
  looksLikeLink, ALL_DOORS, isSupportedReference,
  type EntryDoor, type TargetSeconds,
} from '@twinai/shared'
import '../../styles/app.css'
import { cn } from '../../lib/cn'
import { GOALS_NEEDING_PRODUCT, type FlowSetup, type FlowGoal } from '../../lib/createFlowV1'

/** The four starts. Gallery is "a video I liked" with the link filled in. */
export type CreateStart = 'idea' | 'video' | 'gallery' | 'product'

export const STARTS: ReadonlyArray<{ id: CreateStart; label: string; blurb: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'idea', label: 'My idea', blurb: 'A line or two in your own words.', icon: Lightbulb },
  { id: 'video', label: 'A video I liked', blurb: 'Paste a link. Twin copies the pacing, never the words.', icon: Link2 },
  { id: 'gallery', label: 'Gallery', blurb: 'A video doing well in your niche.', icon: LayoutGrid },
  { id: 'product', label: 'My product', blurb: 'Pick one thing you sell. It is the topic.', icon: Package },
]

/** "What should it do?" — ONE list for every start; ids are the contract's goals (the server maps them). */
export const GOALS: ReadonlyArray<{ id: FlowGoal; label: string }> = [
  { id: 'sell', label: 'Sell' },
  { id: 'leads', label: 'Get leads' },
  { id: 'teach', label: 'Teach' },
  { id: 'story', label: 'Tell my story' },
  { id: 'conversation', label: 'Start a conversation' },
  { id: 'decide', label: 'Let Twin decide' },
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

/** What she still has to choose before Continue, in plain words. */
export function missingFor(o: { start: CreateStart; text: string; goalId: string | null; productId: string | null; len: Len | null }): string[] {
  const t = o.text.trim()
  const isVideo = o.start === 'video' || o.start === 'gallery'
  return [
    o.start === 'idea' && t.replace(/[^a-z]/gi, '').length < 10 ? 'your idea' : null,
    isVideo && !(looksLikeLink(t) && isSupportedReference(t)) ? 'a TikTok, Instagram or YouTube link' : null,
    o.start === 'product' && !o.productId ? 'a product' : null,
    !o.goalId ? 'what it should do' : null,
    o.goalId && PRODUCT_REQUIRED.has(o.goalId) && !o.productId ? 'a product' : null,
    o.len === null ? 'a length' : null,
  ].filter((x, i, a): x is string => !!x && a.indexOf(x) === i)
}


export default function V2Create() {
  const nav = useNavigate()
  const { profile, session } = useAuth()
  const [params] = useSearchParams()
  const refParam = params.get('ref')
  const productParam = params.get('product')
  const refIsLink = !!refParam && looksLikeLink(refParam)
  const [start, setStart] = useState<CreateStart | null>(
    refParam ? (refIsLink ? (params.get('from') === 'gallery' ? 'gallery' : 'video') : 'idea') : productParam ? 'product' : null)
  const [text, setText] = useState(refParam ?? '')
  const [goalId, setGoalId] = useState<FlowGoal | null>(productParam ? 'sell' : null)
  const [productId, setProductId] = useState<string | null>(productParam)
  const [len, setLen] = useState<Len | null>(null)
  const [products, setProducts] = useState<ProductEntityRecord[] | null>([])
  const [brands, setBrands] = useState<Array<{ id: string; name: string }>>([])
  const [addOpen, setAddOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [dup, setDup] = useState<string | null>(null)
  // The idea or link opens as a sheet; on first arrival with nothing typed it opens straight away.
  const [editing, setEditing] = useState<'text' | 'product' | null>(null)

  useEffect(() => {
    let alive = true
    void loadProductEntities()
      .then((rows) => { if (alive) setProducts(rows.filter((r) => r.archivedAt === null && (r.name ?? '').trim() !== '')) })
      .catch(() => { if (alive) setProducts(null) })
    void loadBrands()
      .then((b) => { if (alive) setBrands(b.filter((x) => x.confirmed && (x.name ?? '').trim() !== '').map((x) => ({ id: x.id, name: x.name }))) })
      .catch(() => { /* brands are optional here */ })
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
    setLen(null)
    // "My product" pre-selects Sell; she can change it.
    if (s === 'product' && !goalId) setGoalId('sell')
    if (s === 'product' ? !productId : text.trim() === '') setEditing(s === 'product' ? 'product' : 'text')
  }

  if (start === null) {
    return (
      <CreatePage wide testid="create-start">
        <Logo />
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[36px] font-bold leading-[1.1] tracking-[-0.02em] lg:text-[44px]">What are you starting from?</h1>
          <p className="m-0 text-[16px] text-sand">Pick what you have right now.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="create-starts">
          {STARTS.map(({ id, label, blurb, icon: Icon }) => {
            const hero = id === 'idea'
            return (
              <button key={id} type="button" data-testid={`start-${id}`} onClick={() => pickStart(id)}
                className={cn(tap, 'flex h-[208px] w-full flex-col justify-between rounded-[24px] p-[18px] text-left font-[inherit] md:h-[240px] lg:h-[260px]',
                  hero ? 'btn-gradient !items-start !justify-between !rounded-[24px] border-0 !p-[18px] text-ink' : cn(hairline, 'bg-ink3 text-cream'))}>
                <span className={cn('flex h-11 w-11 items-center justify-center rounded-full', hero ? 'bg-ink text-cream' : 'bg-white/[.08]')}><Icon className="h-5 w-5" /></span>
                <span className="flex flex-col gap-1">
                  <b className="text-[19px] font-bold leading-[1.2] md:text-[20px]">{label}</b>
                  <span className={cn('text-[13.5px] leading-[1.35]', hero ? 'text-ink/80' : 'text-sand')}>{blurb}</span>
                </span>
              </button>
            )
          })}
        </div>
        <p className="m-0 flex items-center gap-2 text-[13.5px] text-sand"><Check className="h-4 w-4 shrink-0 text-teal" aria-hidden />Free until you tap Write. Writing uses one video.</p>
      </CreatePage>
    )
  }

  const missing = missingFor({ start, text, goalId, productId, len })
  const ready = missing.length === 0 && !out
  const isVideo = start === 'video' || start === 'gallery'
  const productRequired = start === 'product' || (!!goalId && PRODUCT_REQUIRED.has(goalId))
  const productName = (id: string | null): string => {
    if (!id) return ''
    if (id.startsWith(BRAND_CHOICE_PREFIX)) return brands.find((b) => `${BRAND_CHOICE_PREFIX}${b.id}` === id)?.name ?? ''
    return (pickable.find((p) => p.id === id)?.name ?? '').trim()
  }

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
    const setup: FlowSetup = {
      start: FLOW_START[start],
      ...(start === 'idea' ? { reference_note: t } : {}),
      ...(isVideo ? { reference_url: t } : {}),
      selected_product_id: productId,
      goal: (goalId ?? 'decide') as FlowGoal,
      target_seconds: len ?? 60,
      ...(o.regenerate ? { regenerate: true } : {}),
    }
    const display = { [startEyebrow]: start === 'product' ? productName(productId) : t, Goal: goalLabel, Length: lenLabel, Product: productName(productId) }
    nav('/v2/building', { state: { setup, display } })
  }

  const startEyebrow = start === 'idea' ? 'My idea' : start === 'product' ? 'My product' : 'A video I liked'
  const startText = start === 'product' ? productName(productId) : text.trim()
  const lens = lengthsFor(start)
  const lenLabel = lens.find(([id]) => id === len)?.[1] ?? ''
  const goalLabel = GOALS.find((g) => g.id === goalId)?.label ?? ''
  const productNeedLabel = start === 'product' ? 'Needed' : goalId === 'sell' ? 'Needed for Sell' : goalId === 'leads' ? 'Needed for Get leads' : 'Optional'
  const picked = productId ? { name: productName(productId), sub: productSub(productId) } : null
  function productSub(id: string): string {
    if (id.startsWith(BRAND_CHOICE_PREFIX)) return 'The whole business'
    const p = pickable.find((x) => x.id === id)
    if (!p) return ''
    return own.includes(p) ? ((p.offer ?? '').trim() || 'Needs a price first') : 'You promote it for another brand'
  }
  const textOk = start === 'idea' ? text.trim().replace(/[^a-z]/gi, '').length >= 10 : looksLikeLink(text.trim()) && isSupportedReference(text.trim())

  const productRow = (id: string, name: string, sub: string, tag?: string) => {
    const on = productId === id
    return (
      <button key={id} type="button" role="radio" aria-checked={on} data-testid={`product-${id}`}
        onClick={() => { setProductId(on && !productRequired ? null : id); if (!on) setEditing(null) }}
        className={cn(tap, 'flex min-h-[60px] w-full items-center gap-3 rounded-[18px] px-4 py-3 text-left font-[inherit] text-cream',
          on ? 'border-[1.5px] border-coral bg-[#1C0D12]' : cn(hairline, 'bg-ink'))}>
        <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
          <span className="break-words text-[15px] font-semibold">{name}{tag && <span className={cn(eyebrow, 'ml-2 text-stone')}>{tag}</span>}</span>
          {sub && <span className={cn('text-[13.5px]', sub === 'Needs a price first' ? 'text-amber' : 'text-sand')}>{sub}</span>}
        </span>
        {on && <Check className="h-5 w-5 shrink-0 text-coral" aria-hidden />}
      </button>
    )
  }
  const segment = (on: boolean) => cn(tap, 'h-11 flex-1 whitespace-nowrap rounded-full border-0 px-3 font-[inherit] text-[15px] font-semibold',
    on ? 'bg-cream text-ink' : 'bg-transparent text-cream')

  return (
    <CreatePage testid="create-goal" aside={
      <SoFar rows={[[startEyebrow, startText], ['Goal', goalLabel], ['Length', lenLabel], ['Product', picked?.name ?? '']]} />
    }>
      {addOpen && (
        <AddProductDialog
          ownerId={session?.user?.id ?? null}
          brandId={brands.length === 1 ? brands[0].id : null}
          onClose={() => setAddOpen(false)}
          onAdded={(p) => { setAddOpen(false); setProducts((prev) => [...(prev ?? []), p]); setProductId(p.id); setEditing(null) }}
        />
      )}
      <StepHeader step={1} onBack={() => { setStart(null); setEditing(null) }} />

      {start !== 'product' && (
        <div className={cn(hairline, 'flex items-start gap-3 rounded-[18px] bg-ink3 px-4 py-3')} data-testid="start-summary">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className={cn(eyebrow, 'text-sand')}>{startEyebrow}</span>
            <span className={cn('line-clamp-2 break-words text-[15px]', startText ? 'text-cream' : 'text-stone')}>
              {startText || (isVideo ? 'Paste the link' : 'Type your idea')}
            </span>
          </div>
          <button type="button" data-testid="edit-start" onClick={() => setEditing('text')}
            className={cn(tap, 'shrink-0 border-0 bg-transparent px-1 font-[inherit] text-[15px] font-semibold text-coral')}>Edit</button>
        </div>
      )}
      {isVideo && text.trim() !== '' && !textOk && (
        <p role="alert" className="m-0 -mt-3 text-[13.5px] text-amber">That isn’t a TikTok, Instagram or YouTube video link.</p>
      )}

      <section className="flex flex-col gap-3" aria-label="What should it do?">
        <h1 className={titleCls}>What should it do?</h1>
        <div role="radiogroup" aria-label="What should it do?" className="grid grid-cols-2 gap-[10px]" data-testid="goal-list">
          {GOALS.map((g) => {
            const on = goalId === g.id
            return (
              <button key={g.id} type="button" role="radio" aria-checked={on} onClick={() => setGoalId(g.id)}
                className={cn(tap, 'h-[54px] rounded-[18px] px-3 font-[inherit] text-[15px] leading-[1.15]',
                  on ? 'border-0 bg-cream font-semibold text-ink' : g.id === 'decide' ? 'border border-dashed border-white/30 bg-transparent text-cream' : cn(hairline, 'bg-ink3 text-cream'))}>
                {g.label}
              </button>
            )
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-label="Product">
        <div className="flex items-baseline justify-between gap-3">
          <b className="text-[17px]">Product</b>
          <span className={cn('text-[13.5px] font-semibold', productRequired ? 'text-coral' : 'text-sand')} data-testid="product-need">{productNeedLabel}</span>
        </div>
        <button type="button" data-testid="product-row" onClick={() => setEditing('product')}
          className={cn(tap, 'flex h-[68px] w-full items-center gap-3 rounded-[18px] bg-ink3 px-3 text-left font-[inherit] text-cream',
            productRequired && !productId ? 'border border-coral' : hairline)}>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-white/[.08]">{picked ? <Package className="h-5 w-5" /> : <Plus className="h-5 w-5" />}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[15px] font-semibold">{picked ? picked.name : 'Add a product'}</span>
            {picked?.sub && <span className={cn('truncate text-[13.5px]', picked.sub === 'Needs a price first' ? 'text-amber' : 'text-sand')}>{picked.sub}</span>}
          </span>
          {picked && <span className="shrink-0 px-1 text-[15px] font-semibold text-coral">Change</span>}
        </button>
      </section>

      <section className="flex flex-col gap-3" aria-label="How long?">
        <b className="text-[17px]">How long?</b>
        <div role="radiogroup" aria-label="How long should the video be?" className={cn(hairline, 'flex gap-1 rounded-full bg-ink3 p-1')}>
          {lens.map(([id, label]) => (
            <button key={String(id)} type="button" role="radio" aria-checked={len === id} data-testid={`length-${id}`} onClick={() => setLen(id)} className={segment(len === id)}>{label}</button>
          ))}
        </div>
      </section>

      {dup && (
        <div role="alert" className={cn(hairline, 'flex flex-col gap-2 rounded-[18px] bg-ink3 p-4')}>
          <b className="text-[15px]">You already made a script from this link.</b>
          <div className="flex flex-wrap gap-4">
            <button type="button" onClick={() => nav(`/result/${dup}`)} className={cn(tap, 'border-0 bg-transparent p-0 font-[inherit] text-[15px] font-semibold text-coral')}>Open it</button>
            <button type="button" onClick={() => { setDup(null); proceed({ regenerate: true }) }} className={cn(tap, 'border-0 bg-transparent p-0 font-[inherit] text-[15px] font-semibold text-cream')}>Make a new version</button>
          </div>
        </div>
      )}
      {out && (
        <p role="alert" className="m-0 text-[14px] text-amber">You’ve used your free videos. <button type="button" onClick={() => nav('/billing')} className="border-0 bg-transparent p-0 font-[inherit] text-coral underline">See plans</button></p>
      )}

      <div className="mt-auto flex flex-col gap-2">
        {missing.length > 0 && <span className="text-[13.5px] text-sand" data-testid="still-needed">Still needed: {missing.join(', ')}.</span>}
        <MainButton data-testid="create-continue" onClick={() => void go()} disabled={!ready || checking}>
          {checking ? 'Checking…' : 'Continue'}
        </MainButton>
      </div>

      <Sheet open={editing === 'text'} title={start === 'idea' ? 'Your idea' : 'The video you liked'} onClose={() => setEditing(null)}>
        {start === 'idea' ? (
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} data-testid="idea-box" autoFocus
            placeholder="A line or two, however it comes out."
            className={cn(hairline, 'w-full rounded-[18px] bg-ink p-4 font-[inherit] text-[17px] text-cream placeholder:text-stone focus:outline focus:outline-2 focus:outline-coral')} />
        ) : (
          <>
            <input type="url" inputMode="url" value={text} onChange={(e) => { setText(e.target.value); setDup(null) }} data-testid="link-box" autoFocus
              placeholder="Paste a TikTok, Instagram or YouTube link"
              className={cn(hairline, 'h-14 w-full rounded-[18px] bg-ink px-4 font-[inherit] text-[17px] text-cream placeholder:text-stone focus:outline focus:outline-2 focus:outline-coral')} />
            <span className="text-[13.5px] text-sand">Twin copies its pacing and shape. Every word is yours.</span>
          </>
        )}
        <MainButton pinned={false} data-testid="text-done" disabled={!textOk} onClick={() => setEditing(null)}>Done</MainButton>
      </Sheet>

      <Sheet open={editing === 'product'} title={start === 'product' ? 'Which product?' : 'Pick a product'} onClose={() => setEditing(null)}>
        {products === null ? (
          <p className="m-0 text-[14px] text-sand">We could not read your products just now. <button type="button" onClick={() => nav('/products')} className="border-0 bg-transparent p-0 font-[inherit] text-coral underline">Open your library</button></p>
        ) : (
          <div role="radiogroup" aria-label="Which product?" className="flex flex-col gap-2" data-testid="product-list">
            {brands.map((b) => productRow(`${BRAND_CHOICE_PREFIX}${b.id}`, b.name, 'The whole business'))}
            {own.map((p) => productRow(p.id, (p.name ?? '').trim(), (p.offer ?? '').trim() || 'Needs a price first'))}
            {others.map((p) => productRow(p.id, (p.name ?? '').trim(), 'You promote it for another brand', p.relationship === 'SPONSOR' ? 'SPONSORED' : p.relationship === 'AFFILIATE' ? 'AFFILIATE' : undefined))}
            {pickable.length === 0 && brands.length === 0 && (
              <p className="m-0 text-[14px] text-sand">Nothing in your library yet. Add it once and Twin knows what it may say about it.</p>
            )}
          </div>
        )}
        <button type="button" onClick={() => setAddOpen(true)} className={cn(tap, 'flex h-12 items-center justify-center gap-2 rounded-[18px] border border-dashed border-white/30 bg-transparent font-[inherit] text-[15px] font-semibold text-cream')}><Plus className="h-4 w-4" />Add a product</button>
      </Sheet>
    </CreatePage>
  )
}
