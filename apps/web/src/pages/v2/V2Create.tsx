// Screen 1 — Create / Remix Input. One job: get the user's starting point and go.
// ONE responsive layout serves phone and desktop alike — a single focused column
// on the brand canvas, so the phone experience is the same studio page as
// desktop, just narrower. No separate phone wizard. PRODUCT_VISION §7.
//
// ── ⚠️ FOUR DOORS, AND ONLY ONE OF THEM WAS EVER LIT ──────────────────────
//
// This screen has always accepted two different starting points and advertised
// one. `/^https?:\/\//` sent the text to `reference_url` and everything else to
// `reference_note` — two genuinely different builds, chosen by a regex the
// creator never saw, under a heading that said "Paste a reference you wish
// you'd made" and a placeholder that said "Paste a video link…". A creator with
// an idea and no reference was looking at a screen that appeared to have
// nothing for them, and the note path has been live and unmentioned since it
// shipped (documented at generate-blueprint/index.ts:3794).
//
// The doors are now named. The text can still MOVE the door — pasting a link
// still lands you on Reference — but it does so visibly, and a stated choice is
// never overridden by what was typed afterwards.
//
// ⚠️⚠️ AND PRODUCT IS NEVER INFERRED FROM WHAT THEY TYPED. Typing "my collagen
// serum" must not put a creator into a build that treats them as the seller: a
// product build inherits claim entitlement, disclosure and evidence rules, and
// a wrong guess there is a legal exposure rather than a cosmetic mis-route.
// Owning a thing is a fact held in the Product Library, and the only safe way
// to learn it is for them to pick it. The rule and its mutation proof live in
// packages/shared/src/entryDoor.ts.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { IdeasForYou, type IdeaRow } from '../../components/IdeasForYou'
import { Link2, Wind, Activity, Flame, SlidersHorizontal, ChevronDown, Lightbulb, Package, Compass } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { listGenerations, loadProductEntities, loadBrands, BRAND_CHOICE_PREFIX } from '../../lib/api'
import type { ProductEntityRecord } from '../../lib/api'
import { videosFromCredits } from '../../lib/brand'
import { recordEntryDoor } from '../../lib/entryDoors'
import {
  readEntryDoor, buildFieldsForDoor, looksLikeLink, ALL_DOORS, relationshipLabel, type EntryDoor,
  DEFAULT_TARGET_SECONDS, shapeFor, type TargetSeconds,
  IDEA_GOAL_TO_VIDEO_GOAL,
} from '@twinai/shared'
import '../../styles/onboarding.css'
import '../../styles/app.css'
import { cn } from '../../lib/cn'

type Tone = 'understated' | 'balanced' | 'punchy'

// ⚠️ FIX 10 (Wave 4). ONE HOME FOR FIDELITY — THE SLIDER USED TO LIVE HERE.
// "How close to the reference" duplicated the always-asked `reference_use`
// question ("How much of the original should Twin keep?", asked on every
// build a screen later) and generate-blueprint fed BOTH into the prompt as
// separate, unreconciled directives. Run D proved they can disagree: this
// slider said "loose" while `reference_use` said "Keep it close", and the
// header showed this slider's answer while the prompt carried both
// instructions at once. `reference_use` is the first-class, always-answered
// control (this one was one tap behind a collapsed "Advanced settings"
// panel most creators never opened) so it is now the ONLY closeness control
// — see `resolveFidelity` in `videoIntent.ts`, which derives the writer's
// fidelity rule from it. Nothing here can disagree with it because nothing
// here asks the question anymore.
// ⚖️ PLAIN ENGLISH, AND THE NOTE NAMES WHAT THE LENGTH BUYS rather than how
// many beats it maps to. "Room for a story" is the difference a creator can
// feel; "six beats" is our word for our problem.
const LENGTHS = [
  { id: 30 as const, label: '30 seconds', note: 'Fast, one idea' },
  { id: 60 as const, label: '60 seconds', note: 'Room for a story' },
  { id: 90 as const, label: '90 seconds', note: 'A full breakdown' },
] as const

const TONE = [
  { id: 'understated', label: 'Understated', note: 'Calm, credible, no hype.', icon: Wind },
  { id: 'balanced', label: 'Balanced', note: 'Natural energy, your default.', icon: Activity },
  { id: 'punchy', label: 'Punchy', note: 'High-energy, bold hooks.', icon: Flame },
] as const

// ── THE DOORS, IN PLAIN ENGLISH ───────────────────────────────────────────
//
// ⚖️ EACH ONE NAMES THE CREATOR'S SITUATION, NOT OUR MECHANISM. "I have a video
// I love" is a thing a person is; "reference_url" is a thing a database has.
// HARD UX RULE — plain everyday English everywhere a creator reads.
//
// ⚠️ AND NOTHING HERE PROMISES A SHORTER SCRIPT FOR LESS INPUT. The copy is
// always "give Twin more and it uses it", never "skip this and get less" —
// which frames the creator's own effort as the thing being taken away.
// ⚠️⚠️ FOUR DOORS INTO ONE ROOM, REPORTED BY THE OWNER. A creator with a
// product AND a thought AND a saved video is looking at four cards that are all
// true at once, and nothing on screen tells her which to click. The old labels
// were noun phrases -- "A video I love", "An idea", "Something I sell",
// "Nothing yet" -- and a noun phrase does not exclude the other three.
//
// ⚖️ SO A MODE IS WHAT SHE BROUGHT, NOT WHAT THE VIDEO IS ABOUT. Written as
// "I ..." sentences, exactly one can be true of her right now, which is what
// makes the choice a choice. A product can appear in ANY door; what Product
// Mode means is that the product is the SUBJECT, and that is what switches on
// claim entitlement and disclosure.
//
// ⚖️ AND EACH CARD SHOWS WHAT COMES OUT, because nobody reads a definition and
// everybody understands an example. `outcome` is one line of the actual result,
// not a second description of the mode.
const DOORS: ReadonlyArray<{
  id: EntryDoor
  label: string
  blurb: string
  /** One line of what this door actually produces. Concrete, never a restatement. */
  outcome: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  {
    id: 'reference',
    label: 'I saw a video I liked',
    blurb: 'Paste the link. Twin keeps its shape and fills it with your story.',
    outcome: 'Same build, your story inside it',
    icon: Link2,
  },
  {
    id: 'idea',
    label: "I've got something to say",
    blurb: 'Say it however it comes out. Twin finds the video inside it.',
    outcome: 'Three videos in that paragraph — pick one',
    icon: Lightbulb,
  },
  {
    id: 'product',
    label: 'I need to talk about something I sell',
    blurb: 'Pick the thing. Twin finds an honest angle and stays inside what you may say.',
    outcome: 'An angle, and the claims you are allowed',
    icon: Package,
  },
  {
    id: 'browse',
    label: "I don't know what to post",
    blurb: "Twin shows what's moving in your niche and asks what you think.",
    outcome: 'A subject, and your take on it',
    icon: Compass,
  },
]

// What the box asks for, per door. The reference door is the only one that
// wants a link, and it is the only one that says so.
//
// ⚠️ WAVE 5.1 — THE IDEA BOX ASKED FOR A HEADLINE AND GOT ONE. Two rows and
// "e.g. why most people warm up wrong…" is a shape: it tells the creator the
// right answer is a tidy one-line topic, so that is what they typed, and the
// writer got a topic where it could have had the person's actual thinking.
//
// ⚖️ THE PLACEHOLDER IS THE FEATURE, not decoration around it. Permission to be
// unfinished has to be given explicitly — "half-thoughts, tangents and 'I don't
// know' are all fine" — because every other text box this creator has ever used
// punished exactly that.
const PROMPT: Record<EntryDoor, { eyebrow: string; placeholder: string; rows: number }> = {
  reference: { eyebrow: 'Reference link', placeholder: 'Paste a video link…', rows: 2 },
  idea: {
    eyebrow: 'Your idea',
    placeholder: "Say it however it comes out — half-thoughts, tangents and “I don't know” are all fine.",
    // ⚖️ SIX ROWS, NOT TWO. The box has to look like it expects paragraphs
    // before anyone will type them; it grows from here as they go.
    rows: 6,
  },
  product: { eyebrow: 'Your product', placeholder: 'Pick a product to talk about…', rows: 2 },
  browse: { eyebrow: 'Nothing yet', placeholder: '', rows: 2 },
}

/** ⚠️ NOT A LIMIT AND NOT A TARGET. Nothing truncates — `buildFieldsForDoor`
 *  passes the whole note through — so this exists only to stop a creator who is
 *  mid-flow from wondering whether they have said too much. It appears once
 *  they are clearly past a one-liner and never counts down toward anything. */
const LONG_ENOUGH_TO_COUNT = 40

function wordCount(text: string): number {
  const t = text.trim()
  return t === '' ? 0 : t.split(/\s+/).length
}

// Pull a starting reference from the acquisition funnels: Gallery's "Remix in my
// voice" passes `?ref=<url>`, and the landing hero stashes a link in the
// `twinai_pending_remix` localStorage key (which survives signup). Consume it
// once so the promise that got the user here actually carries into the flow.
function initialInput(ref: string | null): string {
  if (ref) return ref
  try {
    const pending = localStorage.getItem('twinai_pending_remix')
    if (pending) {
      localStorage.removeItem('twinai_pending_remix')
      return pending
    }
  } catch { /* localStorage unavailable (private mode) — ignore */ }
  return ''
}

export default function V2Create() {
  const nav = useNavigate()
  const { profile } = useAuth()
  const [params] = useSearchParams()
  const [input, setInput] = useState(() => initialInput(params.get('ref')))
  // ── "SOMETHING I SELL" MUST BE A CHOICE, NOT A REDIRECT ──────────────────
  //
  // ⚠️ REPORTED FROM PRODUCTION: "when I click something I sell, pick a
  // product, why does it still take me to the product library and there's no
  // option to choose anything?" The door was a HANDOFF — it navigated to
  // /products and abandoned the build. The creator had said what they wanted to
  // make a video about and was answered with a filing cabinet.
  //
  // ⚖️ SO THE DOOR ANSWERS ITS OWN QUESTION. Picking a product here starts the
  // build with that product chosen, on the same screen, in the same gesture.
  // The library is still one tap away for the creator who has nothing in it —
  // but as an EMPTY-STATE, which is the only case where it was ever the answer.
  const [picking, setPicking] = useState(false)
  // ⚠️⚠️ THE PICK IS HELD HERE, NOT NAVIGATED ON. Choosing a product used to call
  // `nav('/v2/building', …)` with `buildFieldsForDoor('idea', input.trim())` —
  // and a creator who came through the PRODUCT door has typed no idea, so
  // `reference_note` was empty and V2Building's own guard ("No input (e.g.
  // refresh) → go back to Create", line 555) bounced her straight back. That
  // round trip is the black flash people reported: a real navigation, then an
  // immediate `replace` home, with the choice discarded on the way.
  const [chosenProduct, setChosenProduct] = useState<ProductEntityRecord | null>(null)
  const [myProducts, setMyProducts] = useState<ProductEntityRecord[] | null>(null)
  // ⚠️ AUDIT 2026-09-25: the whole brand was selectable in Idea mode but missing
  // here. Brands are offered first, as `brand:<id>` — the id the build screen
  // already resolves (BRAND_CHOICE_PREFIX).
  const [myBrands, setMyBrands] = useState<Array<{ id: string; name: string }>>([])
  useEffect(() => {
    let alive = true
    void loadBrands().then((b) => { if (alive) setMyBrands(b.filter((x) => (x.name ?? '').trim() !== '').map((x) => ({ id: x.id, name: x.name }))) })
      .catch(() => { /* brands are optional here */ })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    let alive = true
    // ⚠️ NULL IS "WE DO NOT KNOW YET", NOT "YOU HAVE NONE". A failed read must
    // not render the empty state, which would tell a creator with a full
    // library that it is empty.
    void loadProductEntities()
      // ⚠️ AUDIT: a nameless "Not named yet" ghost was offered beside real
      // products. An entity with no name cannot be the subject of a script.
      .then((rows) => { if (alive) setMyProducts(rows.filter((r) => r.archivedAt === null && (r.name ?? '').trim() !== '')) })
      .catch(() => { if (alive) setMyProducts(null) })
    return () => { alive = false }
  }, [])
  // ⚠️ null MEANS "THEY HAVE NOT PICKED", WHICH IS NOT THE SAME AS ANY DOOR.
  // Seeding this with the inferred door would make every entry look chosen and
  // destroy the one distinction the impression table exists to record.
  const [picked, setPicked] = useState<EntryDoor | null>(null)
  // The "Ideas for you" card she clicked, so its type, goal, hook and product
  // reach the build instead of only its premise.
  const [pickedIdea, setPickedIdea] = useState<IdeaRow | null>(null)
  const [buildNow, setBuildNow] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [tone, setTone] = useState<Tone>('balanced') // recommended default
  // ⚖️ DEFAULTS TO 60, NOT 30. The twelve measured runs fail by being THIN, so
  // opening on the shortest option would push the common case further in the
  // direction it is already wrong.
  const [target, setTarget] = useState<TargetSeconds>(DEFAULT_TARGET_SECONDS)
  const [checking, setChecking] = useState(false)
  // A generation that already used this exact link — surfaced so we can offer to
  // open it instead of silently spending another remix on a duplicate.
  const [dup, setDup] = useState<{ id: string } | null>(null)
  const remixesLeft = videosFromCredits(profile?.credits ?? 0)

  // The door in force right now: their choice if they made one, otherwise what
  // the text suggests. `source` is what separates the two, and it is the field
  // the old regex could not produce.
  const { door, source } = readEntryDoor({ text: input, chosen: picked })
  const prompt = PROMPT[door]
  // The reference door is the one place a link is required — everywhere else
  // the words ARE the input, so demanding a URL would be a false refusal.
  const needsLink = door === 'reference' && input.trim() !== '' && !looksLikeLink(input)
  // ⚠️ THE TWO DOORS THAT ARE NOT A TEXT BOX. Both send the creator somewhere
  // real — the Product Library and the Gallery — rather than showing a field
  // that cannot answer what they just said about themselves.
  const isHandoff = door === 'product' || door === 'browse'

  // `regenerate`: only "Make a new version". It tells the server this is a fresh
  // script on purpose, so the same-request replay (billing rule 5) must not
  // hand back the one she already has.
  const proceed = (opts: { regenerate?: boolean } = {}) => {
    const t = input.trim()
    // ⚖️ RECORDED AT THE CLICK, NOT AT RENDER. An impression means "a creator
    // went through this door"; writing on render would count someone who opened
    // the studio and left as having taken whichever door the screen opened on.
    void recordEntryDoor({ door, source, offered: ALL_DOORS, text: t })
    nav('/v2/building', {
      // ONE KEY PER CLICK (0119). Minted HERE rather than on the building screen
      // because this is the moment the creator asks for a video — the building
      // screen only carries out the ask, and it remounts. Two deliberate clicks
      // mint two keys and correctly cost two remixes; a remount, a back-and-
      // forward or a refresh reuses this one and costs nothing extra.
      state: {
        ...buildFieldsForDoor(door, t),
        // ⚠️ THE DOOR TRAVELS NOW, AND IT DID NOT BEFORE. The build screen had
        // to infer the mode from whether a link was pasted, which cannot
        // distinguish the product door from the idea door at all — both arrive
        // with no reference. `readEntryDoor` refuses to infer `product` from
        // text for a stated reason (claim entitlement is a legal exposure, not
        // a guess), so the only honest way for the next screen to know is for
        // this one to say.
        door,
        tone,
        // HER EXPLICIT PICK. Rides the request so the server never has to guess
        // which of the three she chose — and `asTarget` refuses anything else.
        target_seconds: target,
        idempotency_key: crypto.randomUUID(),
        ...(opts.regenerate ? { regenerate: true } : {}),
        // ⚠️ THE LIBRARY WAS A LIST, NOT A SELECTOR. It showed a creator every
        // product they own and offered no way to make a video about one — so
        // the way to start a video about a specific product was to start a
        // video and hope the picker asked.
        //
        // ⚖️ CARRIED, NOT DECIDED. This is the creator's own tap on that
        // product's card, so it is an answer, not a default — but the build
        // screen still puts it through `selectProduct`, which refuses it on a
        // video that may not carry a product at all.
        ...(params.get('product') ? { selected_product_id: params.get('product') as string } : {}),
        // ⚠️ ONLY WHILE SHE IS STILL ON THE IDEA DOOR. Switching door after
        // clicking a card means the card no longer describes this video.
        ...(pickedIdea && door === 'idea' ? {
          ...(pickedIdea.goal && IDEA_GOAL_TO_VIDEO_GOAL[pickedIdea.goal] ? { goal: IDEA_GOAL_TO_VIDEO_GOAL[pickedIdea.goal] } : {}),
          ...(pickedIdea.mode ? { idea_mode: pickedIdea.mode } : {}),
          ...(pickedIdea.hook ? { idea_hook: pickedIdea.hook } : {}),
          ...(pickedIdea.product_id ? { idea_product_id: pickedIdea.product_id } : {}),
          ...(pickedIdea.ready && input.trim() === pickedIdea.premise.trim() ? { idea_ready: true } : {}),
        } : {}),
      },
    })
  }

  const go = async () => {
    // The handoff doors do not build; they take the creator to the place that
    // holds what they said they have. Both record the door first, because
    // leaving for the Product Library IS taking the product door.
    if (door === 'product' && chosenProduct === null) {
      // ⚖️ THE DOOR IS RECORDED WHERE IT IS TAKEN, exactly as before — what
      // changed is what happens next, not what we learn from it.
      void recordEntryDoor({ door, source, offered: ALL_DOORS, text: input })
      setPicking(true)
      return
    }
    // ⚠️ A CHOSEN PRODUCT IS ENOUGH TO BUILD ON, AND THE TEXT BOX MAY BE EMPTY.
    // This is the whole product door: she has told us what she has in her hand,
    // and the objective question on the build screen asks what it is for. The
    // idea-mode guard below would refuse this for having no text.
    if (door === 'product' && chosenProduct !== null) {
      nav('/v2/building', {
        state: {
          ...buildFieldsForDoor('product', input.trim() || chosenProduct.name || ''),
          door,
          tone,
          // ⚠️⚠️ THIS BRANCH OMITTED THE LENGTH, AND THAT IS HALF OF WHY PRODUCT
          // MODE HAD NO DURATION CONTROL ON TEN AUDITED RUNS. The main `proceed`
          // path sends `target_seconds: target`; this one — added when the
          // product door started building in place rather than dead-ending in the
          // Library — never did, so `state.target_seconds` arrived undefined and
          // `targetSeconds` fell back to its default on every product build. The
          // other half was the picker being hidden; both are fixed here, because
          // sending a value the creator was never shown is not a control either.
          target_seconds: target,
          selected_product_id: chosenProduct.id,
          idempotency_key: crypto.randomUUID(),
        },
      })
      return
    }
    if (isHandoff) {
      void recordEntryDoor({ door, source, offered: ALL_DOORS, text: input })
      // ⚠️ THIS BRANCH NO LONGER SEES THE PRODUCT DOOR, AND THAT IS THE POINT.
      // This branch used to send it to the Library with a from-studio flag — a
      // better dead end than the plain list, but still a dead end. main now answers the
      // door in place: `door === 'product'` returns above, opening the chooser
      // on this screen and carrying the pick into the build. Only `browse`
      // reaches here, and the Gallery genuinely is where "nothing yet" leads.
      nav('/gallery')
      return
    }
    const t = input.trim()
    if (!t || needsLink) return
    // Only links can be duplicates (a described idea is always fresh). Look for a
    // prior generation off the SAME link and, if found, ask before charging again.
    if (door === 'reference' && looksLikeLink(t)) {
      setChecking(true)
      try {
        const norm = (u: string) => u.trim().replace(/[/?#]+$/, '').toLowerCase()
        const gens = await listGenerations()
        const existing = gens.find((g) => g.reference_url && norm(g.reference_url) === norm(t))
        if (existing) { setDup({ id: existing.id }); setChecking(false); return }
      } catch { /* never block a remix on a failed lookup */ }
      setChecking(false)
    }
    proceed()
  }
  // "Build the draft" on a ready idea: her tap IS the build click, run once the
  // premise has landed in the box so `go` reads it.
  useEffect(() => {
    if (!buildNow || !pickedIdea || input.trim() !== pickedIdea.premise.trim()) return
    setBuildNow(false)
    void go()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildNow, input, pickedIdea])

  // ── Create board (step 1). Tabs are the four doors, in the board's words; the
  // sentence label stays as each tab's accessible name. ──
  const TAB_LABEL: Record<EntryDoor, string> = { reference: 'A video I liked', idea: 'My own idea', product: 'Brand or product', browse: 'Pick from Gallery' }
  const SUB: Record<EntryDoor, string> = {
    reference: 'Paste a video that did well. Twin takes how it’s built. Every word is yours.',
    idea: 'Say it however it comes out. A messy thought is plenty.',
    product: 'Pick what the video is about and how long.',
    browse: 'Pick a video doing well in your niche. Twin takes how it’s built.',
  }
  // Every door but browse builds from this screen. Written as a lookup so the
  // length gate below can still say `door !== 'browse'` in its own words.
  const buildsHere = (['reference', 'idea', 'product'] as EntryDoor[]).includes(door)
  const own = (myProducts ?? []).filter((p) => p.relationship === 'OWN_PRODUCT' || p.relationship === 'OWN_SERVICE' || !p.relationship)
  const others = (myProducts ?? []).filter((p) => !own.includes(p))
  const TAG: Record<string, [string, string]> = { AFFILIATE: ['AFFILIATE', 'text-teal'], SPONSOR: ['SPONSORED', 'text-coral-soft'], REVIEW_ONLY: ['REVIEW', 'text-label'] }
  const productName = chosenProduct ? ((chosenProduct.name ?? '').trim() || 'Not named yet') : ''
  const missing = [
    door === 'product' && !chosenProduct ? 'what it’s about' : null,
    door === 'idea' && !input.trim() ? 'your idea' : null,
    door === 'reference' && (!input.trim() || needsLink) ? 'a video link' : null,
  ].filter(Boolean) as string[]
  const summary = door === 'product'
    ? (chosenProduct ? `A video about ${productName}, ${target}s.` : 'A video.')
    : door === 'idea' ? (input.trim() ? `An idea, ${target}s.` : 'An idea.')
    : (input.trim() && !needsLink ? `A video built like the one you liked, ${target}s.` : 'A video.')
  const Num = ({ n }: { n: number }) => <span className="flex h-6 w-6 items-center justify-center rounded-[8px] bg-[rgba(255,179,71,0.14)] text-[12.5px] font-extrabold text-amber">{n}</span>
  const Req = ({ optional }: { optional?: string }) => optional
    ? <span className="rounded-full bg-white/[0.06] px-2 py-[2px] text-[12px] font-bold text-label">{optional}</span>
    : <span className="rounded-full bg-[rgba(255,91,123,0.12)] px-2 py-[2px] text-[12px] font-bold text-coral-soft">Required</span>
  const Radio = ({ on }: { on: boolean }) => (
    <span className={cn('flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2', on ? 'border-coral' : 'border-white/25')}>
      {on && <span className="h-2 w-2 rounded-full bg-coral" />}
    </span>
  )
  const productCard = (p: ProductEntityRecord, onPick: () => void, tag?: [string, string]) => {
    const on = chosenProduct?.id === p.id
    return (
      <li key={p.id}>
        <button
          type="button"
          role="radio"
          aria-checked={on}
          className={cn('flex min-h-[54px] w-full items-center gap-3 rounded-[12px] border px-3 py-[9px] text-left', on ? 'border-coral bg-[rgba(255,91,123,0.08)]' : 'border-white/[0.08] bg-ink app-hover-row')}
          onClick={onPick}
        >
          <span className="h-8 w-8 shrink-0 rounded-[9px] bg-[linear-gradient(150deg,#3A2A22,#160E0C)]" aria-hidden="true" />
          <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
            <span className="flex items-center gap-2 text-[14.5px] font-semibold text-cream">
              <span className="truncate">{(p.name ?? '').trim() || 'Not named yet'}</span>
              {tag && <span className={cn('shrink-0 text-[12px] font-bold tracking-[.06em]', tag[1])}>{tag[0]}</span>}
            </span>
            <span className="truncate text-[13px] text-label">{relationshipLabel(p.relationship)}</span>
          </span>
          <Radio on={on} />
        </button>
      </li>
    )
  }

  return (
    <>
      {/* Duplicate-link guard: you already remixed this exact link — open it or
          spend a remix on a fresh version, but never a silent double-charge. */}
      {dup && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-ink/75 p-5 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" className="w-full max-w-[560px] rounded-[20px] border border-white/[0.08] bg-[#131318] p-6 text-center">
            <h2 className="m-0 text-[22px] font-bold tracking-[-0.02em]">You already remixed this link</h2>
            <p className="mt-2 text-[14px] leading-[1.55] text-sand-muted">
              Open the remix you already made, or spend one remix to generate a fresh version with new hooks?
            </p>
            <div className="mt-6 flex flex-col gap-[10px]">
              <button type="button" onClick={() => nav(`/result/${dup.id}`)} className="ob-cta ob-gbtn w-full rounded-[12px] border-0 py-[13px] font-[inherit] text-[14.5px] font-bold text-ink">Open my remix</button>
              <button type="button" onClick={() => { setDup(null); proceed({ regenerate: true }) }} className="btn-board-ghost w-full">Make a new version</button>
              <button type="button" onClick={() => setDup(null)} className="min-h-11 w-full border-0 bg-transparent text-[14px] text-label">Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="page-glow relative min-h-[100dvh] overflow-clip leading-[normal] text-cream">
        <div className="relative mx-auto flex w-full max-w-[964px] flex-col gap-[26px] px-5 pb-16 pt-6 md:px-8 md:pt-12">
          <div className="flex flex-col gap-2">
            <h1 className="m-0 text-[28px] font-bold leading-[1.1] tracking-[-0.03em] md:text-[38px]">What are we <span className="ob-grad">making</span> today?</h1>
            <p className="m-0 text-[15px] text-sand-muted">{SUB[door]}</p>
          </div>

          {/* The four doors. All visible, always: a door behind a toggle is a
              door nobody counts, and the impression row records which were on screen. */}
          <div
            role="radiogroup"
            aria-label="What are you starting from?"
            className="-mx-5 flex gap-1 overflow-x-auto rounded-none border-y border-white/[0.06] bg-[#131318] p-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:rounded-[12px] md:border"
          >
            {DOORS.map((d) => {
              const active = door === d.id
              return (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={d.label}
                  title={d.blurb}
                  onClick={() => setPicked(d.id)}
                  className={cn(
                    'flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[9px] border-0 px-3 py-3 font-[inherit] text-[13.5px] font-bold [touch-action:manipulation]',
                    active ? 'ob-gbtn text-ink' : 'bg-transparent text-sand',
                  )}
                >
                  <d.icon className="h-4 w-4" />{TAB_LABEL[d.id]}
                </button>
              )
            })}
          </div>

          {door === 'browse' && (
            <section className="ob-pop flex flex-col items-start gap-4 rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[30px]">
              <p className="m-0 text-[15px] leading-[1.5] text-sand">Tap a video in the Gallery. It opens here in “A video I liked” with the link already in.</p>
              <button type="button" onClick={go} className="ob-cta ob-gbtn min-h-11 rounded-[12px] border-0 px-[22px] py-[13px] font-[inherit] text-[14.5px] font-bold text-ink">Open the Gallery →</button>
            </section>
          )}
          {buildsHere && (
            <section className="ob-pop flex flex-col gap-[30px] rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[30px]">
              {/* 1 · What it's from */}
              {door === 'product' && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-[10px]">
                    <Num n={1} /><span className="text-[16.5px] font-bold">What’s it about?</span><Req />
                    <span className="flex-grow" />
                    <button type="button" onClick={() => nav('/products')} className="border-0 bg-transparent p-0 font-[inherit] text-[14px] text-label">Edit what Twin knows</button>
                  </div>
                  {/* ⚠️ THREE STATES, AND NOT KNOWING IS ONE OF THEM. A failed
                      read must never render as "you have no products". */}
                  {myProducts === null ? (
                    <p className="m-0 text-[14px] text-sand-muted">
                      We could not read your products just now.{' '}
                      <button type="button" className="border-0 bg-transparent p-0 font-[inherit] text-coral-soft underline" onClick={() => nav('/products')}>Open your library</button>
                    </p>
                  ) : myProducts.length === 0 && myBrands.length === 0 ? (
                    <p className="m-0 text-[14px] leading-[1.55] text-sand">
                      Nothing in your library yet. Add the thing you sell once, and Twin knows what it may claim about it in every script after that.
                    </p>
                  ) : (
                    <div role="radiogroup" aria-label="Which one is this video about?" className={cn('flex flex-col gap-2', picking && 'rounded-[14px] outline outline-2 outline-offset-4 outline-coral/50')}>
                      {myBrands.map((b) => {
                        const id = `${BRAND_CHOICE_PREFIX}${b.id}`
                        const on = chosenProduct?.id === id
                        return (
                          <button
                            key={`brand-${b.id}`}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            className={cn('flex min-h-[58px] w-full items-center gap-3 rounded-[12px] border px-[10px] py-2 text-left', on ? 'border-coral bg-[rgba(255,91,123,0.08)]' : 'border-white/[0.08] bg-ink app-hover-row')}
                            onClick={() => {
                              setChosenProduct({ id, name: b.name } as unknown as ProductEntityRecord)
                              setPicking(false)
                            }}
                          >
                            <span className="h-[38px] w-[38px] shrink-0 rounded-[10px] bg-[linear-gradient(135deg,#FFB347,#FF5B7B)]" aria-hidden="true" />
                            <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
                              <span className="truncate text-[15px] font-semibold text-cream">{b.name}</span>
                              <span className="text-[13px] text-label">The whole business</span>
                            </span>
                            <Radio on={on} />
                          </button>
                        )
                      })}
                      {myProducts.length === 0 ? (
                        <p className="m-0 text-[13px] text-label">No products in your library yet, only the business itself.</p>
                      ) : (
                        <div className="flex flex-col gap-2 border-l border-white/[0.08] pl-[18px] md:ml-[22px]">
                          {own.length > 0 && <span className="text-[13px] text-label">{myBrands.length ? 'Or one thing it sells' : 'Things you sell'}</span>}
                          <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2">
                            {myProducts.map((p) => own.includes(p) ? productCard(p, () => {
                              // ⚖️ CLOSE AND STAY. The choice is state on this screen;
                              // `go` carries it into the build. Navigating from here was the bug.
                              setChosenProduct(p)
                              setPicking(false)
                            }) : null)}
                          </ul>
                          {others.length > 0 && <span className="mt-1 text-[13px] text-label">Or something you promote for another brand</span>}
                          <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2">
                            {others.map((p) => productCard(p, () => { setChosenProduct(p); setPicking(false) }, TAG[p.relationship ?? '']))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                  <button type="button" onClick={() => nav('/products?add=1')} className="min-h-11 self-start rounded-[12px] border border-dashed border-white/20 bg-transparent px-4 py-[11px] font-[inherit] text-[14px] font-semibold text-sand">+ Add a product</button>
                </div>
              )}
              {!isHandoff && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-[10px]">
                    <Num n={1} /><span className="text-[16.5px] font-bold">{door === 'reference' ? 'The video you liked' : 'Your idea'}</span><Req />
                  </div>
                  {door === 'reference' ? (
                    <div className="flex gap-2">
                      <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        rows={prompt.rows}
                        autoFocus
                        aria-label={prompt.eyebrow}
                        placeholder="Paste a TikTok, Instagram or YouTube link"
                        className="ob-inp min-h-[52px] min-w-0 flex-grow resize-none rounded-[12px] border border-white/10 bg-ink px-4 py-[14px] font-[inherit] text-[16px] text-cream outline-none placeholder:text-label md:text-[15px]"
                      />
                      <button
                        type="button"
                        onClick={() => { void navigator.clipboard?.readText?.().then((t) => { if (t) setInput(t.trim()) }).catch(() => {}) }}
                        className="btn-board-ghost min-h-[52px] shrink-0 self-start"
                      >Paste</button>
                    </div>
                  ) : (
                    <div className="rounded-[16px] bg-[linear-gradient(110deg,rgba(255,179,71,0.5),rgba(255,91,123,0.5)_55%,rgba(101,229,216,0.5))] p-px">
                      <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        rows={prompt.rows}
                        autoFocus
                        aria-label={prompt.eyebrow}
                        placeholder={prompt.placeholder}
                        className="block max-h-[40vh] min-h-[110px] w-full resize-y rounded-[15px] border-0 bg-ink px-[18px] py-4 font-[inherit] text-[16px] leading-[1.5] text-cream outline-none placeholder:text-label md:text-[17px]"
                      />
                    </div>
                  )}
                  {/* ⚖️ A COUNT UP, NEVER A COUNT DOWN. Nothing truncates what they type. */}
                  {door === 'idea' && wordCount(input) >= LONG_ENOUGH_TO_COUNT && (
                    <p className="m-0 text-[13px] text-label">
                      {wordCount(input)} words — keep going if there is more.
                    </p>
                  )}
                  {/* ⚖️ NO SPEECH-TO-TEXT, AND THE POINTER INSTEAD: every phone
                      keyboard already dictates, without sending audio to a third party. */}
                  {door === 'idea' && (
                    <p className="m-0 text-[13px] text-label md:hidden">
                      Tip: tap the mic on your keyboard and just talk.
                    </p>
                  )}
                  {/* ⚠️ NAMES THE WAY OUT RATHER THAN JUST REFUSING. */}
                  {needsLink && (
                    <div className="ob-pop flex flex-col gap-[10px] rounded-[14px] border border-[rgba(255,179,71,0.3)] bg-[rgba(255,179,71,0.07)] p-4">
                      <span className="text-[15.5px] font-bold text-[#FFCB85]">That isn’t a link.</span>
                      <span className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setPicked('idea')} className="btn-board-light !px-[14px] !py-[9px] !text-[13.5px]">Use it as an idea instead</button>
                        <button type="button" onClick={() => setPicked('browse')} className="btn-board-ghost !px-[14px] !py-[9px] !text-[13.5px]">Pick from the Gallery</button>
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* ── HOW LONG ─────────────────────────────────────────────────
                  ⚠️ ASKED FOR EVERY DOOR THAT BUILDS FROM THIS SCREEN, product
                  included: `browse` navigates to the Gallery and never builds
                  here, so a length picked for it would be for nothing. */}
              {door !== 'browse' && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-[10px]">
                    <Num n={2} /><span className="text-[16.5px] font-bold">How long?</span><Req />
                  </div>
                  <div role="radiogroup" aria-label="How long should the video be?" className="flex self-start rounded-[12px] border border-white/[0.06] bg-ink p-1">
                    {LENGTHS.map((l) => {
                      const active = target === l.id
                      return (
                        <button
                          key={l.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={`${l.label}. ${l.note}`}
                          title={l.note}
                          onClick={() => setTarget(l.id)}
                          className={cn('min-h-11 min-w-[58px] rounded-[9px] border-0 px-[14px] py-[10px] font-[inherit] text-[15px] font-bold', active ? 'bg-cream text-ink' : 'bg-transparent text-sand')}
                        >
                          {l.id}s<span className="sr-only"> {l.label}</span>
                        </button>
                      )
                    })}
                  </div>
                  {/* ⚠️ THE 30-SECOND TRADE, SAID OUT LOUD. */}
                  {!shapeFor(target).includes('episode') && (
                    <p className="m-0 text-[13px] leading-[1.5] text-label">
                      At 30 seconds there's room for one idea, not a story with a before and after.
                    </p>
                  )}
                </div>
              )}

              {/* Advanced settings: how it should sound. Real: tone rides the request. */}
              {!isHandoff && (
                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={() => setAdvanced((v) => !v)}
                    aria-expanded={advanced}
                    className="inline-flex min-h-11 items-center gap-2 self-start border-0 bg-transparent p-0 font-[inherit] text-[14px] text-sand-muted"
                  >
                    <SlidersHorizontal className="h-4 w-4" /> How it should sound
                    <ChevronDown className={cn('h-4 w-4 transition-transform', advanced && 'rotate-180')} />
                  </button>
                  {advanced && <OptionRow label="How it should sound" options={TONE} value={tone} onPick={(v) => setTone(v as Tone)} />}
                </div>
              )}

              {/* Summary bar and the one CTA. */}
              <div className="flex flex-col gap-3 rounded-[16px] border border-white/[0.06] bg-ink px-5 py-[18px] md:flex-row md:items-center">
                <div className="flex min-w-0 flex-grow flex-col gap-1">
                  <span className="text-[15.5px] font-semibold">{summary}</span>
                  {door === 'product' && chosenProduct && (
                    <span className="text-[13px] text-sand-muted" data-testid="chosen-product">
                      Making content for: <b className="text-cream">{productName}</b>{' '}
                      <button type="button" onClick={() => setPicking(true)} className="border-0 bg-transparent p-0 font-[inherit] text-[13px] text-coral-soft">Change</button>
                    </span>
                  )}
                  {missing.length > 0
                    ? <span className="text-[13px] text-amber">Still needed: {missing.join(', ')}</span>
                    : <span className="text-[13px] text-teal-soft">✓ Everything’s set</span>}
                </div>
                <button
                  type="button"
                  onClick={go}
                  disabled={(!isHandoff && (!input.trim() || needsLink)) || checking}
                  className="ob-cta ob-gbtn min-h-11 shrink-0 rounded-[12px] border-0 px-[30px] py-[14px] font-[inherit] text-[15.5px] font-bold text-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {checking ? 'Checking…'
                    : door === 'product' ? (chosenProduct ? 'Make this video' : 'Pick a product')
                    : 'Continue'} →
                </button>
              </div>
              <p className="m-0 text-[13px] text-label">{remixesLeft} remixes left · you're only charged when a script is written</p>
            </section>
          )}

          {/* ⚠️ IDEAS LIVE IN IDEA MODE ONLY, and only once she has CHOSEN it. */}
          {picked === 'idea' && (
            <section className="flex flex-col gap-3">
              <h2 className="m-0 text-[17px] font-bold">No idea yet? Start from one of these</h2>
              <IdeasForYou onPick={(idea) => {
                setInput(idea.premise); setPickedIdea(idea)
                // A ready draft goes straight to the build — nothing to ask.
                if (idea.ready) setBuildNow(true)
              }} />
            </section>
          )}
        </div>
      </div>
    </>
  )
}

/* ── How-it-should-sound cards ── */
function OptionRow({ label, options, value, onPick }: {
  label: string
  options: ReadonlyArray<{ id: string; label: string; note: string; icon: React.ComponentType<{ className?: string }> }>
  value: string
  onPick: (id: string) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {options.map((o) => {
        const active = value === o.id
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onPick(o.id)}
            className={cn('flex min-h-11 flex-col gap-1 rounded-[12px] border px-[14px] py-3 text-left font-[inherit]', active ? 'border-coral bg-[rgba(255,91,123,0.08)]' : 'border-white/[0.08] bg-ink')}
          >
            <span className="flex items-center gap-2 text-[14px] font-semibold text-cream"><o.icon className={cn('h-4 w-4', active ? 'text-coral' : 'text-label')} />{o.label}</span>
            <span className="text-[13px] text-label">{o.note}</span>
          </button>
        )
      })}
    </div>
  )
}
