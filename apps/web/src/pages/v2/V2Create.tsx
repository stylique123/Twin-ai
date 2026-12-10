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
import { AddProductDialog, EditKnowsDrawer } from '../../components/CreateProductDialogs'
import { Link2, Lightbulb, Package, Compass } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { listGenerations, loadProductEntities, loadBrands, listGalleryItems, BRAND_CHOICE_PREFIX } from '../../lib/api'
import type { ProductEntityRecord, GalleryItem } from '../../lib/api'
import { videosFromCredits } from '../../lib/brand'
import { recordEntryDoor } from '../../lib/entryDoors'
import {
  readEntryDoor, buildFieldsForDoor, looksLikeLink, ALL_DOORS, relationshipLabel, type EntryDoor,
  type TargetSeconds, type VideoGoal, isSupportedReference,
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

// ── WHAT'S IT FOR? (v4 board copy) ─────────────────────────────────────────
// ⚖️ EACH LABEL RESOLVES TO THE ONE `VideoGoal` VOCABULARY before the request is
// built, the same contract `PRODUCT_OBJECTIVES` holds: nothing downstream
// learns a new word. `null` means Twin decides.
const PRODUCT_PURPOSES: ReadonlyArray<readonly [string, VideoGoal | null]> = [
  ['Launch it', 'sell'], ['New or back in stock', 'sell'], ['Explain what it does', 'educate'],
  ['The part people get wrong', 'educate'], ['Get people to try it', 'leads'], ['Interest now, buying later', 'leads'],
  ['Answer what people keep asking', 'conversations'], ['Turn a message into a video', 'conversations'],
  ['Why I made it', 'personal_brand'], ['The story behind it', 'personal_brand'],
]
const BUSINESS_PURPOSES: ReadonlyArray<readonly [string, VideoGoal | null]> = [
  ['Why I started', 'personal_brand'], ['The part people get wrong', 'educate'], ['Announce something', 'sell'],
]
const IDEA_PURPOSES: ReadonlyArray<readonly [string, VideoGoal | null]> = [
  ['Tell a story', 'personal_brand'], ['Teach something', 'educate'], ['Answer a question', 'conversations'],
  ['Show how I do it', 'educate'], ['Something fun', 'entertain'], ['Promote something I sell', 'sell'], ['Let Twin decide', null],
]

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
  const { profile, session } = useAuth()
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
    // ⚖️ ONLY BRANDS SHE CONFIRMED CAN BE A VIDEO'S SUBJECT (0224). The server
    // resolves `brand:<id>` confirmed-only, so an unconfirmed one would be a
    // pick that silently does nothing.
    void loadBrands().then((b) => b.filter((x) => x.confirmed)).then((b) => { if (alive) setMyBrands(b.filter((x) => (x.name ?? '').trim() !== '').map((x) => ({ id: x.id, name: x.name }))) })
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
  // How it should sound is not asked on the v4 board; the default still rides the request.
  const [tone] = useState<Tone>('balanced') // recommended default
  // ⚖️ v4 spec Part 0: NOTHING IS PRE-SELECTED. Length is required and starts
  // empty; 'same' is the reference door's "Same as theirs" (no seconds sent,
  // the build reads the reference's own length).
  const [len, setLen] = useState<TargetSeconds | 'same' | null>(null)
  const target: TargetSeconds | undefined = typeof len === 'number' ? len : undefined
  // What's it for? — one pick per door, kept as the board label.
  const [purposeBy, setPurposeBy] = useState<Partial<Record<EntryDoor, string>>>({})
  const [cleared, setCleared] = useState<string | null>(null)
  // A product named in an idea / reference build is a MENTION, never the subject.
  const [mention, setMention] = useState<string | null>(null)
  const [fromGallery, setFromGallery] = useState(false)
  const [gallery, setGallery] = useState<GalleryItem[] | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [drawerFor, setDrawerFor] = useState<ProductEntityRecord | null>(null)
  // The Gallery tab's grid: real public Gallery rows, loaded once it is opened.
  const galleryOpen = picked === 'browse'
  useEffect(() => {
    if (!galleryOpen || gallery !== null) return
    let alive = true
    void listGalleryItems()
      .then((items) => { if (alive) setGallery(items.filter((i) => i.visibility === 'public').slice(0, 10)) })
      .catch(() => { if (alive) setGallery([]) })
    return () => { alive = false }
  }, [galleryOpen, gallery])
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
        goal: goalFor(),
        // ⚖️ CREATE FLOW v5: the whole business travels too (as `brand:<id>`); the
        // build screen sends it as `selected_product_id`, where the server
        // reads a business as the subject. A product stays a mention.
        idea_product_id: mention && mention !== 'none' ? mention : undefined,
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

  const go = async (force = false) => {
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
    // ⚖️ Continue stays grey until every required choice is made (v4 Part 0).
    if (!ready && !force) return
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
          ...(goalFor() ? { objective: goalFor() } : {}),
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
    void go(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildNow, input, pickedIdea])

  // ── Create board (step 1). Tabs are the four doors, in the board's words; the
  // sentence label stays as each tab's accessible name. ──
  const TAB_LABEL: Record<EntryDoor, string> = { reference: 'A video I liked', idea: 'My own idea', product: 'Brand or product', browse: 'Pick from Gallery' }
  const SUB: Record<EntryDoor, string> = {
    reference: 'Paste a video that did well. Twin takes how it’s built. Every word is yours.',
    idea: 'Say it however it comes out. A messy thought is plenty.',
    product: 'Pick what the video is about, what it’s for, and how long.',
    browse: 'Pick a video doing well in your niche. Twin takes how it’s built.',
  }
  const buildsHere = (['reference', 'idea', 'product'] as EntryDoor[]).includes(door)
  // Owner, 2026-12-09: review-only products are hidden from the picker, since
  // the server rejects them as `selected_product_id`. Brands are unaffected.
  const pickable = (myProducts ?? []).filter((p) => p.relationship !== 'REVIEW_ONLY')
  const own = pickable.filter((p) => p.relationship === 'OWN_PRODUCT' || p.relationship === 'OWN_SERVICE' || !p.relationship)
  const others = pickable.filter((p) => !own.includes(p))
  const TAG: Record<string, [string, string]> = { AFFILIATE: ['AFFILIATE', 'text-teal'], SPONSOR: ['SPONSORED', 'text-coral-soft'], REVIEW_ONLY: ['REVIEW', 'text-label'] }
  const productName = chosenProduct ? ((chosenProduct.name ?? '').trim() || 'Not named yet') : ''
  const nameOf = (id: string | null): string => {
    if (!id || id === 'none') return ''
    if (id.startsWith(BRAND_CHOICE_PREFIX)) return myBrands.find((b) => `${BRAND_CHOICE_PREFIX}${b.id}` === id)?.name ?? ''
    return ((myProducts ?? []).find((p) => p.id === id)?.name ?? '').trim()
  }

  // ── WHAT'S IT FOR? (v4 Part 2) ────────────────────────────────────────────
  const isProd = door === 'product'
  const subjectIsBrand = isProd && !!chosenProduct && chosenProduct.id.startsWith(BRAND_CHOICE_PREFIX)
  const optsFor = (brand: boolean): ReadonlyArray<readonly [string, VideoGoal | null]> =>
    door === 'idea' ? IDEA_PURPOSES : isProd ? (brand ? BUSINESS_PURPOSES : PRODUCT_PURPOSES) : []
  const opts = door === 'idea' || (isProd && chosenProduct) ? optsFor(subjectIsBrand) : []
  const picked4 = purposeBy[door]
  const purpose = picked4 && opts.some((o) => o[0] === picked4) ? picked4 : undefined
  function goalFor(): VideoGoal | undefined {
    return opts.find((o) => o[0] === purpose)?.[1] ?? undefined
  }
  // ⚖️ CLEAR AN OPTION THAT NO LONGER FITS, AND SAY SO (v4 Part 2).
  const pickSubject = (p: ProductEntityRecord) => {
    const brand = p.id.startsWith(BRAND_CHOICE_PREFIX)
    const was = purposeBy.product
    if (was && !optsFor(brand).some((o) => o[0] === was)) {
      setPurposeBy((m) => ({ ...m, product: undefined }))
      setCleared(`Cleared “${was}”. It doesn’t fit ${(p.name ?? '').trim() || 'this'}.`)
    } else setCleared(null)
    setChosenProduct(p)
    setPicking(false)
  }

  // ── REQUIRED, PER MODE (v4 Part 0) ───────────────────────────────────────
  const ideaOk = input.replace(/[^a-z]/gi, '').length >= 10
  const ideaVague = door === 'idea' && input.trim() !== '' && !ideaOk
  const isLink = looksLikeLink(input.trim())
  const unsupported = door === 'reference' && isLink && !isSupportedReference(input.trim())
  const refOk = door === 'reference' && isLink && !unsupported
  const out = !!profile && remixesLeft <= 0
  const missing = [
    isProd && !chosenProduct ? 'what it’s about' : null,
    isProd && !purpose ? 'what it’s for' : null,
    door === 'idea' && !ideaOk ? 'your idea' : null,
    door === 'reference' && !refOk ? 'a video link' : null,
    len === null ? 'a length' : null,
  ].filter(Boolean) as string[]
  const ready = missing.length === 0 && !out
  const lenLabel = len === null ? '' : len === 'same' ? 'Same as theirs' : `${len}s`
  const mentionName = nameOf(mention)
  const summary = isProd
    ? `${chosenProduct ? (subjectIsBrand ? 'A video about your business' : `A video about ${productName}`) : 'A video'}${purpose ? `, ${purpose.toLowerCase()}` : ''}${lenLabel ? `, ${lenLabel}` : ''}.`
    : door === 'idea'
      ? `${ideaOk ? 'Your idea' : 'An idea'}${purpose && purpose !== 'Let Twin decide' ? `, ${purpose.toLowerCase()}` : ''}${mentionName ? `, mentioning ${mentionName}` : ''}${lenLabel ? `, ${lenLabel}` : ''}.`
      : `${refOk ? 'Borrowing from the video you liked' : 'A video'}${mentionName ? `, mentioning ${mentionName}` : ''}${lenLabel ? `, ${lenLabel}` : ''}.`

  // Products named in the idea text — real library names only.
  const named = door === 'idea' && !mention
    ? [...own, ...others].filter((p) => (p.name ?? '').trim().length > 2 && input.toLowerCase().includes((p.name ?? '').trim().toLowerCase()))
    : []

  const Num = ({ n }: { n: number }) => <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] bg-[rgba(255,179,71,0.14)] text-[12.5px] font-extrabold text-amber">{n}</span>
  const Req = ({ optional }: { optional?: string }) => optional
    ? <span className="rounded-full bg-white/[0.06] px-2 py-[2px] text-[12px] font-semibold text-label">{optional}</span>
    : <span className="rounded-full bg-[rgba(255,91,123,0.12)] px-2 py-[2px] text-[12px] font-bold text-coral-soft">Required</span>
  const Radio = ({ on }: { on: boolean }) => (
    <span className={cn('flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2', on ? 'border-coral' : 'border-white/25')}>
      <span className={cn('h-2 w-2 rounded-full', on ? 'bg-coral' : 'bg-transparent')} />
    </span>
  )
  const Head = ({ n, title, optional, right }: { n: number; title: string; optional?: string; right?: React.ReactNode }) => (
    <div className="flex flex-wrap items-center gap-[10px]">
      <Num n={n} /><span className="text-[16.5px] font-bold">{title}</span><Req optional={optional} />
      <span className="flex-grow" />{right}
    </div>
  )
  const rowCls = (on: boolean) => cn(
    'flex min-h-[50px] w-full items-center gap-3 rounded-[13px] border py-2 pl-2 pr-[14px] text-left font-[inherit] text-cream [touch-action:manipulation]',
    on ? 'border-coral bg-[rgba(255,91,123,0.10)]' : 'border-white/10 bg-row app-hover-row',
  )
  // What Twin knows, in one line. Amber when the price is missing (a real gap
  // in her library, read from `offer`), never an invented fact.
  const knowOf = (p: ProductEntityRecord): [string, boolean] =>
    own.includes(p)
      ? ((p.offer ?? '').trim() ? [(p.offer ?? '').trim(), false] : ['Needs a price first', true])
      : [relationshipLabel(p.relationship), false]
  const selectedId = isProd ? chosenProduct?.id ?? null : mention
  const choose = (p: ProductEntityRecord) => { if (isProd) pickSubject(p); else setMention(p.id) }
  const productCard = (p: ProductEntityRecord, onPick: () => void, tag?: [string, string]) => {
    const on = selectedId === p.id
    const [know, amber] = knowOf(p)
    return (
      <li key={p.id}>
        <button type="button" role="radio" aria-checked={on} className={rowCls(on)} onClick={onPick}>
          <span className="relative h-8 w-8 shrink-0 rounded-[10px] bg-[linear-gradient(150deg,#3A2A22,#160E0C)]" aria-hidden="true">
            {amber && <span className="absolute -right-[3px] -top-[3px] h-[10px] w-[10px] rounded-full border-2 border-[#131318] bg-amber" />}
          </span>
          <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
            <span className="flex items-center gap-[7px] text-[14px] font-semibold">
              <span className="min-w-0 break-words">{(p.name ?? '').trim() || 'Not named yet'}</span>
              {tag && <span className={cn('shrink-0 text-[12px] font-extrabold tracking-[.06em]', tag[1])}>{tag[0]}</span>}
            </span>
            <span className={cn('text-[12.5px]', amber ? 'text-amber-soft' : 'text-label')}>{know}</span>
          </span>
          <Radio on={on} />
        </button>
      </li>
    )
  }

  // The product list: the business on top, then what it sells, then what she
  // promotes. In Product mode it is the subject; elsewhere it is a mention.
  // "Edit what Twin knows" opens the side panel for the product she picked;
  // with nothing (or the whole business) picked, the Library is where it lives.
  const openKnows = () => {
    const p = (myProducts ?? []).find((x) => x.id === selectedId)
    if (p) setDrawerFor(p); else nav('/products')
  }
  const productSection = (n: number) => (
    <div className="flex flex-col gap-3">
      <Head
        n={n}
        title={isProd ? 'What’s it about?' : 'About a product?'}
        optional={isProd ? undefined : 'Optional · a mention, not a sales pitch'}
        right={<button type="button" onClick={openKnows} className="min-h-11 border-0 bg-transparent p-0 font-[inherit] text-[13.5px] font-medium text-label max-md:basis-full max-md:text-left md:min-h-0">Edit what Twin knows</button>}
      />
      {/* ⚠️ THREE STATES, AND NOT KNOWING IS ONE OF THEM. A failed
          read must never render as "you have no products". */}
      {myProducts === null ? (
        <p className="m-0 text-[14px] text-sand-muted">
          We could not read your products just now.{' '}
          <button type="button" className="border-0 bg-transparent p-0 font-[inherit] text-coral-soft underline" onClick={() => nav('/products')}>Open your library</button>
        </p>
      ) : pickable.length === 0 && myBrands.length === 0 ? (
        <p className="m-0 text-[14px] leading-[1.55] text-sand">
          Nothing in your library yet. Add the thing you sell once, and Twin knows what it may claim about it in every script after that.
        </p>
      ) : (
        <div role="radiogroup" aria-label="Which one is this video about?" className={cn('flex flex-col gap-2', picking && 'rounded-[14px] outline outline-2 outline-offset-4 outline-coral/50')}>
          {myBrands.map((b) => {
            const id = `${BRAND_CHOICE_PREFIX}${b.id}`
            const on = selectedId === id
            const things = own.filter((p) => p.brandId === b.id).length
            return (
              <button
                key={`brand-${b.id}`}
                type="button"
                role="radio"
                aria-checked={on}
                className={cn(rowCls(on), 'min-h-[58px]')}
                onClick={() => {
                  const rec = { id, name: b.name } as unknown as ProductEntityRecord
                  if (isProd) pickSubject(rec); else setMention(id)
                }}
              >
                <span className="h-[38px] w-[38px] shrink-0 rounded-[10px] bg-[linear-gradient(135deg,#FFB347,#FF5B7B)]" aria-hidden="true" />
                <span className="flex min-w-0 flex-grow flex-col gap-[2px]">
                  <span className="truncate text-[15px] font-semibold">{b.name}</span>
                  <span className="text-[12.5px] text-label">The whole business{things > 0 ? ` · ${things} ${things === 1 ? 'thing' : 'things'}` : ''}</span>
                </span>
                <Radio on={on} />
              </button>
            )
          })}
          {pickable.length === 0 ? (
            <p className="m-0 text-[13px] text-label">No products in your library yet, only the business itself.</p>
          ) : (
            <div className={cn('flex flex-col gap-2', myBrands.length > 0 && 'ml-[10px] border-l border-white/10 pl-[14px] md:ml-[22px] md:pl-[18px]')}>
              {own.length > 0 && <span className="text-[12.5px] text-label">{myBrands.length ? 'Or one thing it sells' : 'Things you sell'}</span>}
              <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2">
                {pickable.map((p) => own.includes(p) ? productCard(p, () => {
                  if (isProd) { setChosenProduct(p); pickSubject(p); return }
                  setMention(p.id)
                }) : null)}
              </ul>
              {others.length > 0 && <span className="mt-1 text-[12.5px] text-label">Or something you promote for another brand</span>}
              <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2">
                {others.map((p) => productCard(p, () => choose(p), TAG[p.relationship ?? '']))}
              </ul>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {!isHandoff && (
          <button type="button" role="radio" aria-checked={mention === 'none'} onClick={() => setMention('none')} className={cn('flex min-h-11 items-center gap-[10px] rounded-[12px] border px-[14px] py-2 font-[inherit] text-[14px] text-cream [touch-action:manipulation]', mention === 'none' ? 'border-coral bg-[rgba(255,91,123,0.10)]' : 'border-white/10 bg-row')}>
            <Radio on={mention === 'none'} />No product, just me talking
          </button>
        )}
        <button type="button" onClick={() => setAddOpen(true)} className="min-h-11 rounded-[12px] border border-dashed border-white/20 bg-transparent px-4 py-2 font-[inherit] text-[14px] font-semibold text-sand-soft [touch-action:manipulation]">+ Add a product</button>
      </div>
    </div>
  )

  const purposeSection = (n: number) => (
    <div className="flex flex-col gap-3">
      <Head n={n} title="What’s it for?" optional={door === 'idea' ? 'Optional' : undefined} />
      {isProd && !chosenProduct && <span className="text-[13.5px] text-stone-dim">Pick what it’s about first and the right options show here.</span>}
      {opts.length > 0 && (
        <div role="radiogroup" aria-label="What’s it for?" className="flex flex-wrap gap-2">
          {opts.map(([t]) => {
            const on = purpose === t
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => { setCleared(null); setPurposeBy((m) => ({ ...m, [door]: on ? undefined : t })) }}
                className={cn('min-h-11 rounded-full border px-[14px] py-2 font-[inherit] text-[14px] [touch-action:manipulation] md:min-h-10', on ? 'border-coral bg-[rgba(255,91,123,0.10)] text-cream' : 'border-white/10 bg-transparent text-sand-muted')}
              >{t}</button>
            )
          })}
        </div>
      )}
      {cleared && isProd && <span role="status" className="text-[13px] text-amber-soft">{cleared}</span>}
    </div>
  )

  const LENS: ReadonlyArray<readonly [TargetSeconds | 'same', string]> = door === 'reference'
    ? [['same', 'Same as theirs'], [60, '60s'], [90, '90s']]
    : [[30, '30s'], [60, '60s'], [90, '90s']]
  const LEN_NAME: Record<string, string> = { same: 'The same length as their video', 30: '30 seconds', 60: '60 seconds', 90: '90 seconds' }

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

      {addOpen && (
        <AddProductDialog
          ownerId={session?.user?.id ?? null}
          brandId={myBrands.length === 1 ? myBrands[0].id : null}
          onClose={() => setAddOpen(false)}
          onAdded={(p) => {
            setAddOpen(false)
            setMyProducts((prev) => [...(prev ?? []), p])
            if (isProd) pickSubject(p); else setMention(p.id)
          }}
        />
      )}
      {drawerFor && (
        <EditKnowsDrawer
          product={drawerFor}
          onClose={() => setDrawerFor(null)}
          onSaved={(p) => {
            setDrawerFor(null)
            setMyProducts((prev) => (prev ?? []).map((x) => (x.id === p.id ? p : x)))
            if (chosenProduct?.id === p.id) setChosenProduct(p)
          }}
        />
      )}
      <div className="page-glow relative min-h-[100dvh] overflow-clip leading-[normal] text-cream">
        <div className="relative mx-auto flex w-full max-w-[964px] flex-col gap-[26px] px-4 pb-[calc(env(safe-area-inset-bottom)+200px)] pt-6 md:px-8 md:pb-16 md:pt-12">
          <div className="flex flex-col gap-2">
            <h1 className="m-0 text-[28px] font-bold leading-[1.1] tracking-[-0.03em] md:text-[38px]">What are we <span className="ob-grad">making</span> today?</h1>
            <p className="m-0 text-[15px] text-sand-muted">{SUB[door]}</p>
          </div>

          {/* The four doors. All visible, always: a door behind a toggle is a
              door nobody counts, and the impression row records which were on screen. */}
          <div
            role="radiogroup"
            aria-label="What are you starting from?"
            className="-mx-5 flex gap-1 overflow-x-auto rounded-[12px] border border-white/[0.06] bg-[#131318] p-1 [scrollbar-width:none] max-md:mx-0 max-md:grid max-md:grid-cols-2 md:mx-0 md:grid md:grid-cols-4"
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
                    'flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[9px] border-0 px-2 py-3 font-[inherit] text-[13.5px] font-bold [touch-action:manipulation]',
                    active ? 'ob-gbtn text-ink' : 'bg-transparent text-sand-muted',
                  )}
                >
                  <d.icon className="h-4 w-4" />{TAB_LABEL[d.id]}
                </button>
              )
            })}
          </div>

          {out && (
            <div className="ob-pop flex items-center gap-[14px] rounded-[14px] border border-[rgba(255,179,71,0.3)] bg-[rgba(255,179,71,0.08)] px-4 py-[14px]">
              <span className="flex-grow text-[14px] text-amber-soft">You’ve used your free videos. Pick a plan to keep going.</span>
              <button type="button" onClick={() => nav('/billing')} className="btn-board-light !px-[14px] !py-[9px] !text-[13.5px]">See plans</button>
            </div>
          )}

          {/* Gallery: only the grid. Picking a video jumps to "A video I liked"
              with the link filled in (v4 A1). */}
          {door === 'browse' && (
            <section className="ob-pop flex flex-col gap-4 rounded-[20px] border border-white/[0.08] bg-[#131318] p-[18px] md:p-[30px]">
              <p className="m-0 text-[14px] text-sand-muted">Tap a video. It opens in “A video I liked” with the link already in.</p>
              {gallery === null ? (
                <p className="m-0 text-[14px] text-label">Loading the Gallery…</p>
              ) : gallery.length === 0 ? (
                <button type="button" onClick={() => { void go(true) }} className="ob-cta ob-gbtn min-h-11 self-start rounded-[12px] border-0 px-[22px] py-[13px] font-[inherit] text-[14.5px] font-bold text-ink">Open the Gallery →</button>
              ) : (
                <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 md:grid-cols-5">
                  {gallery.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={() => { setInput(g.url); setFromGallery(true); setPicked('reference') }}
                        className="flex w-full flex-col gap-2 border-0 bg-transparent p-0 text-left font-[inherit] text-cream [touch-action:manipulation]"
                      >
                        <span className="relative block aspect-[9/16] w-full overflow-hidden rounded-[12px] bg-[linear-gradient(160deg,#2A1E1A,#0E0E12)]">
                          {g.reach && <span className="absolute bottom-2 left-2 text-[12px] font-bold">▶ {g.reach}</span>}
                        </span>
                        <span className="line-clamp-2 text-[13px] font-semibold leading-[1.3]">{(g.title ?? '').trim() || g.platform}</span>
                        {g.creator && <span className="truncate text-[12px] text-label">{g.creator}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {buildsHere && (
            <section className="ob-pop flex flex-col gap-[30px] rounded-[20px] border border-white/[0.08] bg-[#131318] p-[18px] md:p-[30px]">
              {door === 'product' && productSection(1)}
              {door === 'product' && purposeSection(2)}
              {!isHandoff && (
                <div className="flex flex-col gap-3">
                  <Head n={1} title={door === 'reference' ? 'The video you liked' : 'Your idea'} />
                  {door === 'reference' ? (
                    <div className="flex gap-2">
                      <textarea
                        value={input}
                        onChange={(e) => { setInput(e.target.value); setFromGallery(false) }}
                        rows={prompt.rows}
                        autoFocus
                        aria-label={prompt.eyebrow}
                        placeholder="Paste a TikTok, Instagram or YouTube link"
                        className="ob-inp min-h-[52px] min-w-0 flex-grow resize-none rounded-[12px] border border-white/10 bg-ink px-4 py-[14px] font-[inherit] text-[16px] text-cream outline-none placeholder:text-label"
                      />
                      <button
                        type="button"
                        onClick={() => { void navigator.clipboard?.readText?.().then((t) => { if (t) setInput(t.trim()) }).catch(() => {}) }}
                        className="btn-board-ghost min-h-[52px] shrink-0 self-start"
                      >Paste</button>
                    </div>
                  ) : (
                    <div className="rounded-[16px] bg-[linear-gradient(110deg,rgba(255,179,71,0.5),rgba(255,91,123,0.5)_55%,rgba(101,229,216,0.5))] p-[1.5px]">
                      <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        rows={prompt.rows}
                        autoFocus
                        aria-label={prompt.eyebrow}
                        placeholder="Say it however it comes out."
                        className="block max-h-[40vh] min-h-[110px] w-full resize-y rounded-[14.5px] border-0 bg-row p-4 font-[inherit] text-[16.5px] leading-[1.5] text-cream outline-none placeholder:text-label"
                      />
                    </div>
                  )}
                  {door === 'reference' && fromGallery && (
                    <span className="text-[13px] text-label">Picked from the Gallery · <button type="button" onClick={() => setPicked('browse')} className="border-0 bg-transparent p-0 font-[inherit] text-[13px] text-coral-soft">Pick a different one</button></span>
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
                  {ideaVague && <span className="ob-pop text-[14px] text-amber-soft">Say a little more. What’s this video about?</span>}
                  {named.length === 1 && (
                    <button type="button" onClick={() => setMention(named[0].id)} className="ob-pop min-h-11 self-start rounded-full border border-dashed border-[rgba(101,229,216,0.45)] bg-transparent px-[14px] py-2 text-left font-[inherit] text-[14px] text-teal-soft">
                      You mentioned {(named[0].name ?? '').trim()}. Add it as the product?
                    </button>
                  )}
                  {named.length > 1 && (
                    <div className="ob-pop flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold">Which one is this about?</span>
                      {named.map((p) => (
                        <button key={p.id} type="button" onClick={() => setMention(p.id)} className="min-h-11 rounded-full border border-white/[0.14] bg-transparent px-[14px] py-2 font-[inherit] text-[14px] text-cream">{(p.name ?? '').trim()}</button>
                      ))}
                      <button type="button" onClick={() => setMention('none')} className="min-h-11 rounded-full border border-white/[0.14] bg-transparent px-[14px] py-2 font-[inherit] text-[14px] text-cream">Neither</button>
                    </div>
                  )}
                  {/* ⚠️ NAMES THE WAY OUT RATHER THAN JUST REFUSING. */}
                  {needsLink && (
                    <div className="ob-pop flex flex-col gap-[10px] rounded-[14px] border border-[rgba(255,179,71,0.3)] bg-[rgba(255,179,71,0.07)] p-4">
                      <span className="text-[15.5px] font-bold text-amber-soft">That isn’t a link.</span>
                      <span className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setPicked('idea')} className="btn-board-light !px-[14px] !py-[9px] !text-[13.5px]">Use it as an idea instead</button>
                        <button type="button" onClick={() => setPicked('browse')} className="btn-board-ghost !px-[14px] !py-[9px] !text-[13.5px]">Pick from the Gallery</button>
                      </span>
                    </div>
                  )}
                  {unsupported && (
                    <div className="ob-pop flex flex-col gap-[10px] rounded-[14px] border border-[rgba(255,179,71,0.3)] bg-[rgba(255,179,71,0.07)] p-4">
                      <span className="text-[15.5px] font-bold text-amber-soft">This link isn’t supported yet</span>
                      <span className="text-[13.5px] text-sand-muted">Try a TikTok, Instagram or YouTube link.</span>
                      <span className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setInput('')} className="btn-board-light !px-[14px] !py-[9px] !text-[13.5px]">Try another link</button>
                        <button type="button" onClick={() => setPicked('browse')} className="btn-board-ghost !px-[14px] !py-[9px] !text-[13.5px]">Pick from the Gallery</button>
                      </span>
                    </div>
                  )}
                </div>
              )}
              {door === 'idea' && purposeSection(2)}
              {!isHandoff && productSection(door === 'idea' ? 3 : 2)}

              {/* ── HOW LONG ─────────────────────────────────────────────────
                  ⚠️ ASKED FOR EVERY DOOR THAT BUILDS FROM THIS SCREEN, product
                  included: `browse` navigates to the Gallery and never builds
                  here, so a length picked for it would be for nothing. */}
              {door !== 'browse' && (
                <div className="flex flex-col gap-3">
                  <Head n={door === 'idea' ? 4 : 3} title="How long?" />
                  <div role="radiogroup" aria-label="How long should the video be?" className="flex self-start rounded-[12px] border border-white/[0.08] bg-ink p-1">
                    {LENS.map(([id, label]) => {
                      const active = len === id
                      return (
                        <button
                          key={String(id)}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={LEN_NAME[String(id)]}
                          onClick={() => setLen(id)}
                          className={cn('min-h-11 rounded-[9px] border-0 px-4 py-2 font-[inherit] text-[14px] font-semibold [touch-action:manipulation] md:min-h-10', active ? 'bg-cream text-ink' : 'bg-transparent text-sand-muted')}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Summary bar and the one CTA. Sticky at the bottom on a phone. */}
              <div className="flex items-center gap-4 rounded-[16px] border border-white/[0.07] bg-ink px-5 py-[18px] max-md:sticky max-md:bottom-[calc(env(safe-area-inset-bottom)+76px)] max-md:z-30 max-md:flex-col max-md:items-stretch max-md:shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
                <div className="flex min-w-0 flex-grow flex-col gap-1">
                  <span className="text-[15.5px] font-semibold leading-[1.35]">{summary}</span>
                  {door === 'product' && chosenProduct && (
                    <span className="sr-only" data-testid="chosen-product">
                      Making content for: <b className="text-cream">{productName}</b>{' '}
                      <button type="button" onClick={() => setPicking(true)} className="border-0 bg-transparent p-0 font-[inherit] text-[13px] text-coral-soft">Change</button>
                    </span>
                  )}
                  <span aria-live="polite" className={cn('text-[13px]', missing.length > 0 ? 'text-amber-soft' : 'text-teal-soft')}>
                    {missing.length > 0 ? `Still needed: ${missing.join(', ')}` : '✓ Everything’s set'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => { void go() }}
                  aria-disabled={!ready || checking}
                  className={cn('ob-cta ob-gbtn min-h-11 shrink-0 rounded-[13px] border-0 px-[30px] py-[15px] font-[inherit] text-[15.5px] font-bold text-ink [touch-action:manipulation]', (!ready || checking) && 'cursor-not-allowed opacity-40')}
                >
                  {checking ? 'Checking…' : door === 'product' ? (chosenProduct ? 'Make this video' : 'Pick a product') : 'Continue'} →
                </button>
              </div>
              <span className="text-[13px] text-stone-dim">Nothing is used until you pick a direction.</span>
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
