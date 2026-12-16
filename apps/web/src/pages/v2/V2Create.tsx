// CREATE — the one flow for every account (owner, 10 Dec 2026).
//
//   1. Start           (this screen)  four big buttons
//   2. What should it do? (this screen) one list for every start, the product
//                                       row and the length
//   3. Questions       (V2Building)   one per screen, skip allowed
//   4. Pick a direction (V2Building)  three cards
//   5. Write           (V2Building)   the only charged step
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
import { Link2, Lightbulb, Package, Compass, ChevronLeft } from 'lucide-react'
import { ProductKindTag } from '../../components/ProductKindIcon'
import { productKindOf, KIND_PROMISE, NO_PRICE_LINE, type ProductKind } from '../../lib/productKind'
import { AddProductPopup } from '../../components/add/AddProductPopup'
import { loadBrandTies, type BrandTie } from '../../lib/productAdd'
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
  { id: 'gallery', label: 'Pick from the Gallery', blurb: 'A video doing well in your niche.', icon: Compass },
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

const tap = 'min-h-12 [touch-action:manipulation]'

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
  const [brands, setBrands] = useState<Array<{ id: string; name: string; website: string | null }>>([])
  const [addOpen, setAddOpen] = useState(false)
  const [brandTies, setBrandTies] = useState<Record<string, BrandTie>>({})
  const [openBrand, setOpenBrand] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [dup, setDup] = useState<string | null>(null)
  const [ideas, setIdeas] = useState<CreatorIdea[]>([])
  const [ideaId, setIdeaId] = useState<string | null>(null)
  // How she ends her videos (her own, from her videos). `endPick` undefined = she has
  // not touched the row, so the best fit for the goal stands; null = "No ask".
  const [endings, setEndings] = useState<string[]>([])
  const [endPick, setEndPick] = useState<string | null | undefined>(undefined)
  // The goal step has its own sticky Continue: the phone tab bar must not cover it.
  useHideTabBar(start !== null)

  useEffect(() => {
    let alive = true
    void loadProductEntities()
      .then((rows) => { if (alive) setProducts(rows.filter((r) => r.archivedAt === null && (r.name ?? '').trim() !== '')) })
      .catch(() => { if (alive) setProducts(null) })
    void loadBrands()
      .then((b) => { if (alive) setBrands(b.filter((x) => x.confirmed && (x.name ?? '').trim() !== '').map((x) => ({ id: x.id, name: x.name, website: x.website ?? null }))) })
    void loadBrandTies().then((t) => { if (alive) setBrandTies(t) })
      .catch(() => { /* brands are optional here */ })
    void loadOpenIdeas().then((rows) => { if (alive) setIdeas(rows) })
    void readCreatorCtas().then((c) => { if (alive) setEndings(pickableEndings(c)) })
    return () => { alive = false }
  }, [])

  // Owner, 9 Dec: review-only products are hidden (the server refuses them as a subject).
  const pickable = (products ?? []).filter((p) => p.relationship !== 'REVIEW_ONLY')
  const own = pickable.filter((p) => p.relationship === 'OWN_PRODUCT' || p.relationship === 'OWN_SERVICE' || !p.relationship)
  const brandIds = new Set(brands.map((b) => b.id))
  const alone = pickable.filter((p) => !p.brandId || !brandIds.has(p.brandId))
  const aloneOwn = alone.filter((p) => own.includes(p))
  const aloneOthers = alone.filter((p) => !own.includes(p))
  const out = !!profile && videosFromCredits(profile?.credits ?? 0) <= 0

  const pickStart = (s: CreateStart) => {
    if (s === 'gallery') { void recordEntryDoor({ door: 'browse', source: 'chosen', offered: ALL_DOORS, text: '' }); nav('/gallery'); return }
    setStart(s)
    setLen(null)
    // "My product" pre-selects Sell; she can change it.
    if (s === 'product' && !goalId) setGoalId('sell')
  }

  if (start === null) {
    return (
      <div className="page-glow relative min-h-[100dvh] overflow-clip text-cream">
        <main className="relative mx-auto flex w-full max-w-[560px] flex-col gap-5 px-4 pb-[calc(env(safe-area-inset-bottom)+120px)] pt-6 md:pt-12">
          <h1 className="m-0 text-[26px] font-bold leading-[1.15] md:text-[32px]">What are you starting from?</h1>
          <div className="flex flex-col gap-3" data-testid="create-starts">
            {STARTS.map(({ id, label, blurb, icon: Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`start-${id}`}
                onClick={() => pickStart(id)}
                className={cn(tap, 'flex min-h-[72px] w-full items-center gap-4 rounded-[18px] border border-white/10 bg-[#131318] px-4 py-4 text-left font-[inherit] text-cream')}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-white/[0.06]"><Icon className="h-5 w-5" /></span>
                <span className="flex min-w-0 flex-col gap-1">
                  <b className="text-[17px]">{label}</b>
                  <span className="text-[13.5px] leading-[1.4] text-sand-muted">{blurb}</span>
                </span>
              </button>
            ))}
          </div>
        </main>
      </div>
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
  const chip = (on: boolean) => cn(tap, 'rounded-[14px] border px-4 py-3 font-[inherit] text-[15px] font-semibold text-cream',
    on ? 'border-coral bg-[rgba(255,91,123,0.10)]' : 'border-white/10 bg-row')
  // Owner 13 Dec (canvas frame 4): grouped by what it is, with a type tag and
  // icon. The icon, tag and disclosure line come from lib/productKind, shared
  // with the laptop "Brands & products" page.
  const avatar = (name: string, tone: 'brand' | 'product') => (
    <span aria-hidden="true" className={cn('flex h-9 w-9 shrink-0 items-center justify-center text-[15px] font-extrabold',
      tone === 'brand' ? 'rounded-[12px] bg-[rgba(255,179,71,0.14)] text-amber' : 'rounded-full bg-white/[0.07] text-sand')}>
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
  const productRow = (id: string, name: string, sub: string, kind: ProductKind, warn = false, nested = false) => (
    <button key={id} type="button" role="radio" aria-checked={productId === id} data-testid={`product-${id}`}
      onClick={() => setProductId(productId === id && !productRequired ? null : id)} className={cn(row(productId === id), nested && 'ml-6 w-[calc(100%-1.5rem)]')}>
      {avatar(name, kind === 'brand' ? 'brand' : 'product')}
      <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
        <span className="flex min-w-0 items-center gap-2"><span className="truncate font-semibold">{name}</span><ProductKindTag kind={kind} /></span>
        {sub && <span className={cn('text-[12.5px]', warn ? 'text-amber' : 'text-label')}>{sub}</span>}
      </span>
    </button>
  )
  const groupLabel = (t: string) => <span className="mt-1 text-[11px] font-bold uppercase tracking-[0.08em] text-label">{t}</span>

  return (
    <div className="page-glow relative min-h-[100dvh] overflow-clip text-cream">
      {addOpen && (
        <AddProductPopup
          ownerId={session?.user?.id ?? null}
          brands={brands}
          brandTies={brandTies}
          brandId={brands.length === 1 ? brands[0].id : null}
          onClose={() => setAddOpen(false)}
          onAdded={(p) => { setAddOpen(false); setProducts((prev) => [...(prev ?? []).filter((x) => x.id !== p.id), p]); setProductId(p.id) }}
        />
      )}
      <main className="relative mx-auto flex w-full max-w-[560px] flex-col gap-7 px-4 pb-[calc(env(safe-area-inset-bottom)+160px)] pt-4 md:pt-10">
        <button type="button" onClick={() => setStart(null)} className={cn(tap, 'flex w-fit items-center gap-1 border-0 bg-transparent p-0 font-[inherit] text-[14px] text-label')}>
          <ChevronLeft className="h-4 w-4" /> {STARTS.find((s) => s.id === start)?.label}
        </button>

        {start === 'idea' && (
          <label className="flex flex-col gap-2">
            <b className="text-[18px]">Your idea</b>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} data-testid="idea-box"
              placeholder="A line or two, however it comes out."
              className="w-full rounded-[14px] border border-white/10 bg-row p-4 font-[inherit] text-[16px] text-cream placeholder:text-label" />
          </label>
        )}
        {start === 'idea' && ideas.length > 0 && (
          <section className="flex flex-col gap-2" aria-label="Ideas for you" data-testid="ideas">
            <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-eyebrow text-label">
              <LogoMark size={16} /> {ideas.some((i) => i.story_label) ? 'Or start from one of your stories' : 'Or start from one of your ideas'}
            </span>
            <div className="flex flex-col overflow-hidden rounded-[16px] border border-white/10 bg-row">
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
            <b className="text-[18px]">The video you liked</b>
            <input type="url" inputMode="url" value={text} onChange={(e) => { setText(e.target.value); setDup(null) }} data-testid="link-box"
              placeholder="Paste a TikTok, Instagram or YouTube link"
              className="min-h-12 w-full rounded-[14px] border border-white/10 bg-row px-4 font-[inherit] text-[16px] text-cream placeholder:text-label" />
            <span className="text-[13px] text-label">Twin copies its pacing and shape. Every word is yours.</span>
            {text.trim() !== '' && !(looksLikeLink(text.trim()) && isSupportedReference(text.trim())) && (
              <span role="alert" className="text-[13.5px] text-amber-soft">That isn’t a TikTok, Instagram or YouTube video link.</span>
            )}
          </label>
        )}

        <section className="flex flex-col gap-3" aria-label="What should it do?">
          <b className="text-[18px]">What should it do?</b>
          <div role="radiogroup" aria-label="What should it do?" className="grid grid-cols-2 gap-2" data-testid="goal-list">
            {GOALS.map((g) => (
              <button key={g.id} type="button" role="radio" aria-checked={goalId === g.id} onClick={() => setGoalId(g.id)} className={chip(goalId === g.id)}>
                {g.label}
              </button>
            ))}
          </div>
        </section>

        {endings.length > 0 && (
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
        )}

        <section className="flex flex-col gap-3" aria-label="Product">
          <div className="flex items-baseline justify-between gap-3">
            <b className="text-[18px]">{start === 'product' ? 'Which product?' : 'Add a product'}</b>
            <span className={cn('text-[12.5px] font-semibold', productRequired ? 'text-coral-soft' : 'text-label')}>
              {productRequired ? 'Required' : 'Optional'}
            </span>
          </div>
          {products === null ? (
            <p className="m-0 text-[14px] text-sand-muted">We could not read your products just now. <button type="button" onClick={() => nav('/products')} className="border-0 bg-transparent p-0 font-[inherit] text-coral-soft underline">Open your library</button></p>
          ) : (
            <div role="radiogroup" aria-label="Which product?" className="flex flex-col gap-2" data-testid="product-list">
              {brands.length > 0 && groupLabel('Brands')}
              {brands.map((b) => {
                const inside = pickable.filter((p) => p.brandId === b.id)
                const open = openBrand === b.id
                const tie = brandTies[b.id] ?? 'own'
                const sub = `The whole brand${inside.length ? ` · ${inside.length} product${inside.length === 1 ? '' : 's'}` : ''}${tie === 'own' ? '' : tie === 'affiliate' ? ' · affiliate' : ' · sponsored'}`
                return (
                  <div key={b.id} className="flex flex-col gap-2" data-testid={`brand-${b.id}`}>
                    <div className="flex items-stretch gap-2">
                      <div className="min-w-0 flex-grow">{productRow(`${BRAND_CHOICE_PREFIX}${b.id}`, b.name, sub, 'brand')}</div>
                      {inside.length > 0 && (
                        <button type="button" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} products in ${b.name}`}
                          onClick={() => setOpenBrand(open ? null : b.id)} className={cn(tap, 'shrink-0 rounded-[14px] border border-white/10 bg-row px-4 font-[inherit] text-[13.5px] font-semibold text-sand-soft')}>
                          {open ? 'Hide' : 'Products'}
                        </button>
                      )}
                    </div>
                    {open && inside.map((p) => {
                      const offer = (p.offer ?? '').trim()
                      return productRow(p.id, (p.name ?? '').trim(), offer || NO_PRICE_LINE, productKindOf(p), !offer, true)
                    })}
                  </div>
                )
              })}
              {aloneOwn.length > 0 && groupLabel('Yours to sell')}
              {aloneOwn.map((p) => {
                const offer = (p.offer ?? '').trim()
                return productRow(p.id, (p.name ?? '').trim(), offer || NO_PRICE_LINE, productKindOf(p), !offer)
              })}
              {aloneOthers.length > 0 && groupLabel('You promote')}
              {aloneOthers.map((p) => {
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

        <section className="flex flex-col gap-3" aria-label="How long?">
          <b className="text-[18px]">How long?</b>
          <div role="radiogroup" aria-label="How long should the video be?" className="flex flex-wrap gap-2">
            {lengthsFor(start).map(([id, label]) => (
              <button key={String(id)} type="button" role="radio" aria-checked={len === id} onClick={() => setLen(id)} className={chip(len === id)}>{label}</button>
            ))}
          </div>
        </section>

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

        <div className="fixed inset-x-0 bottom-0 z-[45] border-t border-white/10 bg-ink/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 md:static md:border-0 md:bg-transparent md:p-0">
          <div className="mx-auto flex max-w-[560px] flex-col gap-2">
            {missing.length > 0 && <span className="text-[13px] text-label" data-testid="still-needed">Still needed: {missing.join(', ')}.</span>}
            <button type="button" data-testid="create-continue" onClick={() => void go()} disabled={!ready || checking}
              className={cn(tap, 'ob-cta ob-gbtn w-full rounded-[14px] border-0 px-6 py-4 font-[inherit] text-[16px] font-bold text-ink', (!ready || checking) && 'cursor-not-allowed opacity-40')}>
              {checking ? 'Checking…' : 'Continue'}
            </button>
          </div>
        </div>
      </main>
    </div>
  )
}
