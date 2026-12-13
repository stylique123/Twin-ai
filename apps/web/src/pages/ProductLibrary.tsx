// THE PAGE THAT WAS REFERRED TO BUT NEVER BUILT.
//
// ⚠️ THREE COMMENTS IN `Onboarding.tsx` TOLD CREATORS TO CORRECT THINGS "in the
// Product Library", and there was no route, no component, and a complete reader
// (`loadProductEntities`) with no caller anywhere in the repo. That is why
// `product_entities` held zero rows in production for its entire existence: the
// only writer was a single tap during onboarding, with no way to revisit it, and
// a mint that failed was swallowed as a console warning. `generate-blueprint`
// then read the empty table and told every script the creator had no product.
//
// ── WHAT A CREATOR MAY CHANGE HERE, AND WHAT THEY MAY NOT ─────────────────
//
// ⚖️ THIS PAGE EDITS PRESENTATION, NEVER ENTITLEMENT. `relationship` and
// `personalUse` decide whether a commercial CTA is permitted, whether disclosure
// is required, and whether a marketing claim may be attributed to this person. A
// settings page that let them pick `OWN_PRODUCT` and `CONFIRMED` from two
// dropdowns would hand over every one of those permissions for a tap, with
// nothing on record that they ever asserted it — a permission escalator wearing
// a settings page's clothes.
//
// So those fields are RENDERED AND READ-ONLY, and the restriction is enforced in
// `updateEntityPresentation`, whose argument type cannot express them. Enforcing
// it here instead would mean the guarantee lasts exactly as long as the next
// person to edit this file remembers it.
//
// ── THE SUGGESTIONS ARE NOT A BACKFILL ────────────────────────────────────
//
// ⚠️ 64 ROWS OF `kind='product'` SIT IN `creator_knowledge`, EXTRACTED AND
// UNUSED, and writing them into `product_entities` would empty the table problem
// overnight. It would also be wrong. Knowing a creator said "Peak Design Phone
// Tripod" is evidence they mentioned it and no evidence whatsoever that they own
// it, use it, or may claim anything about it. Traceability is not entitlement.
//
// ⚖️ SO THEY APPEAR AS UNCLAIMED SUGGESTIONS. The list turns "add your product"
// from a blank field into things they demonstrably talked about; claiming one
// still costs an explicit assertion. What the suggestion saves is typing, which
// is the difference between a page nobody fills in and one they finish.
import { useEffect, useRef, useState } from 'react'
import { isOutcomeClaim, setBrandForbiddenClaims, setProductForbiddenClaims, dismissProductSuggestion } from '@twinai/shared'
// OfferEditor moved to components/ProductFields.tsx so the add form and the panel share it.
import { OfferEditor, BlurText, StoryFields } from '../components/ProductFields'
import { ProductDetailsByKind, trialUser } from '../components/ProductDetailsByKind'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  loadProductEntities, loadProductSuggestions, updateEntityPresentation, rowIsCreatorSupplied,
  normalizeLink, looksLikeBareDomain, READ_DID_NOT_COME_BACK, changeEntityRelationship, pageKindOf, placeFacts, loadBrands, saveBrand, suggestBrand, setProductBrand, deleteBrand,
  claimProductEntity, deleteProductEntity, archiveProductEntity, restoreProductEntity,
  requestProductExtraction, recordExtractionNeverStarted,
  confirmProductFacts, uploadProductImage,
  webFoundHost, confirmWebFoundProduct, rejectWebFoundProduct,
  listBrandVoices, ProductLibraryFullError,
  isStale, factAgeDays, SOURCE_LABEL, sourceWarrantsAttention,
  signEditUrls,
  bestSuggestion,
  asksPersonalUse, ownsIt, capabilityQuestion, CAPABILITY_PROMPT,
  type CapabilityAsked,
  capabilityFlag,
  productLifecycle, LIFECYCLE_MESSAGE, READ_STALLS_AFTER_MS, linkStatus, linkStatusMessage,
  loadProductStories, saveProductStories, type ProductStories,
  loadLookupCandidates, clearLookupCandidates, type LookupCandidate,
  loadProductAvailability, type ProductAvailability,
  CAPTURE_COPY, PLATFORM_CHOICES, PRIVACY_CHOICES, RATHER_NOT_SAY, FIGURE_HINT,
  surfaceChoices, buildCommunityMap, whatIsMissing,
  type ProductSuggestion,
  relationshipLabel,
  showabilityContradiction,
} from '@twinai/shared'
import { readOnboardingDraft } from '../lib/onboardingDraft'
import type {
  ProductEntityRecord, Showability, EntityRelationship, EntityType, PersonalUse,
  ProductClaim, Brand,
  ExtractedFact as ProductFact,
  CommunityPlatform, CommunityProofItem, ShotPrivacy,
} from '@twinai/shared'
import { useAuth } from '../context/AuthContext'
import { useWide } from '../hooks/useWide'
import { AddWhatDialog, type AddWhat } from '../components/AddWhatDialog'
import { ProductKindIcon, ProductKindTag } from '../components/ProductKindIcon'
import { productKindOf, KIND_PROMISE, NO_PRICE_LINE } from '../lib/productKind'

/** ⚖️ THE TWO QUESTIONS THAT CANNOT BE SKIPPED OR DERIVED. `relationship` decides
 *  whether commercial language is permitted at all; `personalUse` decides whether
 *  "I use this" may be said. Owning a thing does not establish using it, and a
 *  commission establishes even less, so neither answer may be inferred from the
 *  other. Both are asked, in the creator's words, before anything is written. */
const RELATIONSHIP_CHOICES: Array<{ value: EntityRelationship; label: string }> = [
  { value: 'OWN_PRODUCT', label: 'I make or sell it' },
  { value: 'AFFILIATE', label: 'I earn a commission on it' },
  { value: 'SPONSOR', label: 'A sponsor pays me to feature it' },
  { value: 'REVIEW_ONLY', label: 'I just talk about it — no commercial tie' },
]

/** ⚖️ ORDERED BY HOW OFTEN CREATORS PICK THEM, not by the enum. `OTHER` sits
 *  last and is deliberately offered: forcing a misclassification is worse than
 *  an unspecific answer, because `inferShowability` reads this to tell the
 *  Director what it may ask for on camera.
 *
 *  ⚠️ AND THE ORDER WAS WRONG, MEASURED AGAINST A REAL CREATOR. A baker read
 *  this list, saw `Software`, `A mobile app` and `A digital product` in the
 *  first four, and reasonably concluded none of them described a loaf of bread.
 *  A loaf IS a physical product — the label just did not look like it was for
 *  her. Three software-shaped entries at the top and nothing naming food,
 *  handmade goods, clothing, art or books is a SaaS worldview rendered as a
 *  question, and the creator who cannot find themselves in it answers
 *  "Something else" or gives up. That is a labelling failure, not a user error.
 *
 *  ⚖️ SO THE COMMON CASES LEAD AND `PHYSICAL_PRODUCT` SAYS WHAT IT COVERS.
 *  The enum is untouched — this is wording and order only, so no stored row
 *  changes meaning and `inferShowability` reads exactly what it read before. */
const TYPE_CHOICES: Array<{ value: EntityType; label: string }> = [
  { value: 'PHYSICAL_PRODUCT',
    label: 'A physical product (food, handmade, apparel — anything you ship or hand over)' },
  { value: 'SERVICE', label: 'A service' },
  { value: 'DIGITAL_PRODUCT', label: 'A digital product (template, preset…)' },
  { value: 'COURSE', label: 'A course' },
  { value: 'COMMUNITY', label: 'A community or membership' },
  { value: 'MARKETPLACE', label: 'A marketplace or store' },
  // ⚖️ "MY WHOLE BUSINESS" WAS HERE AND IS GONE. The owner, 2026-09-22: "it
  // doesn't actually change anything… how about we remove that?" The business
  // is now a BRAND — a parent row at the top of this page (`BrandBox`, 0224) —
  // not a product type. The `BUSINESS` value stays in the contract so the
  // database constraint and existing readers keep agreeing; it is simply no
  // longer offered as a kind of product.
  { value: 'SAAS', label: 'Software' },
  { value: 'APP', label: 'A mobile app' },
  { value: 'OTHER', label: 'Something else' },
]

/** ⚖️ THE ADD FORM'S THREE WORDS, PLUS THE STATE THEY CANNOT PICK. "Usually /
 *  Sometimes / No" is what the add form shows, so this panel shows the same —
 *  two vocabularies for one stored field is how a creator learns their answer
 *  did not mean what they thought. `Not set` is listed because a product can
 *  arrive here never having been asked, and a blank row reads as a bug. */
const SHOW_OPTIONS: Array<{ value: Showability; label: string; askLabel: string; note: string }> = [
  { value: 'ALWAYS', label: 'Usually', askLabel: 'Usually', note: 'A scene can show it directly.' },
  { value: 'SOMETIMES', label: 'Sometimes', askLabel: 'Sometimes', note: 'It can be mentioned, and no scene will fall apart without it.' },
  { value: 'NEVER', label: 'No', askLabel: 'No', note: 'Scripts stay talking-only for this one.' },
  // ⚠️ `label` DESCRIBES A STATE, `askLabel` OFFERS A CHOICE, and they are not
  // the same sentence. The card reports what is on file — "Not set". A form
  // asking the question now cannot offer "Not set" as an answer; it has to let
  // a person say they do not know, in those words.
  { value: 'UNKNOWN', label: 'Not set', askLabel: 'I am not sure yet', note: 'Until you answer, no scene will depend on showing it.' },
]

/**
 * The capability question's answers, for a form that is ASKING it.
 *
 * ⚠️ THE ADD FORMS OFFERED THREE OF THE FOUR, AND THE MISSING ONE WAS THE
 * HONEST ONE. Both flows listed Usually / Sometimes / No, spelled out twice in
 * this file, and neither would submit until one was picked. A creator who did
 * not yet know whether they could have the thing on camera had no way to say so
 * — so the form extracted a guess and stored it as an answer.
 *
 * ⚠️ AND THE COERCED GUESS IS NOT HARMLESS IN EITHER DIRECTION. `ALWAYS` is what
 * licenses a scene built around SHOWING the object; that is the failure Run G
 * produced when it invented a whiteboard on a capability nobody had answered.
 * `NEVER` silently forbids one. UNKNOWN is the state the writer already knows
 * how to be careful with — it is not the absence of an answer, it is the answer
 * that stops a scene from depending on an object we were never told about.
 *
 * ⚖️ DERIVED FROM `SHOW_OPTIONS`, NOT RE-TYPED. The two hand-written copies had
 * already drifted from the card's list by one whole option; a third copy would
 * only pick a new moment to drift.
 */
const CAPABILITY_CHOICES = SHOW_OPTIONS.map((o) => ({ value: o.value, label: o.askLabel }))

/** What to call this card when the creator has not named the product yet.
 *
 *  ⚠️ TWO NAMELESS PRODUCTS RENDERED TWO IDENTICAL CARDS. The card has no
 *  heading of its own — the first thing on it is an empty `Name` box with a
 *  placeholder — so a creator who added two things from links, before either
 *  page was read, was looking at two blank forms and had to open the Link field
 *  of each to tell them apart.
 *
 *  ⚖️ IT IS A FALLBACK LABEL, NOT A WRITE. Nothing is stored: guessing a name
 *  into `product_entities.name` would hand the writer a title the creator never
 *  said, which is the whole failure mode this library exists to end. */
function cardTitle(e: ProductEntityRecord): string {
  const name = (e.name ?? '').trim()
  if (name !== '') return name
  const summary = (e.creatorSummary ?? '').trim()
  if (summary !== '') return summary.length > 60 ? `${summary.slice(0, 57)}…` : summary
  const url = (e.productUrl ?? '').trim()
  if (url !== '') {
    try { return new URL(url).hostname.replace(/^www\./, '') } catch { /* not a URL yet */ }
  }
  return 'Not named yet'
}

/** Which capability question this stored product warrants — the SAME function
 *  the add form asks, given the entity's own type and relationship.
 *
 *  ⚖️ IT ALSO SUBSUMES THE OLD `capabilityAnswerIsUsed` GATE: `capabilityQuestion`
 *  returns null exactly where the answer would be discarded, so "should we ask"
 *  and "which question" stop being two decisions that can disagree. */
function capabilityQuestionFor(e: ProductEntityRecord): CapabilityAsked | null {
  return capabilityQuestion({ type: e.type as EntityType, relationship: e.relationship })
}

/** What a creator is told about a type whose answer would change nothing.
 *  ⚠️ NEVER MAKE THE CREATOR THINK ABOUT TWIN'S ARCHITECTURE: these say what
 *  will happen to their scripts, not which function decided it. */
const FIXED_SHOW_NOTE: Record<string, string> = {
  SERVICE: 'A service has nothing to point a camera at, so scripts for this one talk about it rather than show it.',
  COMMUNITY: 'Scripts can show this one — you hold your own phone up beside your face and show the feed.',
}

/* ⚖️ THE RELATIONSHIP WORDING MOVED TO packages/shared/productRelationshipLabel
 *  when the studio's product door began showing it too — see that file for why
 *  this particular label is worth exactly one copy. */


/** The attestation. Two questions, both required, neither derivable.
 *
 *  ⚠️ THERE IS NO "CLAIM" SHORTCUT AND THERE MUST NOT BE. A one-tap button on a
 *  suggestion would write `relationship` and `personalUse` from a gesture that
 *  asserted nothing, which is the permission escalation the whole page is built
 *  to refuse. The cost of an entitlement is answering for it. */
export function ClaimForm({ suggestion, onCancel, onClaim, busy }: {
  // ⚠️ OPTIONAL, AND THAT WAS THE BUG. This form shipped reachable ONLY from a
  // suggestion, so a creator whose product the extractor never saw could not
  // register it AT ALL. The suggestion only ever saved typing — and, as below,
  // it is deliberately NOT used to prefill the name.
  suggestion?: ProductSuggestion | null
  onCancel: () => void
  busy: boolean
  onClaim: (a: ProductClaim) => void
}) {
  // ⚠️ GAP #14 (2026-09-23): THREE DOORS, ONE FORM. Claiming from a suggestion
  // used to ask name/type/relationship/use/filming only — no options & prices,
  // no story questions, no link, no photos — so a product claimed here was born
  // thinner than one added by "Add a product" and had to be opened to finish.
  // It now IS the add form: the same fields (components/ProductFields.tsx), the
  // same readiness gate, the same `ProductClaim` payload, saved by the same
  // `claim()` (photos, stories, extraction). Every attestation question is still
  // asked and still required — there is still no one-tap claim.
  //
  // ⚖️ THE SUGGESTION TEXT IS A CLAIM, NOT A NAME — "Early is an iOS alarm app
  // that requires push-ups" — so it prefills the description, and the name only
  // when it is short and reads as one (`nameFromMention`).
  return (
    <StartFromLink
      // Keyed per suggestion, so opening another suggestion starts a clean form
      // rather than carrying the previous one's answers across.
      key={suggestion?.id ?? 'new'}
      // ⚠️ REPORTED: "this is mine" opened a blank form, discarding what Twin
      // had just shown her. What it found is carried in, editable: her own
      // sentence as the description, and as the name only when it reads as one.
      initialSummary={suggestion?.text ?? undefined}
      initialName={suggestion ? nameFromMention(suggestion.text) ?? undefined : undefined}
      kind="any"
      busy={busy}
      onCancel={onCancel}
      onClaim={onClaim}
      submitLabel="Add to my products"
    />
  )
}

/** A mention short enough to be a product's name, or null (a sentence is not a name). */
export function nameFromMention(text: string | null | undefined): string | null {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '')
  if (!t || t.split(' ').length > 6) return null
  if (/\b(?:i|my|we|our|you|your|is|are|link|bio|off|code|use|get|buy|shop)\b/i.test(t)) return null
  return t
}

/** ⚖️ FOUR, MATCHING THE ADD FORM. One number, so "you can add four" and "you
 *  may add two more" can never disagree. */
const PHOTO_SLOTS = 4

/** The creator's own photographs of a product, in the order they gave them.
 *
 *  ⚠️ ONLY PHOTOGRAPHS, NEVER PAGE BANDS. `evidence.sections` holds both — a
 *  captured page is stored the same way — and showing a screenshot of somebody's
 *  store page back to them under the heading "Your photos" would be a lie about
 *  where it came from, which is the whole failure the provenance work exists to
 *  stop. `form: 'images'` is what distinguishes them. */
/**
 * Does this look like a page Twin could actually fetch?
 *
 * ⚠️ ONE RULE, TWO SCREENS. The add form refused a malformed link before
 * submitting; the detail card's Link box refused nothing and simply saved
 * whatever was typed, so the same creator typing the same thing was told
 * "That does not look like a full link" in one place and nothing at all in
 * the other — and the silent one is the box a product spends its life in.
 *
 * ⚖️ EMPTY IS VALID. A product with no page is a product, not a mistake; the
 * add form has said so since a baker with no website reached it. Emptiness is
 * refused, when it must be, by whoever needs a URL — never by this predicate.
 */
function looksLikeLink(v: string): boolean {
  const s = v.trim()
  return s === '' || /^https:\/\/\S+\.\S+/i.test(s) || looksLikeBareDomain(s)
}


function photoPathsOf(e: ProductEntityRecord): string[] {
  const ev = e.evidence
  if (!ev || ev === 'declined' || ev.form !== 'images') return []
  return [...ev.sections]
    .sort((a, b) => a.order - b.order)
    .map((x) => x.imagePath)
    .filter(Boolean)
}

/** Two letters for the brand's tile, from the brand's own name. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = (words.length > 1 ? words[0]!.charAt(0) + words[1]!.charAt(0) : (words[0] ?? '').slice(0, 2))
  return letters.toUpperCase() || '·'
}

/** A section's small caps title with its one-line explanation beside it. */
/** A list of rows: separate tiles on a phone, one card with dividers on a laptop. */
const LIST_CARD = 'flex flex-col gap-2 md:gap-0 md:divide-y md:divide-white/[0.08] md:overflow-hidden md:rounded-[24px] md:border md:border-white/[0.12] md:bg-[#13131A]'

function SectionLabel({ title, phoneTitle }: { title: string; phoneTitle?: string }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="text-[12px] font-bold uppercase tracking-[.08em] text-[#8D8475]">
        <span className="md:hidden">{phoneTitle ?? title}</span><span className="hidden md:inline">{title}</span>
      </span>
    </div>
  )
}

export default function ProductLibrary() {
  const [entities, setEntities] = useState<ProductEntityRecord[] | null>(null)
  // ⚠️ WHAT SHE IS SHOWN, WHICH IS NOT WHAT IS STORED. `entities` stays whole —
  // every count, save and reload below works on the real set — and only the
  // rendered list is narrowed to rows a creator actually put something into.
  // Filtering at the source would make an unconfirmed mint un-savable and
  // un-deletable, which is a worse version of the problem being fixed.
  // ⚖️ HER OWN THINGS FIRST, THEN WHAT SHE PROMOTES FOR OTHERS. Reported
  // 2026-09-22: "there's a brand and then there's products", and a flat list
  // made an affiliate item look like one of hers. Same rows, two groups, sorted
  // by the relationship she already gave — nothing new to answer.
  const isOwnProduct = (e: ProductEntityRecord) =>
    e.relationship === 'OWN_PRODUCT' || e.relationship === 'OWN_SERVICE'
  const suppliedEntities = (entities ?? []).filter(rowIsCreatorSupplied)
  const [brands, setBrands] = useState<Brand[] | null>(null)
  // ⚖️ WHICH BRAND "+ Add a product" WAS PRESSED INSIDE, so the new product is
  // filed under it the moment it exists. Null when added from anywhere else.
  const [addingToBrand, setAddingToBrand] = useState<string | null>(null)
  const [addingBrand, setAddingBrand] = useState(false)
  const brandIds = new Set((brands ?? []).map((b) => b.id))
  const underBrand = (e: ProductEntityRecord) => isOwnProduct(e) && !!e.brandId && brandIds.has(e.brandId)
  const saveBrandAndLink = async (b: BrandDraft) => {
    const ownerId = session?.user?.id
    if (!ownerId) return
    const saved = await saveBrand(ownerId, b)
    if (!saved) return
    const next = [...(brands ?? []).filter((x) => x.id !== saved.id), saved]
    setBrands(next)
    setAddingBrand(false)
    // ⚖️ WITH ONE BRAND, HER OWN PRODUCTS ARE ITS PRODUCTS — no question asked.
    if (next.length === 1) {
      const loose = (entities ?? []).filter((e) => isOwnProduct(e) && !e.brandId)
      await Promise.all(loose.map((e) => setProductBrand(e.id, saved.id).catch(() => undefined)))
      setEntities((prev) => (prev ?? []).map((e) =>
        isOwnProduct(e) && !e.brandId ? { ...e, brandId: saved.id } : e))
    }
  }
  const removeBrand = async (id: string) => {
    await deleteBrand(id)
    setBrands((prev) => (prev ?? []).filter((b) => b.id !== id))
    setEntities((prev) => (prev ?? []).map((e) => (e.brandId === id ? { ...e, brandId: null } : e)))
  }
  const [addPrefillUrl, setAddPrefillUrl] = useState<string | undefined>(undefined)
  const brandNameOf = (e: ProductEntityRecord) => (brands ?? []).find((b) => b.id === e.brandId)?.name ?? null
  const [openBrandId, setOpenBrandId] = useState<string | null>(null)
  const [addKind, setAddKind] = useState<'own' | 'promote' | 'any'>('any')
  const [addWhatOpen, setAddWhatOpen] = useState(false)
  const pickAddWhat = (w: AddWhat) => {
    setAddWhatOpen(false)
    if (w === 'brand') setAddingBrand(true)
    else addProductTo(null, undefined, w)
  }
  const addProductTo = (brandId: string | null, prefillUrl?: string, kind?: 'own' | 'promote' | 'any') => {
    setAddingToBrand(brandId); setAddPrefillUrl(prefillUrl)
    setAddKind(kind ?? (brandId ? 'own' : 'any')); setAddingNew(true)
  }
  const [suggestions, setSuggestions] = useState<ProductSuggestion[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  // ⚠️ THE CONFIRMATION WAS AT THE FOOT OF A CARD HUNDREDS OF PIXELS TALL.
  // "Saved." existed and was reported as missing, which is the same defect as
  // not having built it: a creator who edits the Name field looks AT the Name
  // field, not at the bottom of the card. The key is `${id}:${field}` so the
  // note appears beside the box that was actually edited.
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [savedKey, setSavedKey] = useState<string | null>(null)
  const [claimingId, setClaimingId] = useState<string | null>(null)
  // `addingNew` is the same attestation with no suggestion behind it.
  /** ⚠️ SETTINGS PROMISES "Add a product →" AND MUST NOT LAND SOMEBODY ON A LIST
   *  TO FIND THE BUTTON AGAIN. A deep link with no reader is the same dead
   *  affordance the Settings rebuild exists to remove — it just fails one screen
   *  later, where it is harder to notice. */
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [addingNew, setAddingNew] = useState(params.get('add') === '1')
  // Removal is confirmed in place rather than with a window.confirm, so the
  // consequence can be SPELLED OUT — a browser dialog cannot say what is lost.
  const [removingId, setRemovingId] = useState<string | null>(null)
  // Loaded WITH archived so the page can show what was withdrawn. The live list
  // stays the default everywhere else.
  const [archivedAll, setArchived] = useState<ProductEntityRecord[] | null>(null)
  // Seeded lazily from each entity's `product_url`; an entry exists only once a
  // creator has typed in that card's Link box.
  const [learnUrl, setLearnUrl] = useState<Record<string, string>>({})
  const [learning, setLearning] = useState<string | null>(null)
  // ⚠️ A RELATIONSHIP CHANGE IS ITS OWN EVENT, so it carries its own open /
  // busy / error state rather than borrowing the field-edit ones. Sharing them
  // would let a failed entitlement write report itself as a saved field.
  const [relOpen, setRelOpen] = useState<string | null>(null)
  const [relBusy, setRelBusy] = useState<string | null>(null)
  const [relErr, setRelErr] = useState<string | null>(null)
  const [claimBusy, setClaimBusy] = useState(false)
  const { session } = useAuth()
  const [voiceId, setVoiceId] = useState<string | null>(null)
  // ⚠️ THE ARCHIVED LIST USED TO SIT BELOW EVERYTHING, so a creator with four
  // products scrolled past four full editors to reach it — and the suggestions,
  // the one part of the page that asks for a decision, sat below THAT.
  //
  // ⚖️ TABS IN PLAIN ENGLISH, NOT "Active"/"Archived". "In use" and "Not in use"
  // say what Twin will do with them, which is the only thing the distinction
  // means; the internal word is `archived_at` and the creator never needs it.
  // ── THE LIBRARY IS A LIST, NOT EVERY FORM AT ONCE ────────────────────────
  //
  // ⚠️ REPORTED FROM PRODUCTION, TWICE: "two stupid big boxes in which I cannot
  // actually select anything", and before that "no proper confirmation of ui of
  // added products remove or edit". Every product rendered its ENTIRE editor
  // inline — name, summary, link, capability, photos, facts, relationship — so
  // two products made a page several screens long with no overview anywhere on
  // it. The controls existed; the shape of the screen hid them, and a control a
  // creator cannot find is a control nobody built.
  //
  // ⚖️ SO THE LIST ANSWERS "WHAT DO I HAVE" AND THE PANEL ANSWERS "WHAT ABOUT
  // THIS ONE". Exactly one product is open at a time, by id: two open editors is
  // the defect being fixed, and a set would let it back in.
  const [openId, setOpenId] = useState<string | null>(null)
  /** ⚠️ "I don't even know... it does not confirm me if they have been added."
   *  The dialog closed and the new row appeared several screens down, below
   *  whatever was already expanded — so on the one screen that matters, adding a
   *  product looked exactly like nothing happening. */
  const [justAdded, setJustAdded] = useState<string | null>(null)
  // ⚖️ THE REVIEW THAT FOLLOWS A READ. Requested 2026-09-22: "after adding a
  // product… a pop-up: we have found this about the product, this about your
  // brand — is this correct?" Opens once the worker has actually written
  // something, never on a guess of what it might find.
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [tab, setTab] = useState<'live' | 'retired'>('live')
  /** Storage path → signed URL, for photos already attached to a product. */
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  /** 0225 — product id → the creator's three optional story answers. */
  const [stories, setStories] = useState<Record<string, ProductStories>>({})
  const [candidates, setCandidates] = useState<Record<string, LookupCandidate[]>>({})
  const [availability, setAvailability] = useState<Record<string, ProductAvailability>>({})
  async function saveStory(id: string, key: keyof ProductStories, v: string) {
    const current = stories[id] ?? { almostWentWrong: null, customersSay: null, howItsMade: null }
    if ((current[key] ?? '') === v) return
    const fieldKey = `${id}:story-${key}`
    setSavingKey(fieldKey); setErr(null)
    try {
      const saved = await saveProductStories(id, { ...current, [key]: v || null })
      setStories((p) => ({ ...p, [id]: saved }))
      setSavedKey(fieldKey)
      window.setTimeout(() => setSavedKey((k) => (k === fieldKey ? null : k)), 2000)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That answer could not be saved.')
    } finally {
      setSavingKey((k) => (k === fieldKey ? null : k))
    }
  }
  const [addingPhotoTo, setAddingPhotoTo] = useState<string | null>(null)
  // ⚠️ "READING" MUST END ON SCREEN, NOT ONLY IN THE RULE. The 30-minute stall
  // in `productLifecycle` is evaluated at render, and nothing re-rendered an
  // idle page — so a stalled read kept saying "reading" until she clicked.
  // A slow tick, only while something is reading, makes the end visible.
  const [now, setNow] = useState(() => Date.now())
  const anyReading = (entities ?? []).some((x) => linkStatus(x, now) === 'READING'
    || productLifecycle(x, photoPathsOf(x).length, now) === 'READING')
  useEffect(() => {
    if (!anyReading) return
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [anyReading])
  // ⚖️ AND THE PAGE KEEPS LOOKING UNTIL THE READ ENDS. The popup's own poll gave
  // up after five minutes; this refreshes the rows every 20s while any read is
  // in flight, so success or failure lands without a reload.
  useEffect(() => {
    if (!anyReading) return
    const t = window.setInterval(() => {
      void loadProductEntities().then((rows) => setEntities(rows)).catch(() => { /* next tick */ })
    }, 20_000)
    return () => window.clearInterval(t)
  }, [anyReading])

  // ── ONE SUGGESTION, WITH ITS EVIDENCE, OR NONE ────────────────────────────
  //
  // ⚠️ THE PAGE USED TO RENDER EVERY ROW THE EXTRACTOR PRODUCED. Reported from a
  // real account: five cards, of which a content-series title, Zoom, an opinion
  // about posting frequency and a claim about growing a TikTok account. The rule
  // behind them amounted to "this noun appeared in a video, so perhaps commerce
  // has occurred", and `bestSuggestion` is the rule that replaces it — a named
  // commercial RELATIONSHIP, corroborated, or silence.
  //
  // ⚠️ THE TIES COME FROM THE ONBOARDING DRAFT AND ARE OFTEN ABSENT, which is
  // correct rather than convenient: they are held in local storage and never
  // persisted server-side, so on a second device there is nothing to read. An
  // empty list means "the question was never reached", NOT "I sell nothing", and
  // `suggestionsAllowed` treats those differently — so a missing draft permits
  // the suggestion instead of silently suppressing it. The creator who ANSWERED
  // "nothing commercial" is the only one this filter silences.
  const ties = (() => {
    const id = session?.user?.id
    if (!id) return null
    try { return readOnboardingDraft(localStorage, id)?.commercialTies ?? null } catch { return null }
  })()
  const picked = bestSuggestion(suggestions, ties)
  // The board's quiet line after "Not mine": said once, until the page reloads.
  const [notMineSaid, setNotMineSaid] = useState(false)
  const wide = useWide()

  /** ⚖️ SIGNING FAILS QUIETLY, PER PATH. A picture that will not sign is a
   *  missing thumbnail; it must never blank the product it belongs to. */
  async function signThumbs(rows: readonly ProductEntityRecord[]) {
    const paths = rows.flatMap((r) => photoPathsOf(r))
    if (paths.length === 0) return
    try {
      const signed = await signEditUrls(paths)
      setThumbs((prev) => ({ ...prev, ...signed }))
    } catch { /* a thumbnail is a convenience */ }
  }

  /** Add photos to a product that already exists.
   *
   *  ⚠️ THE GALLERY WAS WRITE-ONCE. Photos could only be attached while adding
   *  the product; afterwards there was no way in, so a creator who shot better
   *  pictures a week later had to delete and re-add the thing — losing its
   *  facts, its confirmations and its history to change a picture.
   *
   *  ⚖️ AND UPLOADING RE-READS. New pictures are new evidence; storing them
   *  without extraction would leave the writer working from the old set while
   *  the page showed the new one, which is the worst of both. */
  /**
   * REMOVE ONE PHOTO, WHICH WAS IMPOSSIBLE WHILE NOTHING STORED THE SET.
   *
   * ⚠️ REPORTED WITH THE PERSISTENCE BUG AND CAUSED BY IT: "no delete/replace on
   * uploaded photos — only add." You cannot take an item out of a list nobody
   * wrote down. Now that `evidence` holds the list, removal is rewriting it.
   *
   * ⚖️ THE FILE IN STORAGE IS LEFT ALONE, DELIBERATELY. Detaching is the
   * creator's intent; deleting the object is irreversible and is not what
   * "remove this photo" promises. The row stops pointing at it, which is what
   * every reader here goes through.
   */
  async function removePhotoFrom(entity: ProductEntityRecord, path: string) {
    const remaining = photoPathsOf(entity).filter((p) => p !== path)
    setAddingPhotoTo(entity.id); setErr(null)
    try {
      const stored = await updateEntityPresentation(entity.id, {
        // ⚠️ AN EMPTY SET IS null, NOT AN EMPTY EVIDENCE OBJECT. "She removed
        // the last photo" and "a capture produced no sections" are different
        // facts, and `photoPathsOf` already reads both as no photos — but only
        // null says nobody supplied any.
        evidence: remaining.length === 0 ? null : {
          form: 'images',
          linkRole: 'knowledge',
          url: null,
          capturedAt: new Date().toISOString(),
          sections: remaining.map((imagePath, order) => ({ order, label: '', imagePath })),
        },
      })
      if (stored) setEntities((prev) => (prev ?? []).map((x) => (x.id === entity.id ? stored : x)))
      setSaved(entity.id)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That photo could not be removed.')
    } finally {
      setAddingPhotoTo(null)
    }
  }

  /** REPLACE ONE PHOTO IN PLACE (2026-09-23: "no delete or replace").
   *  ⚖️ SAME ORDER AS ADDING: upload first, queue the re-read with the new set,
   *  and only then record the set on the row — so the row never names a file
   *  that has not finished uploading, and a failed upload leaves the old photo. */
  async function replacePhotoIn(entity: ProductEntityRecord, oldPath: string, file: File | null) {
    if (!file) return
    setAddingPhotoTo(entity.id); setErr(null)
    try {
      const dataUrl: string = await new Promise((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(String(r.result)); r.onerror = rej
        r.readAsDataURL(file)
      })
      const newPath = await uploadProductImage(dataUrl)
      const swapped = photoPathsOf(entity).map((p) => (p === oldPath ? newPath : p))
      try {
        await requestProductExtraction(entity.id, entity.productUrl ?? '', swapped)
      } catch (e) {
        // The photo is still hers; the failed re-read is RECORDED so the card
        // says so rather than "reading" (same rule as every enqueue site).
        try {
          await recordExtractionNeverStarted(entity.id, e)
          setEntities((prev) => (prev ?? []).map((x) => (
            x.id === entity.id ? { ...x, knowledgeFailedAt: new Date().toISOString() } : x)))
        } catch { /* the message below still lands */ }
      }
      const stored = await updateEntityPresentation(entity.id, {
        evidence: {
          form: 'images', linkRole: 'knowledge', url: null, capturedAt: new Date().toISOString(),
          sections: swapped.map((imagePath, order) => ({ order, label: '', imagePath })),
        },
      })
      if (stored) setEntities((prev) => (prev ?? []).map((x) => (x.id === entity.id ? stored : x)))
      const signed = await signEditUrls([newPath])
      setThumbs((prev) => ({ ...prev, ...signed }))
      setSaved(entity.id)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That photo could not be replaced.')
    } finally { setAddingPhotoTo(null) }
  }

  async function addPhotosTo(entity: ProductEntityRecord, files: FileList | null) {
    const ownerId = session?.user?.id
    if (!ownerId || !files || files.length === 0) return
    const existing = photoPathsOf(entity)
    const room = PHOTO_SLOTS - existing.length
    if (room <= 0) return
    setAddingPhotoTo(entity.id); setErr(null)
    try {
      const added: string[] = []
      for (const file of Array.from(files).slice(0, room)) {
        const dataUrl: string = await new Promise((res, rej) => {
          const r = new FileReader()
          r.onload = () => res(String(r.result)); r.onerror = rej
          r.readAsDataURL(file)
        })
        added.push(await uploadProductImage(dataUrl))
      }
      if (added.length === 0) return
      // ⚠️ ONLY THE ENQUEUE IS WRAPPED, NOT THE UPLOAD ABOVE IT. The outer catch
      // also covers a failed photo upload, where no read was ever attempted —
      // recording an import failure for that would invent a state rather than
      // report one, which is the defect this change exists to remove.
      try {
        await requestProductExtraction(entity.id, entity.productUrl ?? '', [...existing, ...added])
      } catch (e) {
        try {
          await recordExtractionNeverStarted(entity.id, e)
          setEntities((prev) => (prev ?? []).map((x) => (
            x.id === entity.id
              ? { ...x, knowledgeFailedAt: new Date().toISOString() }
              : x)))
        } catch { /* leave the row as it was; the message below still lands */ }
        throw e
      }
      // ⚠️⚠️ THE STEP THAT WAS MISSING, AND IT IS WHY "saved" WAS A LIE. Until
      // now the file reached storage, the path reached `enqueue-extraction`,
      // the analysis genuinely ran — and the ENTITY never recorded that it has
      // a photo. `photoPathsOf` reads `evidence.sections[].imagePath`; 0 of 28
      // production rows carried evidence at all, so every reload showed none.
      //
      // ⚖️ WRITTEN AFTER THE ENQUEUE SUCCEEDS, NOT BEFORE. A row claiming a
      // photo whose read was never queued is the mirror of this same defect.
      const nextPaths = [...existing, ...added]
      const stored = await updateEntityPresentation(entity.id, {
        evidence: {
          form: 'images',
          linkRole: 'knowledge',
          url: null,
          capturedAt: new Date().toISOString(),
          sections: nextPaths.map((imagePath, order) => ({ order, label: '', imagePath })),
        },
      })
      if (stored) setEntities((prev) => (prev ?? []).map((x) => (x.id === entity.id ? stored : x)))
      const signed = await signEditUrls(added)
      setThumbs((prev) => ({ ...prev, ...signed }))
      setSaved(entity.id)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That photo could not be added.')
    } finally { setAddingPhotoTo(null) }
  }

  // ⚠️ ESCAPE CLOSES THE ADD DIALOG, AND THE BACKDROP DOES NOT. A dialog that
  //  cannot be dismissed from the keyboard traps anyone not using a mouse, so
  //  Escape is not optional. The backdrop is the opposite case: this form holds
  //  typed answers and uploaded photos, and a mis-aimed click outside it would
  //  discard them with no undo. A deliberate keypress and a mis-aimed click are
  //  not the same gesture and must not have the same effect.
  //
  //  ⚖️ AND THE PAGE BEHIND IT DOES NOT SCROLL. Without this a phone scrolls the
  //  library under the dialog while the dialog stands still, which reads as the
  //  form having broken.
  useEffect(() => {
    if (!addingNew) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAddingNew(false) }
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      // Restored to what it WAS, not to '' — another component may own it.
      document.body.style.overflow = previous
    }
  }, [addingNew])

  // ⚖️ THE SAME TWO RULES FOR THE PRODUCT PANEL, and for the same reasons. It is
  // a dialog, so Escape must close it; the library behind it must not scroll
  // under a panel that stands still. Closing discards nothing — every field here
  // saves on blur — so unlike the add form, this one is safe to leave by
  // keyboard without a confirmation.
  useEffect(() => {
    if (openId === null) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { setOpenId(null); setRemovingId(null) }
    }
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [openId])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const rows = await loadProductEntities()
        if (!alive) return
        setEntities(rows)
        // Brands load beside the library and may fail alone; see `loadBrands`.
        void loadBrands().then((b) => { if (alive) setBrands(b) })
        // 0225 — separate and best effort; see `loadProductStories`.
        void loadProductStories().then((s) => { if (alive) setStories(s) }).catch(() => { /* optional */ })
        void loadLookupCandidates().then((c) => { if (alive) setCandidates(c) })
        // 0234 — sold out / partly sold out, from the shop's own stock.
        void loadProductAvailability().then((a) => { if (alive) setAvailability(a) })
        // ⚖️ THE PHOTOS EXISTED AND NOBODY COULD SEE THEM. A creator uploaded up
        // to four pictures at add time, extraction read them, and the page then
        // showed only the words it got out of them — so "did my photo arrive"
        // was unanswerable, and re-uploading the same picture was the only way
        // to find out. `edits` is private, so they have to be signed to render.
        void signThumbs(rows)
        // ⚖️ SUGGESTIONS ARE LOADED SEPARATELY AND MAY FAIL ALONE. They are a
        // convenience; the entities are the page. A knowledge-table error must
        // not blank out the products a creator actually registered.
        try {
          loadProductEntities({ includeArchived: true }).then((all) => {
          if (alive) setArchived(all)
        }).catch(() => { /* the archive view is optional */ })
        const s = await loadProductSuggestions(rows)
          if (alive) setSuggestions(s)
        } catch { /* the page works without them */ }
        // The voice an OWNED product is scoped to. Only needed to claim one, so
        // a failure here must not block the rest of the page.
        try {
          const voices = await listBrandVoices()
          if (alive) setVoiceId(voices[0]?.id ?? null)
        } catch { /* claiming an owned product will report it */ }
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : 'Could not load your products.')
      }
    })()
    return () => { alive = false }
  }, [])

  async function save(id: string, edit: Parameters<typeof updateEntityPresentation>[1]) {
    // ⚖️ THE FIELD COMES FROM THE EDIT ITSELF, so no call site has to be told
    // its own name and none can be forgotten as fields are added.
    const key = `${id}:${Object.keys(edit)[0] ?? ''}`
    setSavingKey(key)
    setSavingId(id); setErr(null)
    try {
      const updated = await updateEntityPresentation(id, edit)
      // ⚠️ RE-READ, DO NOT ECHO. Rendering the value we sent rather than the one
      // the database returned is precisely how onboarding came to believe it had
      // saved a product it had not.
      if (updated) setEntities((prev) => (prev ?? []).map((e) => (e.id === id ? updated : e)))
      setSaved(id)
      setSavedKey(key)
      window.setTimeout(() => setSavedKey((k) => (k === key ? null : k)), 2000)
      window.setTimeout(() => setSaved((s) => (s === id ? null : s)), 2000)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save that change.')
    } finally {
      setSavingId(null)
      // ⚠️ IN `finally`, NOT AFTER THE AWAIT. A failed save that leaves the box
      // saying "Saving…" for ever is a worse lie than no note at all.
      setSavingKey((k) => (k === key ? null : k))
    }
  }

  /** The save state of ONE field, rendered beside that field.
   *
   *  ⚠️ THE CARD ALREADY HAD "Saving… / Saved.", at its foot. It was reported
   *  as a missing save confirmation anyway, and that report is correct: a note
   *  the creator cannot see while looking at the box they edited is not a
   *  confirmation. Same state, put where the eye already is.
   *
   *  ⚖️ IT RENDERS AN EMPTY, FIXED-HEIGHT LINE WHEN THERE IS NOTHING TO SAY, so
   *  the fields below do not jump when a save lands. */
  function fieldNote(id: string, field: string) {
    const key = `${id}:${field}`
    return (
      <p className="mt-1 h-4 text-xs text-stone" data-testid={`save-note-${field}`}>
        {savingKey === key ? 'Saving…' : savedKey === key ? 'Saved.' : ''}
      </p>
    )
  }

  /** Record that the creator's tie to this product has changed.
   *
   *  ⚖️ THE COMMISSION ADDRESS TRAVELS WITH THE CHANGE, not after it. Leaving
   *  it to a second edit would put an AFFILIATE row on screen with no link for
   *  as long as the creator took to notice the box — and `changeEntityRelationship`
   *  clears the address on every other destination, so a later write is not
   *  where it belongs. */
  async function changeRelationship(id: string, next: EntityRelationship) {
    const current = (entities ?? []).find((x) => x.id === id)
    // ⚠️ NOT A CHANGE IS NOT A WRITE. Re-picking what is already stored would
    // bump `updated` and read afterwards as an entitlement change nobody made.
    if (!current || current.relationship === next) { setRelOpen(null); return }
    setRelBusy(id); setRelErr(null)
    try {
      const updated = await changeEntityRelationship(
        id,
        next as Exclude<EntityRelationship, 'NONE'>,
        next === 'AFFILIATE' ? current.affiliateUrl : null,
      )
      if (updated) {
        setEntities((prev) => (prev ?? []).map((x) => (x.id === id ? updated : x)))
        setRelOpen(null)
      } else {
        setRelErr('That relationship could not be recorded. Please try again.')
      }
    } catch (err) {
      setRelErr(err instanceof Error ? err.message : 'That relationship could not be recorded.')
    } finally { setRelBusy(null) }
  }

  // ⚠️ ONE PARAMETER TYPE FOR EVERY CLAIM PATH. Both forms above send
  // `ProductClaim`; restating the fields here was the third copy of the list.
  async function claim(s: ProductSuggestion | null, a: ProductClaim) {
    // ⚠️ AN EMPTY OWNER ID MUST NOT REACH THE INSERT. RLS is owner-scoped, so a
    // blank id fails somewhere deep with a policy error that reads as a bug in
    // the product form. Say the real thing instead.
    const ownerId = session?.user?.id
    if (!ownerId) { setErr('Please sign in again before adding a product.'); return }
    // An OWNED product is scoped to a voice, and the partial unique index is on
    // that column — claiming one without a voice would write an unscoped row
    // that the entitlement reader in generate-blueprint never finds.
    if ((a.relationship === 'OWN_PRODUCT' || a.relationship === 'OWN_SERVICE') && !voiceId) {
      setErr('We could not find your brand voice, so this cannot be saved as a product you own yet.')
      return
    }
    setClaimBusy(true); setErr(null)
    try {
      const claimed = await claimProductEntity(ownerId, voiceId, a)
      // ⚖️ FILED UNDER THE BRAND IT WAS ADDED FROM — or, with exactly one brand,
      // under that one, since there is nothing to choose. Only her OWN products:
      // an affiliate or sponsored item never belongs to her brand. A failed link
      // leaves the product unfiled, never unsaved.
      const targetBrand = claimed && (claimed.relationship === 'OWN_PRODUCT' || claimed.relationship === 'OWN_SERVICE')
        ? (addingToBrand ?? ((brands ?? []).length === 1 ? brands![0].id : null)) : null
      let created = claimed
      if (claimed && targetBrand) {
        try { await setProductBrand(claimed.id, targetBrand); created = { ...claimed, brandId: targetBrand } }
        catch { /* stays unfiled; the card still shows it */ }
      }
      // ⚠️⚠️ THE PHOTOS ADDED WITH THE PRODUCT WERE NEVER STORED ON IT (#19,
      // 2026-09-23). `attestedEntity` writes `evidence: null`, and the add form's
      // paths went only to the extraction job — so the product said "added",
      // the read ran, and on reload `photoPathsOf` found no photos at all.
      // ⚖️ WRITTEN HERE, AFTER THE UPLOADS FINISHED (the form's Add button is
      // disabled while any upload is in flight) and before the read is queued.
      // A failure costs the gallery, never the product, and is said out loud.
      const addedPhotos = (a.imagePaths ?? []).filter(Boolean)
      if (created && addedPhotos.length > 0) {
        try {
          const stored = await updateEntityPresentation(created.id, {
            evidence: {
              form: 'images', linkRole: 'knowledge', url: null, capturedAt: new Date().toISOString(),
              sections: addedPhotos.map((imagePath, order) => ({ order, label: '', imagePath })),
            },
          })
          if (stored) created = { ...stored, brandId: created.brandId }
          void signThumbs([created])
        } catch {
          setErr('Added, but the photos could not be attached. Open the product and add them again.')
        }
      }
      // 0225 — the three optional story answers, best effort.
      if (created && a.stories && Object.values(a.stories).some((v) => (v ?? '').trim() !== '')) {
        const id = created.id
        try {
          const saved = await saveProductStories(id, a.stories)
          setStories((p) => ({ ...p, [id]: saved }))
        } catch (e) {
          setErr(e instanceof Error ? e.message : 'Added, but your answers could not be saved.')
        }
      }
      setAddingToBrand(null)
      if (created) {
        setEntities((prev) => [...(prev ?? []), created])
        // ⚠️ EXTRACTION IS QUEUED, NOT AWAITED, AND ITS FAILURE IS NOT THE
        // CLAIM'S. The product now exists because a person said it is theirs —
        // that is the part that had to succeed. Reading the page is a
        // convenience that runs on the worker minutes later, and a reader that
        // could undo an attestation would be the wrong shape entirely.
        // ⚠️ NORMALISED AT THE BOUNDARY, ONCE. `requestProductExtraction`,
        // the edge function and the worker all require https; the creator does
        // not have to. See `normalizeLink`.
        // ⚖️ NO LINK, BUT HER BRAND HAS A SHOP: read the shop, and the worker
        // looks this product up there by name, so the "here is what we found"
        // popup still arrives.
        const url = normalizeLink(a.productUrl ?? '')
          // ⚠️ A BRAND WEBSITE IS STORED BARE ("thedogdaysco.com"); the extractor
          // requires https, so it is normalised here like every other link.
          || normalizeLink((brands ?? []).find((b) => b.id === targetBrand)?.website ?? '')
        const imgs = a.imagePaths ?? []
        // Nothing to read: go straight to the product so the rest can be filled in.
        if (!url && imgs.length === 0) setOpenId(created.id)
        if (url || imgs.length > 0) {
          try {
            await requestProductExtraction(created.id, url, imgs)
            // ⚖️ THE POPUP OPENS NOW, saying it is reading, and fills in when the
            // read lands. It belongs to ADDING — editing never raises it.
            setReviewId(created.id)
            void waitForReadThenReview(created.id, false)
          }
          catch (e) {
            // ⚠️ THE BANNER USED TO BE THE ONLY THING THAT KNEW. It said "we
            // could not start reading that page" and wrote nothing, so
            // `productLifecycle` — seeing a source, no knowledge and no
            // failure — returned READING and the card underneath said "Twin is
            // reading the page." Both messages on one screen, from one event.
            //
            // ⚖️ RECORDING IT MAKES EVERY READER AGREE: the card derives
            // IMPORT_FAILED, its Retry button appears, and the banner's promise
            // that you "can retry from the product below" becomes true.
            // Best-effort — a failed marker must never cost the creator the
            // product they just claimed, which is the part that had to succeed.
            try {
              await recordExtractionNeverStarted(created.id, e)
              setEntities((prev) => (prev ?? []).map((x) => (
                x.id === created.id
                  ? { ...x, knowledgeFailedAt: new Date().toISOString() }
                  : x)))
            } catch { /* the row keeps its old state; the banner still says so */ }
            setErr('Added, but we could not start reading that page. You can retry from the product below.')
          }
        }
        // Drop it from the suggestions — it is claimed now, and leaving it there
        // invites a second claim of the same thing.
        if (s) setSuggestions((prev) => prev.filter((x) => x.id !== s.id))
      }
      setClaimingId(null)
      setAddingNew(false)
      // ⚖️ NAMED, NOT "SAVED". "Added" alone does not tell a creator WHICH thing
      // landed, which is the actual question after a form closes.
      if (created) setJustAdded(cardTitle(created))
    } catch (e) {
      // ⚖️ THE ONE-PRODUCT-PER-VOICE REFUSAL GETS ITS OWN MESSAGE. Falling back
      // to a generic failure would leave a creator retrying a thing that will
      // never succeed, with no idea why.
      // ⚖️ TWO SITUATIONS NOW, NOT THREE, AND THE DISTINCTION THAT REMAINS IS THE
      // ONE THAT MATTERED. A commercial refusal must never wear a correctness
      // refusal's clothes. The third arm handled `OwnedEntityExistsError` —
      // "only one owned product per voice" — and 0186 established that rule was
      // wrong on three of five real accounts, so nothing raises it any more.
      setErr(e instanceof ProductLibraryFullError
        ? `${e.message} Archive a product you no longer use, or upgrade your plan.`
        : e instanceof Error ? e.message : 'Could not add that product.')
    } finally {
      setClaimBusy(false)
    }
  }

  async function archive(id: string) {
    setErr(null)
    try {
      await archiveProductEntity(id)
      // Re-read rather than mutating in place: `loadProductEntities` decides what
      // "live" means, and duplicating that rule here is how the two drift.
      setEntities(await loadProductEntities())
      setArchived(await loadProductEntities({ includeArchived: true }))
      setRemovingId(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not archive that product.')
    }
  }

  async function restore(id: string) {
    setErr(null)
    try {
      await restoreProductEntity(id)
      setEntities(await loadProductEntities())
      setArchived(await loadProductEntities({ includeArchived: true }))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not restore that product.')
    }
  }

  // ⚖️ NO LINK, NO PHOTO, NO BRAND WEBSITE: ask the worker to search the web
  // for the product by its name (worker/src/productWebSearch.ts). A match comes
  // back as a link plus facts marked `web_search`, and the panel asks her
  // "Found on <domain> — is this your product?" before any of it is trusted.
  async function learnFromWeb(id: string) {
    setErr(null)
    setLearning(id)
    try {
      try {
        await requestProductExtraction(id, '', [], { webSearch: true })
      } catch (e) {
        try { await recordExtractionNeverStarted(id, e) } catch { /* the outer catch still tells them */ }
        throw e
      }
      await waitForReadThenReview(id, false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not search the web for that product.')
    } finally {
      setLearning(null)
    }
  }

  async function answerWebFound(id: string, mine: boolean) {
    setErr(null)
    try {
      const updated = mine ? await confirmWebFoundProduct(id) : await rejectWebFoundProduct(id)
      if (updated) setEntities((prev) => (prev ?? []).map((e) => (e.id === id ? updated : e)))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save that answer.')
    }
  }

  async function learn(id: string, override?: string) {
    // ⚠️ FALLS BACK TO THE ENTITY'S OWN LINK, THE SAME FALLBACK THE BOX DISPLAYS.
    // The retry box is pre-filled with `e.productUrl` without requiring a
    // keystroke to populate `learnUrl` -- so reading `learnUrl` alone here would
    // send an empty string for the exact tap the box shows a real link for.
    const entity = (entities ?? []).find((x) => x.id === id)
    // `override` is the brand-shop lookup: state set in the same click has not
    // landed yet, so the URL is passed rather than read back.
    const url = normalizeLink(override ?? learnUrl[id] ?? entity?.productUrl ?? '')
    setErr(null)
    const ownerId = session?.user?.id
    if (!ownerId) { setErr('Please sign in again.'); return }
    setLearning(id)
    try {
      // ⚠️ THE LINK BECOMES THE PRODUCT'S LINK, AND IT DID NOT BEFORE. This box
      // sent the URL to the extractor and never wrote it to `product_url`, while
      // the Link field above wrote `product_url` and never re-read the page. Two
      // inputs, disjoint effects — so a creator could paste a page here, watch
      // Twin read it, and still find the Link field empty or holding an older
      // address. The most recent thing they told us was the one thing we did not
      // keep.
      //
      // ⚖️ ONE CANONICAL FIELD. `product_url` is what every other view reads, so
      // giving Twin a page to read IS telling us where the product lives. The
      // write is awaited before the extraction so a failure here surfaces as a
      // failure rather than leaving the two out of step.
      //
      // ⚖️ AND IT DOES NOT OVERWRITE AN IDENTICAL VALUE. `save` round-trips to
      // the server; skipping the no-op keeps a re-read from touching updated_at
      // and looking like an edit nobody made.
      if (url && url !== (entity?.productUrl ?? '')) {
        await save(id, { productUrl: url })
      }
      // ⚠️ THE RETRY PATH NEEDS THIS MOST. A creator who pressed "Try again" and
      // watched it fail silently would be returned to a card that says READING —
      // the state they pressed the button to escape.
      try {
        await requestProductExtraction(id, url)
      } catch (e) {
        try {
          await recordExtractionNeverStarted(id, e)
          setEntities((prev) => (prev ?? []).map((x) => (
            x.id === id ? { ...x, knowledgeFailedAt: new Date().toISOString() } : x)))
        } catch { /* the outer catch still tells them */ }
        throw e
      }
      // ⚖️ POLLS THE ENTITY, NOT THE JOB. A creator who reloads or comes back
      // tomorrow sees whatever the worker got to; watching a job id would lose
      // the result the moment the tab did.
      // ⚖️ NO POPUP WHEN READING FROM THE OPEN PRODUCT. Reported 2026-09-23:
      // "a pop up on a pop up". The panel itself shows what came back.
      await waitForReadThenReview(id, false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not read that page.')
    } finally {
      setLearning(null)
    }
  }

  /** Poll the entity until the worker has written what it read, then open the
   *  review. Polls the ENTITY, not the job: a reload keeps the result. */
  async function waitForReadThenReview(id: string, openReview = true) {
    // ⚠️ IT GAVE UP AFTER FIVE MINUTES, SILENTLY, while the popup still said it
    // was reading. It now waits exactly as long as the stall rule, and stops on
    // a recorded failure too — so the popup ends in success, failure or timeout.
    for (let i = 0; i < READ_STALLS_AFTER_MS / 3000; i++) {
      await new Promise((r) => window.setTimeout(r, 3000))
      const rows = await loadProductEntities()
      const found = rows.find((e) => e.id === id)
      if (found && found.knowledgeFailedAt && (found.knowledge ?? []).length === 0) {
        setEntities(rows)
        return
      }
      if (found && found.knowledge !== null) {
        setEntities(rows)
        void loadLookupCandidates().then(setCandidates)
        if (openReview && found.knowledge.length > 0) setReviewId(id)
        return
      }
    }
  }

  async function confirmFact(id: string, value: string) {
    setErr(null)
    try {
      const updated = await confirmProductFacts(id, [value])
      if (updated) setEntities((prev) => (prev ?? []).map((e) => (e.id === id ? updated : e)))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not confirm that.')
    }
  }

  async function remove(id: string) {
    setErr(null)
    try {
      await deleteProductEntity(id)
      setEntities((prev) => (prev ?? []).filter((e) => e.id !== id))
      setRemovingId(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not remove that product.')
    }
  }

  // ⚖️ FIND IT ON THE SHOP BY ITSELF. Reported 2026-09-22: a "Find … on the
  // shop" button "looks so stupid — it should find it yourself". When a product
  // is opened with no link, or only the shop's front page, and its brand has a
  // website, Twin looks it up there once per visit (worker:
  // shopProductLookup.ts). A match replaces the link with the product's page.
  const autoFound = useRef(new Set<string>())
  useEffect(() => {
    if (!openId || learning) return
    const e = (entities ?? []).find((x) => x.id === openId)
    if (!e || !e.name || autoFound.current.has(e.id)) return
    const site = (brands ?? []).find((b) => b.id === e.brandId)?.website
    if (!site) {
      // ⚖️ NOTHING TO SEARCH INSIDE, SO SEARCH THE WEB — once per visit, and
      // only for a product that has never been read and has no photo.
      if (e.productUrl || photoPathsOf(e).length > 0) return
      if (e.knowledge !== null && e.knowledge.length > 0) return
      autoFound.current.add(e.id)
      void learnFromWeb(e.id)
      return
    }
    const kind = pageKindOf(e.productUrl)
    if (e.productUrl && kind !== 'homepage' && kind !== 'collection') return
    autoFound.current.add(e.id)
    setLearnUrl((p) => ({ ...p, [e.id]: site }))
    void learn(e.id, site)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, entities, brands, learning])

  // ⚠️ AUDIT 2026-09-25: "Fill in the rest" looked dead on two products — it
  // opened the editor on a card scrolled out of sight behind the review popup.
  // Whatever opens a card now brings it into view.
  useEffect(() => {
    if (!openId) return
    const t = setTimeout(() => {
      const el = document.getElementById(`product-${openId}`)
      // Guarded: not every environment implements it (jsdom does not).
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
    return () => clearTimeout(t)
  }, [openId])

  const renderEntity = (e: ProductEntityRecord) => (
        <div key={e.id} id={`product-${e.id}`}>
        {openId !== e.id ? (() => {
          const state = productLifecycle(e, photoPathsOf(e).length)
          const needsYou = state !== 'READY' && state !== 'REVIEW_REQUIRED'
          const own = isOwnProduct(e)
          // Shared with Create's grouped picker: icon, tag and disclosure line.
          const kind = productKindOf(e)
          const offerLine = (e.offer ?? '').split('\n')[0]
          // ⚖️ THE TWO THINGS A SELLER CHECKS AT A GLANCE (#31): what it
          // costs and whether it can be bought. Price is the first CONFIRMED
          // one only; an unconfirmed price is not shown as if it were true.
          const price = (e.knowledge ?? []).find((f) => (f.field === 'price' || f.field === 'plan') && f.trust === 'usable')?.value
          // Laptop canvas L-Products: an own item with no price says so in amber
          // and offers "Add price" instead of "Ready".
          const noPrice = own && !needsYou && !offerLine.trim() && !price
          return (
        <div className="flex items-center gap-3 rounded-[13px] bg-[#07070a] px-3 py-[11px] md:min-h-[72px] md:gap-[14px] md:rounded-none md:bg-transparent md:px-[18px] md:py-3">
        <button
          type="button"
          onClick={() => { setOpenId(e.id); setRemovingId(null) }}
          // ⚖️ THE ROW NAMES ITSELF: without this the accessible name is every
          // line inside it run together, which is unreadable aloud.
          aria-label={`Open ${cardTitle(e)}`}
          className="pl-tap flex min-h-11 min-w-0 flex-grow items-center gap-3 rounded-[10px] text-left md:gap-[14px]"
        >
          <ProductKindIcon kind={kind} size={wide ? 'md' : 'sm'} />
          <span className="flex min-w-0 flex-grow flex-col gap-[2px] md:gap-1">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[14px] font-semibold text-cream md:text-[16px] md:font-[650]">{cardTitle(e)}</span>
              <ProductKindTag kind={kind} />
            </span>
            {/* ⚖️ ONE QUIET LINE. Reported 2026-09-23: "Check facts / You own
                this product / Twin found some things…" on every row was noise.
                A row speaks up only when the product needs something (the same
                shared sentence the panel uses); otherwise it shows its offer,
                or, for a brand she works with, the disclosure Twin adds. */}
            {(() => {
              // ⚖️ A LINK THAT FAILED OR TIMED OUT SAYS SO, AND WHY — never the
              // same words as a product with no link at all.
              const linkBroke = READ_DID_NOT_COME_BACK.has(state) && !!(e.productUrl ?? '').trim()
              const line = linkBroke ? linkStatusMessage(e, now)
                : needsYou ? LIFECYCLE_MESSAGE[state]
                : !own ? (KIND_PROMISE[kind] ?? '')
                : noPrice ? NO_PRICE_LINE
                : [offerLine || e.creatorSummary || '', price && !offerLine ? String(price).split('—')[0]!.trim().slice(0, 24) : '']
                  .filter(Boolean).join(' · ')
              return line ? (
                <span className={`truncate text-[12px] md:whitespace-pre md:text-[13.5px] ${noPrice ? 'text-amber' : 'text-[#8D8475] md:text-sand'}`}>{line}</span>
              ) : null
            })()}
          </span>
        </button>
          {availability[e.id]?.availability === 'sold_out' && (
            <span className="shrink-0 rounded-full bg-coral/15 px-[9px] py-[3px] text-[12px] font-bold text-coral">Sold out</span>
          )}
          {availability[e.id]?.availability === 'partly_sold_out' && (
            <span className="shrink-0 rounded-full bg-sand/15 px-[9px] py-[3px] text-[12px] font-bold text-sand">Some sold out</span>
          )}
          {/* ⚠️ AUDIT 2026-09-30: a product Twin cannot use yet said so, but
              offered nothing to do about it. It names the action: "Add details"
              while it needs something, "Add price" while it has no price. */}
          {needsYou ? (
            <>
              <span className="shrink-0 rounded-full bg-[rgba(255,179,71,0.12)] whitespace-nowrap px-2 py-[2px] text-[12px] font-bold text-[#FFCB85] md:hidden">Needs details</span>
              <button type="button" data-testid="add-details"
                onClick={() => { setOpenId(e.id); setRemovingId(null) }}
                className="pl-tap hidden h-[34px] shrink-0 items-center rounded-full border border-[rgba(255,179,71,0.5)] px-[14px] text-[13.5px] font-bold text-amber md:inline-flex">Add details</button>
            </>
          ) : noPrice ? (
            <button type="button" data-testid="add-price"
              onClick={() => { setOpenId(e.id); setRemovingId(null) }}
              className="pl-tap hidden h-[34px] shrink-0 items-center rounded-full border border-[rgba(255,179,71,0.5)] px-[14px] text-[13.5px] font-bold text-amber md:inline-flex">Add price</button>
          ) : (
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[rgba(101,229,216,0.1)] px-2 py-[2px] text-[12px] font-bold text-teal md:h-8 md:px-3 md:text-[13.5px]">Ready</span>
          )}
        </div>
          )
        })() : (
        <div
          key={e.id}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/60 p-3 backdrop-blur-sm sm:p-6"
        >
        <section className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-ink2 p-5 shadow-2xl sm:p-6">
          {/* ⚖️ CLOSING IS ALWAYS AVAILABLE AND NEVER DESTRUCTIVE. Every field
              here saves on blur, so there is nothing to discard and no
              "are you sure" to earn. */}
          <div className="mb-3 flex items-center justify-end">
            {/* ⚖️ NO aria-label HERE ON PURPOSE. "Done" is already a real name;
                an aria-label saying "Close" would mean the button a sighted
                creator reads as Done is a button voice control only answers to
                as Close. */}
            <button
              type="button"
              className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-stone hover:text-cream"
              onClick={() => { setOpenId(null); setRemovingId(null) }}
            >Done</button>
          </div>
          {/* ── WHERE THIS ONE IS, IN ONE LINE ───────────────────────────
              ⚠️ MOST STATES SAID NOTHING AT ALL. A product that was READY, or
              carrying unchecked guesses, or had no source yet, all opened with
              the same "Name" field — so "what is happening with this one" had
              to be worked out by reading down the card, and the owner's
              "Added, but we could not start reading that page" report is what
              that costs.
              ⚖️ ONE SENTENCE FROM THE SHARED MAP, never a second copy. The
              state and the words it renders cannot drift apart because there
              is only one of each. */}
          {/* ⚠️ REPORTED AS "no option to remove a product or edit it", AND BOTH
              EXIST. Removal has shipped since #355 — as `text-xs text-stone
              underline` at the foot of a card that runs the height of several
              screens — and every field is editable with nothing on the card
              saying so. A control a creator cannot find is, to them, a control
              nobody built, so the fix is discoverability, not a second button.

              ⚖️ ONE TRIGGER, MOVED — NOT ADDED. The card already carries two
              add buttons and two capability questions; answering this report
              with a second remove control would make the same mistake again. */}
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-cream">{cardTitle(e)}</h2>
              {/* ⚖️ ONE PLAIN LINE, NOT TILES. Reported 2026-09-22: "why have
                  you made it a tile". */}
              <p className="mt-1 text-sm text-sand">
                {relationshipLabel(e.relationship)}
                {(() => {
                  const b = (brands ?? []).find((x) => x.id === e.brandId)
                  return b ? <> · {b.name}</> : null
                })()}
              </p>
              <p className="mt-2 text-xs text-stone">
                {LIFECYCLE_MESSAGE[productLifecycle(e, photoPathsOf(e).length)]}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {/* ⚠️ THE LIBRARY WAS A LIST, NOT A SELECTOR. It showed a creator
                  every product they own and offered no way to make a video
                  about one — so the way to start a video about a specific
                  product was to start a video and hope the picker asked.
                  ⚖️ IT CARRIES THE CHOICE, IT DOES NOT DECIDE. The build screen
                  puts it through `selectProduct`, which refuses it on a video
                  that may not carry a product at all. */}
              <button
                type="button"
                className="btn-gradient rounded-lg px-2.5 py-1 text-xs"
                onClick={() => nav(`/v2?product=${encodeURIComponent(e.id)}`)}
              >Make a video about this</button>
              {removingId !== e.id && (
                <button
                  type="button"
                  className="rounded-lg border border-white/15 px-2.5 py-1 text-xs"
                  onClick={() => setRemovingId(e.id)}
                >Archive or remove</button>
              )}
            </div>
          </div>
          {/* ⚖️ THE CONFIRMATION SITS UNDER THE BUTTON THAT OPENED IT. It used
              to live in the footer while its trigger moved to the header, which
              would put the question a screen away from the click that asked it. */}
          {removingId === e.id && (
            <div className="mb-3 rounded-lg border border-white/10 p-3">
              <span className="text-xs">
                <span className="text-sand">
                  Archiving stops Twin using it in new videos; your existing scripts keep
                  their record of it. Removing deletes it entirely.
                </span>
                <button
                  type="button"
                  className="ml-2 font-medium"
                  onClick={() => void archive(e.id)}
                >Archive</button>
                <button
                  type="button"
                  className="ml-2 text-coral"
                  onClick={() => void remove(e.id)}
                >Delete for good</button>
                <button
                  type="button"
                  className="ml-2 text-stone"
                  onClick={() => setRemovingId(null)}
                >Keep</button>
              </span>
            </div>
          )}
          {/* ⚠️ THE EDIT AFFORDANCE, SAID IN WORDS. These are plain boxes that
              save on blur; nothing on the card told a creator either half of
              that, so "there is no way to edit it" is what the screen taught. */}
          <MissingList items={missingFor(e, photoPathsOf(e).length, capabilityQuestionFor(e) !== null)} />

          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold text-cream">Basics</p>
            <p className="text-[11px] text-stone">Edit any box — type in a box and it saves when you click away</p>
          </div>
          <label className="block text-xs font-medium uppercase tracking-wide text-stone">
            Name
          </label>
          <BlurText
            className="mt-1 w-full rounded-lg border border-white/12 px-3 py-2 text-sm"
            key={`name-${e.id}`}
            value={e.name ?? null}
            placeholder="What you call it on camera"
            onCommit={(v) => {
              if (v !== (e.name ?? '')) void save(e.id, { name: v || null })
            }}
          />
          {fieldNote(e.id, 'name')}

          {/* ⚠️ COLLECTED ONCE AND THEN UNREACHABLE. The add form asks "In one
              line, what is it and who is it for?" and stores it; this card never
              showed it, so it could not be corrected, and a product created
              before the field existed could never gain one.

              ⚠️ AND IT IS THE FIELD THAT MAKES A LINKLESS PRODUCT POSSIBLE.
              Observed live: a baker selling bread by pre-order, no website and
              never will be, met "Add a link or a photo and Twin can learn what
              this is" and then "Please paste a full https:// link" — two prompts
              demanding a URL, with the one field that answers them both absent
              from this card. A link is ONE way to describe a product, not the
              only one.

              ⚖️ AND THE WRITE PATH ALREADY EXISTED. `updateEntityPresentation`
              has accepted `creatorSummary` since 0177 and nothing ever called
              it with one — built, tested, and unreachable from the screen that
              needed it. */}
          <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-stone">
            In one line, what is it and who is it for?
          </label>
          {/* ⚠️⚠️ WHY IT CAME BACK EMPTY (2026-09-23): this box was keyed on
              `updated_at`, so any other field's save remounted it and threw away
              a half-typed sentence before its blur could save it. `BlurText`
              is keyed by product only — see components/ProductFields.tsx. */}
          <BlurText
            className="mt-1 w-full rounded-lg border border-white/12 px-3 py-2 text-sm"
            key={`summary-${e.id}`}
            value={e.creatorSummary ?? null}
            /* ⚠️⚠️ THIS NAMED SOMEBODY ELSE'S PRODUCT TO EVERY CREATOR. It read
               "Sourdough loaves, baked to order for people near me" — the
               baker this field was built for — on a candle maker's screen, in
               the same grey as a real value, in a box that saves on blur. The
               owner read it as data that had been pre-filled wrongly, which is
               a reasonable reading of a specific product sitting in a specific
               creator's product card.

               ⚖️ A PLACEHOLDER MAY SHOW THE SHAPE OF AN ANSWER, NEVER AN
               ANSWER. Naming a product nobody sells is an invented fact in the
               one field whose entire job is to be the creator's own sentence
               when no page can be read. */
            placeholder="What it is, and who it is for"
            onCommit={(v) => {
              if (v !== (e.creatorSummary ?? '')) void save(e.id, { creatorSummary: v || null })
            }}
          />
          {fieldNote(e.id, 'creatorSummary')}

          {/* ── THE OFFER, ON THE PRODUCT (0222) ───────────────────────────
              ⚠️ IT EXISTED ONLY ON THE ACCOUNT, AND A MODEL WROTE IT. 52 of 54
              ready voices carry a scanned `profile.offer` — one sentence per
              ACCOUNT, guessed from their posts, editable nowhere. A creator
              with two products had one offer between them.

              ⚖️ AND THE WRITER ALREADY REACHED FOR IT. Its CTA resolves
              `answers.offer ?? brief.offer ?? vp.offer ?? dna.product`, which
              falls back to the account-level guess because nothing narrower
              has ever existed. This box is the narrower thing. */}
          {/* ⚖️ OPTIONS AND PRICES, AS ROWS. Reported 2026-09-22: "offer … can
              be a drop down in which I can add variants and pricing, and it can
              be multiple". Still stored as the one `offer` text the writer
              reads — one "Option — price" per line, then "Includes: …". */}
          <p className="mt-4 block text-xs font-medium uppercase tracking-wide text-stone">
            Options &amp; prices
          </p>
          <p className="mt-0.5 text-xs text-stone">What does it cost, and what do they get? One row per size or style.</p>
          {/* ⚠️ KEYED BY PRODUCT ONLY — keyed on `updated_at` it remounted on any
              other field's save and dropped rows being typed (same race as the
              one-line box above). */}
          <OfferEditor
            key={`offer-${e.id}`}
            value={e.offer}
            found={placeFacts(e.knowledge ?? [], { url: e.productUrl, productName: e.name, brandName: brandNameOf(e) }).product
              .filter((f) => f.field === 'price' || f.field === 'plan').map((f) => f.value)}
            onSave={(v) => { if (v !== (e.offer ?? null)) void save(e.id, { offer: v }) }}
          />
          {fieldNote(e.id, 'offer')}

          {/* ⚖️ WHAT THIS PRODUCT'S SCRIPTS MUST NEVER SAY (Maya #6). Added
              to her standing list and her brand's, never replacing them. */}
          <ClaimBans
            key={`bans-${e.id}`}
            label="Never say about this product"
            hint="Added to your account's and brand's lists — e.g. can't promise this origin will return."
            initial={(e.restrictions as { forbiddenClaims?: string[] } | null)?.forbiddenClaims ?? []}
            onSave={(list) => setProductForbiddenClaims(e.id, list)} />

          {/* ⚠️ TWO BOXES FOR ONE FACT, AND THE SECOND ONE WAS THE ONLY ONE
              WITH A BUTTON. This Link field saved `product_url` and could not
              ask Twin to read it; the box inside "What Twin knows about it"
              could read a page — but existed ONLY while `knowledge === null`.
              So a creator whose page had been read once had no way to say "read
              it again", and a creator who had not could edit the address in the
              box above and watch the button below act on it. One fact wants one
              field.

              ⚖️ CONTROLLED, SO THE BUTTON ACTS ON WHAT IS ON SCREEN. The field
              was uncontrolled and saved on blur; a click saves and reads in the
              same gesture, and blur-then-click would have raced the state the
              button reads. `learnUrl` is that state, and `learn` already
              preferred it over the stored URL. */}
          <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-stone" htmlFor={`link-${e.id}`}>
            Link
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id={`link-${e.id}`}
              className="w-full rounded-lg border border-white/12 px-3 py-2 text-sm"
              value={learnUrl[e.id] ?? e.productUrl ?? ''}
              // ⚖️ A BARE DOMAIN IS FINE — "thedogdaysco.com" is saved as https://thedogdaysco.com.
              placeholder="yourshop.com/your-product"
              inputMode="url"
              onChange={(ev) => setLearnUrl((p) => ({ ...p, [e.id]: ev.target.value }))}
              onBlur={(ev) => {
                const v = ev.target.value.trim()
                // ⚖️ A MALFORMED LINK IS NOT SAVED. Storing it would hand the
                // worker a job that can only fail, and the failure would arrive
                // minutes later on a card that had already said "saved".
                if (!looksLikeLink(v)) return
                if (normalizeLink(v) !== (e.productUrl ?? '')) void save(e.id, { productUrl: normalizeLink(v) || null })
              }}
            />
            {/* ⚖️ ALWAYS OFFERED, NOT ONLY BEFORE THE FIRST READ. A page that
                changed is the ordinary case — a price, a new size, a product
                that sold out — and "Read it again" is how a creator says so. */}
            <button
              type="button"
              disabled={
                learning === e.id
                || (learnUrl[e.id] ?? e.productUrl ?? '').trim() === ''
                || !looksLikeLink(learnUrl[e.id] ?? e.productUrl ?? '')
              }
              className="whitespace-nowrap btn-gradient rounded-lg px-3 py-1.5 text-sm disabled:opacity-40"
              onClick={() => void learn(e.id)}
            >{learning === e.id
                ? 'Reading…'
                // ⚖️ THE WORD THE BANNER PROMISED. A failed import tells the
                // creator "You can retry from the product below"; a button
                // reading "Read the page" is not the thing they were sent to
                // find. The lifecycle names the state, so the label follows it
                // rather than re-deriving one from `knowledge === null` — which
                // cannot tell a failed read from a page never given.
                // ⚠️ A STALL READS THE SAME WORD, because to the creator it is
                // the same situation: a link is on file and nothing came back.
                // The states differ in whether the attempt reported; the button
                // differs in nothing at all.
                : READ_DID_NOT_COME_BACK.has(productLifecycle(e, photoPathsOf(e).length)) ? 'Retry'
                  : e.knowledge === null ? 'Read the page' : 'Read it again'}
            </button>
          </div>
          {/* ⚖️ FIND IT ON HER OWN SHOP. Reported 2026-09-22: "why can't you
              search for this product inside that brand?" When the product has
              no link, or its link is the shop's front page, and its brand has a
              website, this reads the brand's shop and the worker looks the
              product up BY NAME there (worker/src/shopProductLookup.ts). A
              match replaces the homepage link with the product's own page. */}
          {(() => {
            const brand = (brands ?? []).find((b) => b.id === e.brandId)
            const site = brand?.website
            const needs = !e.productUrl || pageKindOf(e.productUrl) === 'homepage' || pageKindOf(e.productUrl) === 'collection'
            // ⚖️ NO LINK AND NO BRAND WEBSITE: say what Twin will do instead.
            if (!site && !e.productUrl && e.name && photoPathsOf(e).length === 0) {
              return learning === e.id ? (
                <p className="mt-2 text-xs text-sand">Searching the web for “{e.name}”…</p>
              ) : (
                <p className="mt-2 text-xs text-stone">No link and no brand website — Twin will search the web for it.</p>
              )
            }
            if (!site || !needs || !e.name) return null
            // ⚖️ AUTOMATIC NOW — see `autoFound`. Only a status line remains.
            return learning === e.id ? (
              <p className="mt-2 text-xs text-sand">Looking for “{e.name}” on {site}…</p>
            ) : null
          })()}
          {/* ⚠️ NEXT TO ITS CAUSE. Errors on this page went to one banner at the
              top, so a creator who mistyped a link was told about it above the
              fold, away from the field that caused it. */}
          {!looksLikeLink(learnUrl[e.id] ?? '') && (
            <p className="mt-1 text-xs text-coral">
              That does not look like a web address — try something like twinai.com/shop
            </p>
          )}
          {fieldNote(e.id, 'productUrl')}
          {/* ⚠️ "NO LINK" AND "LINK FAILED" SAID APART (2026-09-23). */}
          <p data-testid="link-status" className={`text-xs ${['FAILED', 'TIMED_OUT'].includes(linkStatus(e, now)) ? 'text-coral' : 'text-stone'}`}>
            {linkStatusMessage(e, now)}
          </p>
          {/* ⚠️ AUDIT 2026-09-25: a script sold a sold-out bowl. Said here, where
              she manages the product, so she knows why her scripts will not ask
              people to buy it. */}
          {availability[e.id]?.availability === 'sold_out' && (
            <p data-testid="availability" className="mt-1 inline-block rounded-full bg-coral/15 px-2 py-0.5 text-xs text-coral">
              Sold out on your shop — scripts will ask people to follow for the restock, not to buy
            </p>
          )}
          {availability[e.id]?.availability === 'partly_sold_out' && (
            <p data-testid="availability" className="mt-1 text-xs text-sand">
              Sold out: {availability[e.id].soldOutVariants.join(', ')} — scripts will only point to what is left
            </p>
          )}
          {/* ⚖️ NOT FOUND BY ITS EXACT NAME — SO ASK, DON'T GUESS. Measured
              2026-09-23: her shop names each bandana by its print, and none is
              called "Reversible Scrunchie Bandana". The worker keeps the
              closest ones (0226); picking one reads that page as this product. */}
          {(candidates[e.id] ?? []).length > 0 && learning !== e.id && (
            <div className="mt-2 rounded-xl border border-teal/30 bg-teal/[0.05] p-3">
              <p className="text-sm text-cream">
                Twin couldn't find “{e.name}” by that exact name on your shop. Is it one of these?
              </p>
              <div className="mt-2 space-y-1.5">
                {candidates[e.id].map((c) => (
                  <button key={c.url} type="button"
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/12 px-3 py-2 text-left text-sm hover:border-white/30"
                    onClick={() => {
                      setCandidates((p) => { const n = { ...p }; delete n[e.id]; return n })
                      void clearLookupCandidates(e.id).catch(() => undefined)
                      setLearnUrl((p) => ({ ...p, [e.id]: c.url }))
                      void save(e.id, { productUrl: c.url }).then(() => learn(e.id, c.url))
                    }}>
                    <span className="truncate text-cream">{c.title}</span>
                    <span className="shrink-0 text-xs text-teal">This one</span>
                  </button>
                ))}
              </div>
              <button type="button" className="mt-2 text-xs text-stone underline hover:text-cream"
                onClick={() => {
                  setCandidates((p) => { const n = { ...p }; delete n[e.id]; return n })
                  void clearLookupCandidates(e.id).catch(() => undefined)
                }}>None of these — I'll paste the link</button>
            </div>
          )}
          {/* ⚖️ A PAGE TWIN FOUND BY ITSELF IS A QUESTION, NOT AN ANSWER. Its
              facts are marked `web_search` and wait for her; this asks the one
              thing that decides them all. "Not mine" clears the link and every
              fact read from it. */}
          {(() => {
            const host = webFoundHost(e)
            if (!host) return null
            return (
              <div className="mt-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-cream">
                <p>Found on {host} — is this your product?</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => void answerWebFound(e.id, true)}
                    className="rounded-md border border-white/20 px-2 py-1 hover:bg-white/[0.05]">Yes, that's it</button>
                  <button type="button" onClick={() => void answerWebFound(e.id, false)}
                    className="rounded-md border border-white/20 px-2 py-1 hover:bg-white/[0.05]">Not mine</button>
                </div>
              </div>
            )
          })()}
          {/* ⚠️ A HOMEPAGE IS NOT THIS PRODUCT'S PAGE, AND IT SAID NOTHING.
              Measured 2026-09-22: "Reversible Scrunchie Bandana" was linked to
              the shop's homepage, so everything Twin read was the brand's
              story, the site's cart buttons and other products' prices. The
              classifier now keeps those off the product (`placeFacts`); this
              tells her why, and the one thing that fixes it. */}
          {(() => {
            const kind = pageKindOf(e.productUrl)
            if (kind !== 'homepage' && kind !== 'collection') return null
            return (
              <p className="mt-1 text-xs text-sand">
                This is your shop's {kind === 'homepage' ? 'homepage' : 'list of products'}, not this product's own page.
                What Twin read there is about your brand, so it will not be used as facts about this product.
                Paste the link to this product's page to fix it.
              </p>
            )
          })()}

          {/* ⚠️ ONLY FOR AN AFFILIATE, AND THE FIELD EXISTED BEFORE THE BOX DID.
              `affiliate_url` has been on every entity since the entity contract
              was written, is selected on every load, and — measured 2026-08-30 —
              was written by NOTHING and read by NOTHING. `promoteToAffiliate`,
              its only writer, has no callers outside tests. So a creator who
              earns a commission had nowhere to tell us where the commission
              link points, and a script that mentioned the product could only
              ever send a viewer to the plain product page.

              ⚖️ A DIFFERENT FACT FROM `Link`, WHICH IS WHY IT IS A SECOND BOX
              RATHER THAN A RENAMED ONE. The link above is where the thing LIVES
              and is what the extractor reads; this is where the creator is PAID.
              Merging them would break the extractor for everyone who fills this
              in, and defaulting one to the other would quietly send viewers
              through a commission link on videos that never disclosed one.

              ⚖️ SHOWN ONLY WHEN THERE IS A COMMISSION TO POINT AT. Asking a
              creator for an affiliate address on a product they simply own is a
              question with no right answer, which is how a form teaches people
              to ignore it. */}
          {e.relationship === 'AFFILIATE' && (
            <>
              <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-stone">
                Affiliate link
              </label>
              <input
                className="mt-1 w-full rounded-lg border border-white/12 px-3 py-2 text-sm"
                key={`aff-${e.id}-${e.updated ?? ''}`}
                defaultValue={e.affiliateUrl ?? ''}
                placeholder="https://"
                onBlur={(ev) => {
                  const v = ev.target.value.trim()
                  if (v !== (e.affiliateUrl ?? '')) void save(e.id, { affiliateUrl: v || null })
                }}
              />
              <p className="mt-1 text-[11px] text-stone">
                Where you get paid. Scripts point people here instead of the plain product page. Leave it empty and they go to the link above.
              </p>
            </>
          )}

          {/* ⚠️ THE SAME QUESTION THE ADD FORM ASKS, IN THE SAME WORDS. This
              panel asked its own generic "Can you put it on screen?" of every
              product, while the add form asked a physical product whether they
              could have it WITH them and a screen product whether they could
              have it OPEN. One creator, one product, two different questions
              depending on which door they walked through — and the honest answer
              to one is not the answer to the other.

              ⚖️ AND A TYPE WHOSE ANSWER IS DISCARDED IS NOT ASKED AT ALL. A
              service has nothing to point a camera at and a community is filmed
              by holding your own phone up beside your face; `inferShowability`
              returns the same value for those whatever anybody picks. Asking
              anyway spends a creator's attention on an answer we throw away,
              which is the founding defect of this rebuild in miniature. They are
              told the fact instead. */}
          {/* ── WHAT KIND OF THING IT IS ─────────────────────────────────
              ⚠️ THE GUESS HAD NO CORRECTION, ON A CREATOR WHO NEEDED ONE. The
              kind is DERIVED from the onboarding work-kind answer and shown as
              "we'll treat it as your own physical product" — measured on an
              account selling a service, a physical product AND tutorials, whose
              only escape was to declare they own nothing at all.

              ⚖️ AND THE NEAR-MISS IS WORTH NAMING, because I nearly wrote it
              down as a lie of the codebase's. Onboarding says showability is
              "derived, marked inferred, and correctable from the Product
              Library" — and that was TRUE: showability had a corrector here all
              along. The kind never did. One field kept the promise and the one
              beside it was never asked to.

              ⚠️⚠️ AND A WRONG KIND IS THE WORST CASE BY THIS CODEBASE'S OWN
              RULE. `productEntity.ts` says it outright: "`OTHER` exists so the
              enum never forces a misclassification: `inferShowability` reads
              this to tell the Director what it may ask for, so a WRONG kind is
              worse than an unspecific one." The kind reaches the Director. An
              uncorrectable wrong one is a standing instruction built on a guess.

              ⚖️ IT SITS ABOVE THE CAPABILITY QUESTION BECAUSE IT DECIDES WHICH
              ONE IS ASKED. `capabilityQuestionFor` reads the kind, so correcting
              the kind re-renders the question underneath it — the same
              answer-changes-the-question-below shape the objective chips use.

              ⚖️ THE ADD FORM'S OWN LABELS, not a second set. `TYPE_CHOICES` is
              what a creator read when they first answered; showing different
              words for one stored field is how somebody learns their answer did
              not mean what they thought. */}
          </div>

          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <p className="text-sm font-semibold text-cream">Filming</p>
          <fieldset className="mt-3">
            <legend className="text-xs font-medium uppercase tracking-wide text-stone">
              What kind of thing is it?
            </legend>
            <div className="mt-2 space-y-1">
              {TYPE_CHOICES.map((t) => (
                <label key={t.value} className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name={`kind-${e.id}`}
                    className="mt-1"
                    checked={e.type === t.value}
                    onChange={() => void save(e.id, { type: t.value })}
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* ⚠️ TWO DERIVATIONS OF ONE RULE, HELD TOGETHER BY NOTHING. The add
              form asked `capabilityQuestion(...)` which branch to show; this
              card decided for itself with `type === 'PHYSICAL_PRODUCT' ?
              'physical' : 'screen'`. Enumerated 2026-09-08 over every
              EntityType × EntityRelationship, the two agree TODAY — so this is
              not a live wrong answer, it is the shape that produces one later,
              because nothing makes the copy follow when the authority changes.

              ⚖️ SO THE CARD ASKS THE AUTHORITY, and a parity test walks the
              whole product to keep it that way. `relationship` is passed
              because `capabilityQuestion` reads it. */}
          {capabilityQuestionFor(e) !== null ? (
            <fieldset className="mt-4">
              <legend className="text-xs font-medium uppercase tracking-wide text-stone">
                {CAPABILITY_PROMPT[capabilityQuestionFor(e)!]}
              </legend>
              {/* ── §T — A `NEVER` THE CREATOR'S OWN SENTENCE DISAGREES WITH ──
                  ⚠️ `showability` IS HAND-SET AND NOTHING WATCHED IT. `Custom
                  Bible Rebind` is stored SERVICE / NEVER while its summary reads
                  "full-grain leather … hand-stitched" — so the direction gate
                  gives that creator body-and-face direction only, and will never
                  tell her to hold up the thing she makes.

                  ⚖️ IT ASKS, IT DOES NOT CORRECT. The corrector is the radio
                  group directly below and has existed all along; what was
                  missing was any way to NOTICE. The detector argues only toward
                  SHOWING — a wrong NEVER costs a handling cue, a wrong ALWAYS
                  costs an invented prop — and quotes her own words back rather
                  than asserting a verdict. */}
              {showabilityContradiction(e.showability, e.creatorSummary) && (
                <p className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2 text-xs leading-relaxed text-sand">
                  You described this as{' '}
                  <span className="font-semibold text-cream">
                    “{showabilityContradiction(e.showability, e.creatorSummary)!.evidence.join('”, “')}”
                  </span>{' '}
                  — but it is saved as never showable, so your scripts will never
                  ask you to hold it up. If you can film it, change the answer below.
                </p>
              )}
              <div className="mt-2 space-y-1">
                {SHOW_OPTIONS.map((o) => (
                  <label key={o.value} className="flex items-start gap-2 text-sm">
                    <input
                      type="radio"
                      name={`show-${e.id}`}
                      className="mt-1"
                      checked={e.showability === o.value}
                      onChange={() => void save(e.id, { showability: o.value })}
                    />
                    <span>
                      {o.label}
                      <span className="block text-xs text-stone">{o.note}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <p className="mt-4 text-xs text-stone">{FIXED_SHOW_NOTE[e.type] ?? ''}</p>
          )}
          </div>

          {trialUser(session?.user?.id) && (
            <ProductDetailsByKind
              entity={e}
              onUpdated={(u) => setEntities((prev) => (prev ?? []).map((x) => (x.id === u.id ? u : x)))}
              onShowability={(v) => save(e.id, { showability: v })}
            />
          )}

          {/* ── WHAT IT LOOKS LIKE ───────────────────────────────────────
              ⚠️ THE PHOTOS WERE WRITE-ONCE AND INVISIBLE. They could be attached
              only while adding the product, and afterwards the page showed the
              WORDS extraction got out of them and never the pictures — so "did
              my photo arrive" had no answer, and changing one meant deleting the
              product and losing its facts, confirmations and history.
              ⚖️ SLOTS RATHER THAN A COUNTER. Four squares say how many there are
              and how many are left in one glance, without a sentence doing
              arithmetic at the creator. */}
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <p className="text-sm font-semibold text-cream">Photos</p>
            <p className="mt-1 text-xs text-stone">
              Your own pictures of the thing. Twin reads them for what it can see, and
              never states a price or a claim from a photo.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {photoPathsOf(e).map((path, i) => (
                <div key={path} className="w-16">
                <div className="relative h-16 w-16 overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
                  {thumbs[path]
                    ? <img src={thumbs[path]} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                    : <span className="grid h-full w-full place-items-center text-[10px] text-stone">…</span>}
                </div>
                  {/* ⚖️ REMOVE, NOT "DELETE". The file stays in storage; this row
                      stops pointing at it.
                      ⚠️ 2026-09-23 "no delete or replace — only add": the × was
                      hover-only (opacity-0), so on a phone it did not exist.
                      Both controls are now always visible, in words. */}
                  <div className="mt-1 flex justify-between text-[10px]">
                    <label className={`cursor-pointer text-teal underline ${addingPhotoTo === e.id ? 'pointer-events-none opacity-40' : ''}`}>
                      Replace
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        aria-label={`Replace photo ${i + 1}`}
                        disabled={addingPhotoTo === e.id}
                        onChange={(ev) => { void replacePhotoIn(e, path, ev.target.files?.[0] ?? null); ev.target.value = '' }}
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove photo ${i + 1}`}
                      disabled={addingPhotoTo === e.id}
                      onClick={() => void removePhotoFrom(e, path)}
                      className="text-stone underline hover:text-coral disabled:opacity-40"
                    >Remove</button>
                  </div>
                </div>
              ))}
              {photoPathsOf(e).length < PHOTO_SLOTS && (
                <label className="grid h-16 w-16 cursor-pointer place-items-center rounded-lg border border-dashed border-white/20 text-xs text-sand">
                  {addingPhotoTo === e.id ? '…' : '+'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    className="hidden"
                    disabled={addingPhotoTo === e.id}
                    onChange={(ev) => { void addPhotosTo(e, ev.target.files); ev.target.value = '' }}
                  />
                </label>
              )}
            </div>
            {addingPhotoTo === e.id && (
              <p className="mt-2 text-xs text-stone">
                Uploading, then re-reading everything you have given us about this product.
              </p>
            )}
          </div>

          {/* ── IN YOUR WORDS (0225, CTO decision 2026-09-23) ─────────────
              Three things no page says. Optional; scripts treat them as her own
              words about the product. Same component as the add form. */}
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <p className="text-sm font-semibold text-cream">In your words</p>
            <p className="mb-3 mt-0.5 text-xs text-stone">Optional. Things only you know — scripts use them as your own words.</p>
            <StoryFields key={`stories-${e.id}`} idPrefix={`story-${e.id}`} value={stories[e.id] ?? null}
              promoted={e.relationship === 'AFFILIATE' || e.relationship === 'SPONSOR'}
              onCommit={(key, v) => void saveStory(e.id, key, v)} />
            <p className="mt-1 h-4 text-xs text-stone">
              {savingKey?.startsWith(`${e.id}:story-`) ? 'Saving…' : savedKey?.startsWith(`${e.id}:story-`) ? 'Saved.' : ''}
            </p>
          </div>

          {/* ── WHAT TWIN KNOWS ABOUT THIS PRODUCT ───────────────────────
              ⚖️ NULL AND EMPTY SAY DIFFERENT THINGS. "Never extracted" offers a
              link; "read it and found nothing" says so, rather than pretending
              nobody ever tried. Same `unset ≠ false` rule as everywhere else. */}
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <p className="text-sm font-semibold text-cream">
              What Twin knows about it
            </p>

            {/* ⚠️ THE HALF-CREATED PRODUCT, REPORTED FROM A REAL ACCOUNT: "Added,
                but we could not start reading that page." A card that infers its
                own state from `knowledge === null` cannot tell "no link yet"
                from "reading right now", so it offered a link box to somebody
                who had already given one and said nothing about what was
                happening. `productLifecycle` names the state once, and the card
                renders it rather than re-deciding it. */}
            {productLifecycle(e, photoPathsOf(e).length) === 'READING' ? (
              <>
                <p className="mt-1 text-sm text-sand">{LIFECYCLE_MESSAGE.READING}</p>
                {e.productUrl && (
                  <p className="mt-1 break-all text-xs text-stone">{e.productUrl}</p>
                )}
              </>
            ) : e.knowledge === null ? (
              <>
                {/* ⚠️ THE BANNER PROMISES "retry from the product below", AND THIS
                    IS WHAT MAKES THAT TRUE RATHER THAN A DEAD END. `learn` already
                    re-enqueues the exact same job `requestProductExtraction`
                    starts on the first attempt — a failed IMPORT_FAILED read
                    reuses it rather than inventing a second mechanism, and the
                    link box is pre-filled with the URL already on file so a retry
                    is one tap, not a re-paste. */}
                {/* ⚠️ IT TOLD A CREATOR THEIR SCRIPTS WERE GUESSING WHILE THEIR
                    OWN SENTENCE SAT IN THE BOX ABOVE. `creator_summary` is not
                    decoration: `generate-blueprint` reads it at index.ts:6204
                    and writes it into the prompt when the page has not been
                    read. So "we know nothing about this" was false for exactly
                    the creator who had already answered — the baker with no
                    website, told twice to paste a URL.

                    ⚖️ THE LINK IS STILL OFFERED, because a read page carries
                    more than one line can. What changes is the claim about what
                    Twin currently knows, which was simply untrue. */}
                <p className="mt-1 text-sm text-sand">
                  {/* ⚠️ A STALLED READ USED TO LAND ON THE LAST LINE HERE and
                      be told to "Add a link above" — with its link sitting in
                      the box above, already read. That sentence is what made
                      the state look stuck rather than broken. */}
                  {READ_DID_NOT_COME_BACK.has(productLifecycle(e, photoPathsOf(e).length))
                    ? 'That read did not finish. Press Retry above to try the same link again, or change it first.'
                    : (e.creatorSummary ?? '').trim() !== ''
                      ? 'Twin will use the line you wrote above. Add a link and press Read the page if you want it to learn more than that line.'
                      : 'Add a link above and press Read the page, so your scripts can say what it actually does instead of guessing.'}
                </p>
                {/* ⚖️ THE SECOND LINK BOX LIVED HERE AND IS GONE. It is the
                    Link field above, which now carries the button — so this
                    panel points at it rather than offering a rival input whose
                    value could disagree with the one on file. */}
                {learning === e.id && (
                  <p className="mt-2 text-xs text-stone">
                    This keeps running if you leave — come back and it will be here.
                  </p>
                )}
              </>
            ) : e.knowledge.length === 0 ? (
              /* ⚖️ THE SHARED SENTENCE, NOT A SECOND ONE. This read "Twin read
                 that page and could not find anything usable on it" while
                 LIFECYCLE_MESSAGE.NOTHING_FOUND said something close but not
                 identical — two wordings for one state, drifting apart at
                 whatever rate the two files are edited. */
              <p className="mt-1 text-sm text-sand">{LIFECYCLE_MESSAGE.NOTHING_FOUND}</p>
            ) : (
              <>
                {(() => {
                  // ⚠️ GROUPED BY WHERE EACH FACT BELONGS, not by trust alone.
                  // Reported 2026-09-22: a bandana's card listed the SHOP's
                  // story, the site's "View cart" button and three other
                  // products' prices as facts about the bandana. `placeFacts`
                  // is the same rule the writer uses, so this screen shows
                  // exactly what a script will and will not say.
                  const placed = placeFacts(e.knowledge ?? [], { url: e.productUrl, productName: e.name, brandName: brandNameOf(e) })
                  // ⚖️ PRICES ARE THEIR OWN SECTION, BESIDE HER OWN OFFER. Reported
                  // 2026-09-22: prices and variants were mixed in with everything
                  // else, and "there's no option of offer over here".
                  const isPrice = (f: { field: string }) => f.field === 'price' || f.field === 'plan'
                  const usable = placed.product.filter((f) => f.trust === 'usable' && !isPrice(f))
                  const pending = placed.product.filter((f) => f.trust === 'needs_confirmation' && !isPrice(f))
                  const prices = placed.product.filter(isPrice)
                  return (
                    <>
                      <p className="mt-3 text-xs font-medium uppercase tracking-wide text-stone">About this product</p>
                      {usable.length === 0 && pending.length === 0 && (
                        <p className="mt-1 text-sm text-stone">
                          Nothing about this product itself yet.
                          {placed.brand.length > 0 ? ' What Twin read was about your brand — it is on the brand card.' : ''}
                          {' '}Paste the product's own page above, or add photos.
                        </p>
                      )}
                      {usable.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {usable.map((f) => (
                            <li key={`u-${f.field}-${f.value}`} className="text-sm">
                              <span className="text-stone">{f.field}: </span>{f.value}
                              <FactAge fact={f} />
                            </li>
                          ))}
                        </ul>
                      )}
                      {pending.length > 0 && (
                        <div className="mt-3 rounded-lg bg-amber-500/10 p-2">
                          {/* ⚠️ THE POINT OF THE WHOLE SPLIT. These carry a number
                              or promise a result, so they are shown and NOT given
                              to the writer until a person says they are true. */}
                          <p className="text-xs text-sand">
                            The page claims these. Twin will not say them until you confirm each one —
                            and confirm only what you can stand behind yourself, not just that the page says it.
                          </p>
                          <ul className="mt-2 space-y-1">
                            {pending.map((f) => (
                              <li key={`n-${f.field}-${f.value}`} className="flex items-start justify-between gap-2 text-sm">
                                <span>
                                  <span className="text-stone">{f.field}: </span>{f.value}
                                  <FactAge fact={f} />
                                </span>
                                <ClaimConfirm onConfirm={() => void confirmFact(e.id, f.value)} />
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="mt-4">
                        <p className="text-xs font-medium uppercase tracking-wide text-stone">Price &amp; options</p>
                        {e.offer && <p className="mt-1 text-sm"><span className="text-stone">Your words: </span>{e.offer}</p>}
                        {prices.length === 0 && !e.offer && (
                          <p className="mt-1 text-sm text-stone">No price yet. Add it under “Offer” above.</p>
                        )}
                        {prices.length > 0 && (
                          <ul className="mt-1 space-y-1">
                            {prices.map((f) => (
                              <li key={`p-${f.value}`} className="flex items-start justify-between gap-2 text-sm">
                                <span>{f.value}</span>
                                {f.trust === 'needs_confirmation' ? (
                                  <button type="button" className="whitespace-nowrap text-xs underline"
                                    onClick={() => void confirmFact(e.id, f.value)}>That's right</button>
                                ) : <span className="text-xs text-stone">confirmed</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      {placed.setAside.length > 0 && (
                        <p className="mt-2 text-xs text-stone">
                          Left out: {placed.setAside.length} website button{placed.setAside.length === 1 ? '' : 's'} or price{placed.setAside.length === 1 ? '' : 's'} from other products. Scripts will not use these.
                        </p>
                      )}
                    </>
                  )
                })()}
              </>
            )}
          </div>

          {/* ── "ASK US TO CHANGE IT" WAS NOT A ROUTE ─────────────────────
              ⚠️ REPORTED 2026-09-22 as "the relationship field doesn't appear
              to save." MEASURED, AND IT SAVES: production carries 2 AFFILIATE
              and 2 SPONSOR rows written by the add form, and the tie reaches
              the writer through `brief.promotes`. What was true is that it
              could not be CHANGED — this panel was text, and the escape hatch
              it offered ("Ask us") pointed at nobody. A creator whose deal had
              actually changed saw a field that would not take her answer.

              ⚖️ THE LOCK'S ARGUMENT SURVIVES INTACT, one layer down.
              `relationship` is an entitlement, so `EntityPresentationEdit`
              still forbids it and `updateEntityPresentation` still cannot
              write it. This calls `changeEntityRelationship`, which exists to
              be that deliberate second thing — and which clears the commission
              address on the way out of AFFILIATE, because a stale one would
              send a viewer through a commission link on a video that carried
              no disclosure. */}
          {/* ⚖️ WHICH BRAND — ASKED ONLY WHEN THERE IS A CHOICE. One brand
              links automatically; an affiliate or sponsored product never
              needs one, so it is never asked there. */}
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <p className="text-sm font-semibold text-cream">Brand &amp; relationship</p>
          {isOwnProduct(e) && (brands?.length ?? 0) > 1 && (
            <div className="mt-3">
              <label className="text-xs font-medium uppercase tracking-wide text-stone">Which brand is this for?</label>
              <select
                className="mt-1 w-full rounded-lg border border-white/12 bg-white/5 px-3 py-2 text-sm"
                value={e.brandId ?? ''}
                onChange={(ev) => {
                  const id = ev.target.value || null
                  void setProductBrand(e.id, id).then(() =>
                    setEntities((prev) => (prev ?? []).map((x) => (x.id === e.id ? { ...x, brandId: id } : x))))
                }}
              >
                <option value="">Not chosen yet</option>
                {(brands ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          )}
          <div className="mt-3">
            <p className="text-xs font-medium uppercase tracking-wide text-stone">
              Your relationship to it
            </p>
            <p className="mt-1 text-sm">
              {relationshipLabel(e.relationship)}
              {e.personalUse === 'CONFIRMED' && ' — and you use it yourself'}
            </p>
            {relOpen === e.id ? (
              <>
                <Choices
                  label="What is it now?"
                  options={RELATIONSHIP_CHOICES}
                  chosen={e.relationship as EntityRelationship}
                  onPick={(v) => void changeRelationship(e.id, v)}
                />
                <button
                  type="button"
                  className="mt-2 text-xs underline"
                  onClick={() => setRelOpen(null)}
                >Cancel</button>
              </>
            ) : (
              <>
                <p className="mt-1 text-[11px] text-stone">
                  Decides what scripts may claim and whether they disclose a paid tie.
                </p>
                <button
                  type="button"
                  className="mt-2 text-xs underline"
                  onClick={() => setRelOpen(e.id)}
                >This has changed</button>
              </>
            )}
            {relBusy === e.id && <p className="mt-2 text-xs text-stone">Saving…</p>}
            {relErr && relOpen === e.id && (
              <p className="mt-2 text-xs text-coral">{relErr}</p>
            )}
          </div>
          </div>

          {/* ⚖️ THE CARD-LEVEL NOTE STAYS FOR THE SAVES THAT ARE NOT A FIELD —
              the photo and capability writes below, which have no box to sit
              beside. Field edits now report next to the field they changed. */}
          <div className="mt-3">
            <p className="h-4 text-xs text-stone">
              {savingKey === null && savingId === e.id ? 'Saving…'
                : savedKey === null && saved === e.id ? 'Saved.' : ''}
            </p>
          </div>
        </section>
        </div>
      )}
        </div>
  )

  if (err && entities === null) {
    return <p className="rounded-lg bg-coral/10 px-3 py-2 text-sm text-coral">{err}</p>
  }
  if (entities === null) return <div className="page-glow min-h-[100dvh] px-5 py-8 md:px-14 md:py-12"><p className="mx-auto max-w-[952px] text-[15px] text-sand">Loading your products…</p></div>

  return (
    <div className="page-glow min-h-[100dvh] px-4 pb-[calc(32px+env(safe-area-inset-bottom))] pt-6 leading-[normal] text-cream md:px-10 md:py-12 lg:px-14">
    <div className="mx-auto flex max-w-[1000px] flex-col gap-[22px] md:gap-[26px] xl:max-w-[1220px]">
      {/* ⚠️ THE ACTION WAS ONLY REACHABLE FROM AN EMPTY STATE HALF A SCREEN
          DOWN, UNDER A PARAGRAPH. A creator who scrolled past it, or who had one
          product already, had to hunt for the way to add another. The primary
          thing you can do on a page belongs beside its title. */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="flex flex-grow flex-col gap-[6px] md:gap-2">
          {/* The phone board's top line: back to My Twin, and a quiet add-brand. */}
          <span className="flex items-center justify-between md:hidden">
            <button type="button" onClick={() => nav('/brain')} className="pl-tap min-h-11 text-[13px] text-[#8D8475]">← My Twin</button>
            {entities.length > 0 && !addingNew && !wide && (
              <button type="button" onClick={() => setAddingBrand(true)} className="pl-tap min-h-11 text-[13px] text-[#B7AE9F]">+ Brand</button>
            )}
          </span>
          <h1 className="m-0 text-[28px] font-bold tracking-[-0.025em] md:text-[46px] md:font-extrabold md:leading-[1.08] md:tracking-[-0.03em]">Brands &amp; products</h1>
          <p className="m-0 text-[13.5px] leading-[1.45] text-[#B7AE9F] md:text-[17px] md:leading-[1.4] md:text-sand">
            <span className="md:hidden">What Twin may talk about. It only mentions one when you pick it.</span>
            <span className="hidden md:inline">What Twin may talk about. Only when you pick it for a video.</span>
          </p>
        </div>
        {/* ⚠️ ONE ADD CONTROL ON SCREEN AT A TIME, AND THERE WERE THREE.
            Header, empty state, and a mid-page "Add another product" all opened
            the same dialog: an empty library showed two identical primary
            buttons, and a stocked one showed two more. Two buttons doing one
            thing is not twice the affordance — it is a creator wondering what
            the difference is.

            ⚖️ THE EMPTY STATE KEEPS ITS OWN, because there the button belongs
            beside the paragraph explaining why the library is empty. So the
            header's appears only once there is a list for it to sit above. */}
        {/* ⚠️ BRAND FIRST. Reported 2026-09-22: "why is Add a product bigger
            and Add another brand so small… first we can add brand then
            product." Once she has a brand, products are added from INSIDE it,
            so the header no longer competes with it; before she has one, the
            header offers the plain add as a quiet second choice. */}
        {/* ⚖️ EVERY WAY IN, AT THE TOP. Reported 2026-09-22: "add another
            brand — why is it so low", and the promote button sat under the
            whole list. All three adds now live beside the title. */}
        {/* ⚖️ ONE ADD ON SCREEN AT ANY WIDTH: here from 768px, the sticky bar
            at the foot of the page below it (the phone board). */}
        {/* ⚖️ ONE ADD, AND IT ASKS WHAT (laptop canvas L-Products / D18).
            The old pair "+ Add a brand" / "+ Add a product" is replaced by one
            Add that opens "What are you adding?": her brand, something she
            sells, or a brand she works with. Each door opens the library's own
            form, so nothing about how a product is saved changed. */}
        {!addingNew && wide && (
          <button type="button" onClick={() => setAddWhatOpen(true)}
            className="pl-tap hidden h-[52px] shrink-0 items-center gap-[10px] rounded-[18px] bg-cream px-[22px] text-[16.5px] font-bold text-[#07070A] md:flex">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            Add
          </button>
        )}
      </header>

      {/* ⚠️ ARRIVED FROM THE STUDIO, AND THE PAGE USED TO SAY NOTHING ABOUT IT.
          Choosing "something I sell" in the studio navigates here; before this
          the creator landed on an unchanged list with no statement of why, and
          no way back into the build. Reported exactly that way. */}
      {params.get('from') === 'studio' && entities.length > 0 && (
        <p className="rounded-lg border border-coral/30 bg-coral/[0.06] px-3 py-2 text-sm text-cream">
          Pick which product this video is about — press <strong>Make a video about this</strong> on
          one of them. Or <button
            type="button"
            className="underline"
            onClick={() => nav('/v2')}
          >go back and start without one</button>.
        </p>
      )}

      {addWhatOpen && <AddWhatDialog onPick={pickAddWhat} onClose={() => setAddWhatOpen(false)} />}

      {err && <p className="rounded-lg bg-coral/10 px-3 py-2 text-sm text-coral">{err}</p>}

      {/* ── ONE SUGGESTION, AT THE TOP, IN THE BOARD'S ASK CARD ──────────────
          ⚖️ IT CAME OUT OF HER OWN VIDEOS AND NOTHING IS ADDED UNTIL SHE SAYS SO.
          The quote is the sentence lifted from her transcripts; the line under it
          is the real evidence (`picked.verdict.reasons`), never a made-up count.
          "Yes, it's mine" opens the questions (`ClaimForm`), it does not claim:
          see the note on `ClaimForm` below. "Not mine" remembers the answer. */}
      {picked && (
        <>{[picked.item].map((s) => (
        <section key={s.id} className="pl-pop flex flex-col gap-4 rounded-[16px] border border-[rgba(255,179,71,0.28)] bg-[rgba(255,179,71,0.06)] p-[14px] md:flex-row md:rounded-[18px] md:items-center md:gap-[18px] md:px-5 md:py-[18px]">
          <span className="flex min-w-0 flex-grow flex-col gap-2 md:gap-[5px]">
            <span className="text-[12px] font-bold uppercase tracking-[.08em] text-[#FFCB85]">Is this something you sell?</span>
            <span className="text-[14.5px] font-semibold leading-[1.4] md:text-[15.5px] md:leading-[normal]">“{picked.item.text}”</span>
            <span className="text-[12.5px] text-[#B7AE9F] md:text-[13px]">
              {(() => { const r = picked.verdict.reasons.join(', '); return r.charAt(0).toUpperCase() + r.slice(1) })()}. Nothing is added until you say so.
            </span>
          </span>
          {claimingId !== picked.item.id && (
            <span className="flex shrink-0 gap-2 md:gap-[18px]">
              <button
                type="button"
                data-testid="suggestion-not-mine"
                className="pl-btn-ghost min-h-11 flex-1 px-[14px] py-[10px] text-[14px] md:min-h-0 md:flex-none"
                onClick={() => {
                  void dismissProductSuggestion(picked.item.id).catch(() => undefined)
                  setSuggestions((prev) => prev.filter((x) => x.id !== picked.item.id))
                  setNotMineSaid(true)
                }}
              >Not mine</button>
              <button
                type="button"
                className="btn-light pl-tap min-h-11 flex-1 px-[14px] py-[10px] md:min-h-0 md:flex-none"
                onClick={() => setClaimingId(picked.item.id)}
              >Yes, it’s mine</button>
            </span>
          )}
          {claimingId === picked.item.id && (
            <div className="w-full">
              <ClaimForm
                suggestion={picked.item}
                busy={claimBusy}
                onCancel={() => setClaimingId(null)}
                onClaim={(a) => void claim(s, a)}
              />
            </div>
          )}
        </section>
      ))}</>
      )}
      {notMineSaid && !picked && (
        <span role="status" className="pl-pop text-[13px] text-[#8D8475]">Got it. Twin won’t suggest that one again.</span>
      )}


      {/* ⚖️ THE SECOND TAB APPEARS ONLY WHEN THERE IS SOMETHING IN IT. A creator
          who has never retired a product should not be shown an empty room and
          asked to wonder what belongs in it. */}
      {(archivedAll ?? []).filter((a) => a.archivedAt).length > 0 && (
        <div className="flex gap-1 rounded-[12px] border border-white/[0.06] bg-[#131318] p-1">
          {([['live', 'In use'], ['retired', 'Not in use']] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`min-h-11 flex-1 rounded-[9px] px-3 py-2 text-[14px] font-semibold ${tab === k ? 'bg-white/10 text-cream' : 'text-sand'}`}
            >{label}</button>
          ))}
        </div>
      )}

      {tab === 'live' && entities.length === 0 && !addingNew && (
        <div className="rounded-[20px] border border-white/[0.08] bg-[#131318] p-6 text-[15px] leading-[1.55] text-sand">
          <p>
            You have not registered a product yet. Until you do, your scripts will not assume
            you have one — they will not invent a product for you, and they will not build a
            scene around showing one.
          </p>
          {/* ⚠️ THE EMPTY STATE USED TO BE A DEAD END. The only way in was a
              suggestion the extractor had already found, so a creator whose
              product was never mentioned on camera could not register it at all —
              and the page they were sent to told them, accurately, that they had
              no product and offered no way to fix that. */}
          <button
            type="button"
            className="mt-4 btn-gradient rounded-lg px-3 py-1.5 text-sm md:hidden"
            onClick={() => setAddingNew(true)}
          >Add a product</button>
        </div>
      )}

      {/* ⚠️ A PANEL IN THE FLOW SHOVED THE LIST DOWN THE PAGE. This was a
          `<section>` between the header and the products, so opening the form
          pushed everything a creator was looking at out from under them — and on
          a phone the list they were comparing against left the screen entirely.
          The form is a task on top of the library, not a new region of it.

          ⚖️ THE LIST STAYS MOUNTED BEHIND IT. Replacing the page would lose
          scroll position and any card state on cancel; a creator who opens the
          form to add a second product is usually looking at the first. */}
      {addingNew && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-[rgba(6,6,8,0.72)] backdrop-blur-[8px] md:items-start md:p-8 md:pt-10"
          // ⚠️ THE BACKDROP DELIBERATELY DOES NOT CLOSE, and that is not an
          // oversight. This form holds typed answers and uploaded photos; a
          // mis-aimed click outside it would discard work with no undo, which is
          // the most expensive accident this screen can have. Escape still
          // closes — a11y requires it and it is a deliberate keypress — and so
          // do Cancel and the × below.
          onMouseDown={(ev) => ev.stopPropagation()}
        >
          {/* ⚖️ `bg-ink2`, NOT `bg-ink`. `ink` is the PAGE background, so a dialog
              painted in it is a dialog with no visible edge against the thing it
              sits on — which is exactly what `product-library-is-readable`
              refuses, and it caught this on the first run. */}
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-product-title"
            className="pl-pop w-full max-w-[640px] rounded-t-[24px] border border-white/10 bg-[#131318] px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-[18px] shadow-[0_50px_120px_-40px_rgba(0,0,0,0.9)] md:rounded-[28px] md:border-white/[0.14] md:bg-[#17171D] md:px-[26px] md:py-[22px]"
          >
          <div className="flex items-start justify-between gap-3">
            {/* Laptop canvas D20 / D21: the door she came in by names the form. */}
            <span className="flex flex-col gap-[5px]">
              <h2 id="add-product-title" className="m-0 text-[22px] font-bold tracking-[-0.02em] md:text-[24px] md:font-extrabold">
                {addKind === 'own' ? 'Add what you sell' : addKind === 'promote' ? 'A brand you work with' : 'Add a product'}
              </h2>
              {addKind !== 'any' && (
                <span className="text-[14.5px] leading-[1.45] text-sand">
                  {addKind === 'own' ? 'Twin only says what you put here.' : 'Twin adds the right disclosure every time.'}
                </span>
              )}
            </span>
            <button
              type="button"
              aria-label="Close"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-white/[0.12] text-[18px] leading-none text-sand hover:text-cream md:rounded-full md:bg-[#13131A]"
              onClick={() => setAddingNew(false)}
            >×</button>
          </div>
          {/* ── GIVE TWIN SOMETHING TO INSPECT ──────────────────────────────
              ⚠️ THE OLD FLOW ASKED A CREATOR TO DESCRIBE THEIR OWN PRODUCT INTO
              A BLANK BOX, which is both the slowest way in and the least
              accurate: people summarise their product differently every time,
              and the summary is what the writer then had to work from.
              ⚖️ A LINK IS ONE PASTE AND IT IS THE THING ITSELF. Twin reads the
              page and comes back with what it found; the creator corrects only
              what matters. The questions that remain are the two that cannot be
              read off a page at all — what their relationship to it is, and
              whether they have used it — because those are permissions, and a
              permission read off a web page is a permission nobody granted. */}
          <StartFromLink
            initialUrl={addPrefillUrl}
            kind={addKind}
            busy={claimBusy}
            onCancel={() => setAddingNew(false)}
            onClaim={(a) => void claim(null, a)}
          />
          </section>
        </div>
      )}

      {/* ⚖️ THE THIRD ADD BUTTON LIVED HERE, between the tabs and the list,
          duplicating the header's. Removed rather than relabelled: renaming one
          of two identical actions only makes the creator look for the
          difference harder. */}

      {/* ⚠️ ONE NOTE, RENDERED WHERE THE EDIT HAPPENED. Declared here rather
          than inside the map so every field gets the identical wording — the
          card already carries two near-duplicate sentences that drifted. */}
      {/* ⚠️ THE CONFIRMATION THE ADD FLOW NEVER GAVE. See `justAdded`. */}
      {justAdded !== null && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-xl border border-teal/30 bg-teal/[0.06] px-4 py-3">
          <p className="text-sm text-cream">
            <span className="font-semibold">{justAdded}</span> is in your library.
            Twin is reading about it now — what it finds will pop up here to check.
          </p>
          <button
            type="button"
            aria-label="Dismiss"
            className="shrink-0 text-lg leading-none text-stone hover:text-cream"
            onClick={() => setJustAdded(null)}
          >×</button>
        </div>
      )}

      {/* ── ONE ROW PER PRODUCT; ONE PANEL FOR THE ONE BEING WORKED ON ──────
          ⚖️ THE ROW IS A BUTTON, not a card with a link in it. The whole thing
          is the target, because "click the product" is what a creator does. */}
      {/* ⚠️⚠️ AN INFERENCE IS NOT ONE OF HER PRODUCTS. `mintFromWorkKind` writes
          a row from the onboarding work-kind answer carrying nothing but a
          derived type — no name, no description she edited, no link — and it
          rendered as "Not named yet / You own this product" at the top of a
          library she was being asked to fill. She never added it.

          ⚖️ THE ROW IS NOT DELETED, AND THAT IS DELIBERATE. It still answers
          "do you have a product?" (see `rowAnswersProductQuestion`), still
          carries the type and showability she implied, and a `NONE` row still
          records "nothing to sell". Only the CARD goes — the earlier pass
          traded a wrong name for no name and left the phantom on screen. */}
      {tab === 'live' && entities !== null && brands !== null && (() => {
        // ⚖️ ONE BOX PER BRAND, ITS PRODUCTS INSIDE IT. Reported 2026-09-22:
        // "brand and product look so disconnected — it should appear like one."
        // The brand's header, what Twin knows about the brand, and its
        // products now share a single bordered card.
        const loose = suppliedEntities.filter((e) => isOwnProduct(e) && !underBrand(e))
        const promoted = suppliedEntities.filter((e) => !isOwnProduct(e))
        const suggestion = brands.length === 0 ? suggestBrand(entities) : null
        // Laptop canvas L-Products: two columns. Her brand and what she sells on
        // the left, brands she works with on the right. One column on a phone.
        return (
          <div className="flex flex-col gap-[22px] md:grid md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] md:items-start md:gap-7">
          <div className="flex flex-col gap-[22px] md:gap-7">
            {/* ⚖️ A SUGGESTED BRAND STAYS IN THE PAGE (it needs checking, not
                opening); an add she asked for opens as the board's dialog. */}
            {brands.length === 0 && suggestion && !addingBrand && (
              <section className="rounded-[18px] border border-teal/30 bg-teal/[0.04] p-[18px]">
                <p className="mb-2 text-sm font-semibold text-cream">Your brand — please check this</p>
                <BrandForm initial={suggestion}
                  isSuggestion onSave={saveBrandAndLink}
                  onCancel={null} />
              </section>
            )}
            {addingBrand && (
              <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-[rgba(6,6,8,0.72)] backdrop-blur-[8px] md:items-start md:p-8 md:pt-10">
                <section role="dialog" aria-modal="true" aria-labelledby="add-brand-title"
                  className="pl-pop flex w-full max-w-[600px] flex-col gap-[18px] rounded-t-[24px] border border-white/10 bg-[#131318] px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-6 md:rounded-[28px] md:border-white/[0.14] md:bg-[#17171D] md:px-[26px] md:py-6">
                  <span className="flex items-start gap-3">
                    <span className="flex flex-grow flex-col gap-1">
                      <b id="add-brand-title" className="text-[22px] tracking-[-0.02em] md:text-[24px] md:font-extrabold">Tell your twin about your brand</b>
                      <span className="text-[13.5px] leading-[1.45] text-[#B7AE9F] md:text-[14.5px]">A business you own. Its products sit under it, and you can make videos about the whole brand.</span>
                    </span>
                    <button type="button" aria-label="Close" onClick={() => setAddingBrand(false)}
                      className="pl-tap flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-white/10 text-[16px] text-cream md:rounded-full md:bg-[#13131A]">×</button>
                  </span>
                  <BrandForm initial={suggestion ?? { name: '', website: null, description: null }}
                    isSuggestion={suggestion !== null} onSave={saveBrandAndLink}
                    onCancel={() => setAddingBrand(false)} />
                </section>
              </div>
            )}
            {brands.length > 0 && (
              <section className="flex flex-col gap-[10px] md:gap-3">
                <SectionLabel title={brands.length > 1 ? 'Your brands' : 'Your brand'} />
                {brands.map((b) => {
                  const items = suppliedEntities.filter((e) => isOwnProduct(e) && e.brandId === b.id)
                  return (
                    <div key={b.id} className="flex flex-col gap-2 rounded-[16px] border border-white/[0.07] bg-[#111115] p-[14px] md:gap-0 md:overflow-hidden md:rounded-[24px] md:border-white/[0.12] md:bg-[#13131A] md:p-0">
                      {/* ⚠️ THE BRAND IS A THING YOU OPEN. Reported 2026-09-23:
                          "if I click Dog Days, something opens instead". Editing, what
                          Twin knows about it and removing it all live in its panel. */}
                      <button type="button" onClick={() => setOpenBrandId(b.id)}
                        aria-label={`Open ${b.name}`}
                        className="pl-tap flex w-full items-center gap-3 rounded-[12px] pb-1 text-left md:items-start md:gap-4 md:rounded-none md:border-b md:border-white/[0.08] md:p-5">
                        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[rgba(101,229,216,0.14)] text-[12.5px] font-extrabold tracking-[-0.02em] text-teal md:h-14 md:w-14 md:rounded-[16px] md:text-[19px]">
                          {initialsOf(b.name)}
                        </span>
                        <span className="flex min-w-0 flex-grow flex-col gap-[2px] md:gap-[6px]">
                          <span className="flex min-w-0 items-center gap-2 md:gap-[10px]">
                            <b className="truncate text-[15.5px] md:text-[21px] md:font-extrabold md:tracking-[-0.02em]">{b.name}</b>
                            <ProductKindTag kind="brand" />
                          </span>
                          {(b.description || b.website) && (
                            <span className="line-clamp-2 text-[12px] text-[#8D8475] md:text-[14.5px] md:text-sand">{b.description || b.website!.replace(/^https?:\/\/(www\.)?/, '')}</span>
                          )}
                        </span>
                        <span aria-hidden className="hidden h-[38px] shrink-0 items-center gap-1 rounded-full border border-white/[0.16] px-[14px] text-[14px] font-semibold text-cream md:inline-flex">
                          Open
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
                        </span>
                      </button>
                      {items.length > 0 && (
                        <div className="hidden px-5 pb-[2px] pt-3 text-[12px] font-bold uppercase tracking-[.08em] text-stone md:block">Its products · {items.length}</div>
                      )}
                      <div className="flex flex-col gap-2 md:gap-0 md:divide-y md:divide-white/[0.08]">{items.map(renderEntity)}</div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 md:border-t md:border-white/[0.08] md:px-5 md:py-3">
                        <button type="button" onClick={() => addProductTo(b.id)}
                          className="pl-tap min-h-11 self-start rounded-[10px] border border-dashed border-white/[0.16] bg-transparent px-3 py-[9px] text-left text-[13px] text-[#B7AE9F] md:min-h-0 md:text-[14px]">
                          + Add a product to {b.name}
                        </button>
                        {items.length === 0 && b.website && (
                          <button type="button" onClick={() => addProductTo(b.id, b.website!)}
                            className="pl-tap min-h-11 text-[13px] text-teal md:min-h-0">{b.name} is the product itself</button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </section>
            )}
            {loose.length > 0 && (
              <section className="flex flex-col gap-[10px] md:gap-3">
                <SectionLabel title={brands.length > 0 ? 'Products without a brand' : 'Your products'}
                  phoneTitle={brands.length > 0 ? 'Without a brand' : 'Your products'} />
                <div className={LIST_CARD}>{loose.map(renderEntity)}</div>
              </section>
            )}
          </div>
          <div className="flex flex-col gap-[22px] md:gap-3">
            {promoted.length > 0 && (
              <section className="flex flex-col gap-[10px] md:gap-3">
                <SectionLabel title="Brands you work with" phoneTitle="You promote for others" />
                <div className={LIST_CARD}>{promoted.map(renderEntity)}</div>
              </section>
            )}
            {entities.length > 0 && (
              <p className="m-0 hidden rounded-[18px] border border-dashed border-white/[0.18] px-4 py-[14px] text-[14px] leading-[1.45] text-stone md:block">
                {promoted.length > 0
                  ? 'Twin never mentions any of these unless you pick one for a video.'
                  : 'No brand deals yet. Use Add for an affiliate or sponsored brand, and Twin adds the disclosure.'}
              </p>
            )}
          </div>
          </div>
        )
      })()}

      {openBrandId && brands && (() => {
        const b = brands.find((x) => x.id === openBrandId)
        if (!b) return null
        const facts: string[] = []
        for (const e of suppliedEntities.filter((x) => x.brandId === b.id)) {
          for (const f of placeFacts(e.knowledge ?? [], { url: e.productUrl, productName: e.name, brandName: b.name }).brand) {
            if (!facts.includes(f.value)) facts.push(f.value)
          }
        }
        return (
          <BrandPanel brand={b} facts={facts}
            productCount={suppliedEntities.filter((x) => x.brandId === b.id).length}
            onSave={saveBrandAndLink}
            onRemove={async () => { await removeBrand(b.id); setOpenBrandId(null) }}
            onClose={() => setOpenBrandId(null)} />
        )
      })()}

      {reviewId && (() => {
        const e = (entities ?? []).find((x) => x.id === reviewId)
        if (!e) return null
        const placed = placeFacts(e.knowledge ?? [], { url: e.productUrl, productName: e.name, brandName: brandNameOf(e) })
        const isPrice = (f: { field: string }) => f.field === 'price' || f.field === 'plan'
        const Row = ({ f }: { f: ProductFact }) => (
          <li className="flex items-start justify-between gap-3 py-1 text-sm">
            <span><span className="text-stone">{f.field}: </span>{f.value}</span>
            {f.trust === 'needs_confirmation' ? (
              isOutcomeClaim(f)
                ? <ClaimConfirm onConfirm={() => void confirmFact(e.id, f.value)} />
                : <button type="button" className="whitespace-nowrap rounded-md border border-white/20 px-2 py-0.5 text-xs hover:border-white/40"
                    onClick={() => void confirmFact(e.id, f.value)}>That's right</button>
            ) : <span className="whitespace-nowrap text-xs text-stone">✓ Twin will use this</span>}
          </li>
        )
        const product = placed.product.filter((f) => !isPrice(f))
        const prices = placed.product.filter(isPrice)
        return (
          <div role="dialog" aria-modal="true" aria-labelledby="review-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-ink2 p-5 shadow-2xl">
              <p className="text-[11px] font-medium uppercase tracking-wide text-teal">Added</p>
              <h2 id="review-title" className="mt-0.5 text-lg font-semibold">{cardTitle(e)}</h2>
              {/* ⚖️ THREE ENDINGS, NEVER AN OPEN ONE (2026-09-23): found,
                  failed (with Retry), or timed out (with Retry). */}
              {READ_DID_NOT_COME_BACK.has(productLifecycle(e, photoPathsOf(e).length, now)) ? (
                <div className="mt-3 text-sm text-coral">
                  <p>{e.productUrl ? linkStatusMessage(e, now) : LIFECYCLE_MESSAGE[productLifecycle(e, photoPathsOf(e).length, now)]}</p>
                  <button type="button" className="mt-2 rounded-lg border border-white/20 px-3 py-1 text-xs text-cream hover:border-white/40"
                    disabled={learning === e.id}
                    onClick={() => { void learn(e.id); void waitForReadThenReview(e.id, true) }}>
                    {learning === e.id ? 'Reading…' : 'Retry'}
                  </button>
                </div>
              ) : e.knowledge === null ? (
                <>
                <p className="mt-3 flex items-center gap-2 text-sm text-sand">
                  <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-teal" />
                  Twin is reading about it{e.productUrl ? ` on ${e.productUrl.replace(/^https?:\/\/(www\.)?/, '')}` : ''}… usually a few minutes. If it has not finished in 30 minutes it stops and you can retry.
                </p>
                {/* ⚠️ AUDIT 2026-09-25: this held her in place for the whole read.
                    The read runs on the server and the product is already saved,
                    so she can leave; the popup returns here when the read lands. */}
                <button type="button" className="mt-3 w-full rounded-lg border border-white/20 px-3 py-2 text-sm text-cream hover:border-white/40"
                  onClick={() => setReviewId(null)}>
                  Keep working — I'll show you what it finds when it's done
                </button>
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm text-sand">
                    Here's what Twin found. Tick what's right — Twin won't say the rest in a script until you do.
                  </p>
                  <section className="mt-4">
                    <p className="text-xs font-medium uppercase tracking-wide text-stone">About this product</p>
                    {product.length > 0 ? <ul className="mt-1 divide-y divide-white/5">{product.map((f) => <Row key={`r-${f.field}-${f.value}`} f={f} />)}</ul>
                      : <p className="mt-1 text-sm text-stone">Nothing about this product itself was found. You can add a link or photos next.</p>}
                  </section>
                  {/* ⚖️ SAID OUT LOUD, NOT LEFT BLANK (2026-09-23): the page's
                      cart buttons are never a spoken call to action. */}
                  {!placed.product.some((f) => f.field === 'cta') && (
                    <p className="mt-3 text-xs text-stone">
                      No call to action you would say on camera was found on this page
                      {placed.setAside.some((f) => f.field === 'cta') ? ' — its shop buttons (like "View cart" or "Check out") were left out' : ''}.
                      Scripts will use your own.
                    </p>
                  )}
                  {prices.length > 0 && (
                    <section className="mt-4">
                      <p className="text-xs font-medium uppercase tracking-wide text-stone">Prices</p>
                      <ul className="mt-1 divide-y divide-white/5">{prices.map((f) => <Row key={`rp-${f.value}`} f={f} />)}</ul>
                    </section>
                  )}
                </>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" className="rounded-lg border border-white/15 px-4 py-1.5 text-sm hover:border-white/30"
                  onClick={() => setReviewId(null)}>Close</button>
                {/* ⚖️ THE REST OF THE PRODUCT, NEXT. Reported 2026-09-23: "only
                    present after I edit it — add and edit, that's stupid". */}
                <button type="button" className="btn-gradient rounded-lg px-4 py-1.5 text-sm"
                  onClick={() => { setReviewId(null); setOpenId(e.id) }}>Fill in the rest →</button>
              </div>
            </div>
          </div>
        )
      })()}

      {tab === 'retired' && (
        <section>
          <p className="text-sm text-sand">
            Twin will not use these in new videos. Scripts you have already made keep their
            record of them.
          </p>
          <ul className="mt-3 space-y-2">
            {(archivedAll ?? []).filter((a) => a.archivedAt).map((a) => (
              <li key={a.id} className="flex items-center justify-between rounded-lg border border-white/10 px-3 py-2 text-sm">
                <span>
                  {a.name ?? 'Unnamed product'}
                  <span className="block text-xs text-stone">
                    {relationshipLabel(a.relationship)}
                  </span>
                </span>
                <button
                  type="button"
                  className="text-xs underline"
                  onClick={() => void restore(a.id)}
                >Restore</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* The phone board's one primary action: a sticky bar above the tab bar. */}
      {entities.length > 0 && !addingNew && !wide && (
        <div className="sticky bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 -mx-4 bg-[linear-gradient(180deg,rgba(7,7,10,0),#07070a_35%)] px-4 pb-3 pt-[14px] md:hidden">
          <button type="button" onClick={() => addProductTo(null, undefined, 'any')}
            className="btn-gradient pl-tap w-full rounded-[14px] p-[15px] text-[16px] font-bold">+ Add a product</button>
        </div>
      )}
    </div>
    </div>
  )
}

/** HOW OLD THIS FACT IS, AND WHERE IT CAME FROM.
 *
 *  ⚠️ `extractedAt` AND `sourceUrl` WERE STORED ON EVERY FACT AND READ BY
 *  NOTHING. The timestamp's own definition says why it exists — "Pricing ages in
 *  weeks; a category does not" — and the URL's says "so a creator correcting it
 *  can go and look". Neither reached a screen, so a creator had no way to tell a
 *  price read this morning from one read in the spring, and no way to check a
 *  fact they doubted.
 *
 *  ⚖️ STALE IS A PROMPT, NOT A WARNING. A four-month-old price is probably still
 *  right. This marks it worth a glance and links the page it came from; nothing
 *  is refused and no script is blocked, because blocking on a maybe would stop a
 *  creator working for no gain.
 *
 *  ⚖️ AND THE AGE IS ONLY SHOWN WHEN IT MEANS SOMETHING. Stamping every line
 *  with "read 2 days ago" is noise that trains people to stop reading the line —
 *  the same way a staleness indicator on a product's NAME would. */
function FactAge({ fact }: { fact: ProductFact }) {
  const stale = isStale(fact, new Date())
  const days = factAgeDays(fact, new Date())
  if (!stale) return <FactOrigin fact={fact} />
  return (
    <span className="ml-1.5 whitespace-nowrap text-xs text-amber-700">
      {Number.isFinite(days)
        ? `read ${Math.round(days)} days ago — worth re-checking`
        : 'age unknown — worth re-checking'}
      <FactOrigin fact={fact} />
    </span>
  )
}

/** WHERE THIS CAME FROM, SAID IN WORDS.
 *
 *  ⚠️ THE WORD "source" ON A LINK ANSWERED THE WRONG QUESTION. It told a creator
 *  that an origin EXISTS and never what it was, and a fact with no link — one
 *  read off a photograph they uploaded, or one they typed themselves — said
 *  nothing at all. The review test is "where did every critical fact come
 *  from, within seconds", and a link labelled `source` fails it.
 *
 *  ⚖️ AND TWO ORIGINS EARN A SECOND LOOK RATHER THAN A REFUSAL. Marketing copy
 *  is written to persuade and a photograph is a machine's reading of an image;
 *  both are usable and neither is a claim the page itself made. Marking them is
 *  a prompt to check, not a block — the trust split already decides what may
 *  reach the writer, and saying it twice in two different vocabularies is how
 *  two rules come to disagree. */
function FactOrigin({ fact }: { fact: ProductFact }) {
  const label = SOURCE_LABEL[fact.source]
  const tone = sourceWarrantsAttention(fact.source) ? 'text-amber-700' : 'text-stone/70'
  if (!fact.sourceUrl) return <span className={`ml-1.5 text-xs ${tone}`}>{label}</span>
  return (
    <a
      href={fact.sourceUrl}
      target="_blank"
      rel="noreferrer noopener"
      className={`ml-1.5 text-xs underline decoration-dotted ${tone}`}
    >{label}</a>
  )
}

/** START FROM THE THING ITSELF.
 *
 *  ⚠️ THE OLD WAY IN WAS A BLANK NAME BOX, and it asked the creator to be the
 *  extractor: summarise your own product, in a sentence, from memory. People
 *  describe their product differently every time they are asked, and whatever
 *  they typed became the only thing the writer knew — so the least reliable
 *  possible source was also the authoritative one.
 *
 *  ⚖️ SO THE LINK COMES FIRST AND THE TYPING IS OPTIONAL. Twin reads the page and
 *  reports what it found; the creator corrects what is wrong. The name is left
 *  blank on purpose when a link is given — extraction fills it, and a guessed
 *  name typed in a hurry would outrank the real one.
 *
 *  ⚠️ TWO QUESTIONS SURVIVE, AND THEY ARE THE TWO A PAGE CANNOT ANSWER.
 *  `relationship` decides whether commercial language is permitted at all, and
 *  `personalUse` decides whether "I use this" may be said. Both are PERMISSIONS.
 *  A web page can tell us what a product is; it cannot tell us that this person
 *  sells it, and reading either off a URL would be an entitlement granted by a
 *  paste. That is the escalation this whole page exists to refuse.
 */

/** What the community form holds while it is being filled in.
 *
 *  ⚖️ STRINGS RATHER THAN `string | null` FOR THE TEXT FIELDS, because a
 *  controlled input needs a string — and `buildCommunityMap` is what turns a
 *  blank one back into the absent answer it represents. The three states are
 *  preserved by the BUILDER, not by the form state, which is the only place
 *  they can be tested. */
interface CommunityAnswers {
  platform: CommunityPlatform | null
  url: string
  name: string
  surfaceIds: string[]
  memberCount: string
  price: string
  cadence: string
  proofItems: CommunityProofItem[]
}

const EMPTY_COMMUNITY: CommunityAnswers = {
  platform: null, url: '', name: '', surfaceIds: [],
  memberCount: '', price: '', cadence: '', proofItems: [],
}

/**
 * THE COMMUNITY QUESTIONS, ASKED ONLY OF A COMMUNITY.
 *
 * ⚠️ A COMMUNITY IS NOT ONE THING TO FILM, which is what makes it the only type
 * that earns extra questions. A book is the book; a dashboard is the dashboard.
 * A community is an about page AND a feed AND a classroom AND a calendar, each
 * proving something different — so "show your community" leaves the creator to
 * choose, and they open the feed, which is the weakest of them.
 *
 * ⚖️ AND THIS COMPONENT DECIDES NOTHING. Every string comes from `CAPTURE_COPY`,
 * every option list from the shared module, and the map is built by
 * `buildCommunityMap`. That split is deliberate: wording is the part that has to
 * be tested, because a label that quietly starts asking for a screen recording is
 * a defect nobody sees in a screenshot.
 */
function CommunityQuestions({ value, onChange }: {
  value: CommunityAnswers
  onChange: (next: CommunityAnswers) => void
}) {
  const surfaces = surfaceChoices(value.platform)
  const set = (patch: Partial<CommunityAnswers>) => onChange({ ...value, ...patch })

  // ⚠️ SWITCHING PLATFORM CLEARS THE TICKS, and the creator sees it happen. The
  // builder drops pages the new platform does not offer anyway; clearing them
  // here means the screen never shows a Classroom tick for a WhatsApp group,
  // which would be a promise the shot list cannot keep.
  const pickPlatform = (p: CommunityPlatform) =>
    set({ platform: p, surfaceIds: [], proofItems: [] })

  const toggleSurface = (id: string) => {
    const has = value.surfaceIds.includes(id)
    const next = has ? value.surfaceIds.filter((s) => s !== id) : [...value.surfaceIds, id]
    // ⚖️ UNTICKING A PAGE TAKES ITS POINTED-AT THING WITH IT. `needsCovering`
    // decides the privacy line FROM the page, so an item left behind on an
    // unticked page would be judged against a page that no longer exists.
    set({ surfaceIds: next, proofItems: value.proofItems.filter((i) => next.includes(i.surface)) })
  }

  const proof = value.proofItems[0] ?? null
  const setProof = (patch: Partial<CommunityProofItem>) => {
    const base: CommunityProofItem = proof ?? { label: '', surface: value.surfaceIds[0] ?? '', privacy: 'blur' }
    set({ proofItems: [{ ...base, ...patch }] })
  }

  return (
    <div className="space-y-3 rounded-lg border border-white/10 bg-white/[0.02] p-3">
      <Choices
        label={CAPTURE_COPY.platform}
        options={PLATFORM_CHOICES.map((c) => ({ value: c.value, label: c.label }))}
        chosen={value.platform}
        onPick={pickPlatform}
      />

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone" htmlFor="community-url">
          {CAPTURE_COPY.url}
        </label>
        <input
          id="community-url"
          type="url"
          inputMode="url"
          value={value.url}
          onChange={(e) => set({ url: e.target.value })}
          placeholder="https://…"
          className="mt-2 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-cream outline-none placeholder:text-stone/60 focus:border-signature"
        />
      </div>

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone" htmlFor="community-name">
          {CAPTURE_COPY.name}
        </label>
        <input
          id="community-name"
          type="text"
          value={value.name}
          onChange={(e) => set({ name: e.target.value })}
          className="mt-2 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-cream outline-none focus:border-signature"
        />
      </div>

      {/* ⚠️ CHECKBOXES RATHER THAN A TEXT BOX, and the reason is not tidiness: a
          surface name the creator typed is one no writer can match and no check
          can verify. Twenty seconds of ticking turns "show your community" into
          "open your Classroom tab". */}
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-stone">{CAPTURE_COPY.surfaces}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {surfaces.map((sf) => {
            const on = value.surfaceIds.includes(sf.id)
            return (
              <button
                key={sf.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleSurface(sf.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                  on ? 'border-signature bg-signature/15 text-cream' : 'border-white/15 bg-white/5 text-sand'
                }`}
              >
                {sf.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* ⚠️ EVERY NUMBER A SCRIPT SAYS MUST EXIST HERE FIRST. Twin never scrapes
          these: a figure read off a page six weeks ago and repeated as fact is a
          wrong number said confidently, which is worse than no number. Blank
          stays blank — an untouched field is UNANSWERED, and the writer stays
          silent rather than guessing. */}
      <div className="grid gap-2 sm:grid-cols-3">
        {([
          ['community-members', CAPTURE_COPY.memberCount, value.memberCount, (v: string) => set({ memberCount: v })],
          ['community-price', CAPTURE_COPY.price, value.price, (v: string) => set({ price: v })],
          ['community-cadence', CAPTURE_COPY.cadence, value.cadence, (v: string) => set({ cadence: v })],
        ] as const).map(([id, label, v, onSet]) => (
          <div key={id}>
            <label className="text-[11px] text-stone" htmlFor={id}>{label}</label>
            <input
              id={id}
              type="text"
              value={v}
              onChange={(e) => onSet(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-sm text-cream outline-none focus:border-signature"
            />
            <button
              type="button"
              onClick={() => onSet(RATHER_NOT_SAY)}
              className="mt-1 text-[11px] text-stone underline decoration-white/20 underline-offset-2 hover:text-cream"
            >
              {RATHER_NOT_SAY}
            </button>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-stone">{FIGURE_HINT}</p>

      {/* ⚖️ THE POINTED-AT THING IS OPTIONAL AND ONLY OFFERED ONCE A PAGE EXISTS
          TO PUT IT ON. Asking "where is it?" before anything is ticked would
          offer an empty list, which reads as a broken form rather than an
          optional question. */}
      {value.surfaceIds.length > 0 && (
        <div className="space-y-2 border-t border-white/10 pt-3">
          <div>
            <label className="text-xs font-medium uppercase tracking-wide text-stone" htmlFor="community-proof">
              {CAPTURE_COPY.proofLabel}
            </label>
            <input
              id="community-proof"
              type="text"
              value={proof?.label ?? ''}
              onChange={(e) => setProof({ label: e.target.value })}
              className="mt-2 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-cream outline-none focus:border-signature"
            />
          </div>

          {(proof?.label ?? '').trim() !== '' && (
            <>
              <Choices
                label={CAPTURE_COPY.proofWhere}
                options={surfaces
                  .filter((sf) => value.surfaceIds.includes(sf.id))
                  .map((sf) => ({ value: sf.id, label: sf.label }))}
                chosen={proof?.surface ?? null}
                onPick={(v) => setProof({ surface: v })}
              />
              {/* ⚠️ ABSENT IS NOT PERMISSION. Nothing here defaults to "mine":
                  an unanswered question resolves to covering the names, because
                  filming a page without covering publishes a member's words to
                  an audience that member never agreed to. */}
              <Choices
                label={CAPTURE_COPY.proofPrivacy}
                options={PRIVACY_CHOICES.map((c) => ({ value: c.value, label: c.label }))}
                chosen={proof?.privacy ?? null}
                onPick={(v: ShotPrivacy) => setProof({ privacy: v })}
              />
            </>
          )}
        </div>
      )}
    </div>
  )
}

function StartFromLink({ onCancel, onClaim, busy, initialUrl, initialName, initialSummary, kind = 'any', submitLabel }: {
  /** What Twin already found about it (a claimed suggestion), pre-filled and editable. */
  initialName?: string
  initialSummary?: string
  /** The claim-from-suggestion door names its button differently; nothing else differs. */
  submitLabel?: string
  /** ⚖️ WHICH DOOR SHE CAME IN BY. "+ Something you promote" only offers the
   *  promoted relationships; "Add a product" inside a brand only her own. A
   *  choice the door already answered is a choice she can get wrong (reported
   *  2026-09-23: an affiliate item filed under her own products). */
  kind?: 'own' | 'promote' | 'any'
  onCancel: () => void
  /** Pre-filled when the brand IS the product: its own website. */
  initialUrl?: string
  busy: boolean
  // ⚠️ THE SHARED CLAIM SHAPE, NOT A COPY OF IT. This prop used to restate
  // the field list by hand, and that is exactly how `offer` came to exist on
  // the opened product and not on this form: 0222 widened `EntityAttestation`
  // and nobody widened the duplicate. See `ProductClaim`.
  onClaim: (a: ProductClaim) => void
}) {
  const [url, setUrl] = useState(initialUrl ?? '')
  // ⚖️ UPLOADED AS THEY ARE PICKED, NOT ON SUBMIT. A submit that also had to
  // carry several megabytes can fail halfway, and the creator would be told
  // their product could not be added when the real problem was one photo.
  const [imagePaths, setImagePaths] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [imgErr, setImgErr] = useState<string | null>(null)
  const [name, setName] = useState(initialName ?? '')
  // ⚠️ THE FALLBACK, IN THE CREATOR'S OWN WORDS. Not the summary Twin might read
  // off a page -- the one thing that survives a page that cannot be read at all,
  // because the worker turns this into a `user_confirmed` fact exactly where
  // extraction itself produced nothing. See `worker/src/jobs/extractProduct.ts`.
  const [summary, setSummary] = useState(initialSummary ?? '')
  // ⚠️⚠️ ASKED AT ADD TIME, WHICH IT NEVER WAS. The field existed on the OPENED
  // product ("What does it cost, and what do they get?") and not on this form,
  // so the price had to be discovered by opening a product you had just made.
  // Reported 2026-09-22: "there's no option of offer, so it's not being listed,
  // not being added, and not being used in script."
  const [offer, setOffer] = useState('')
  const [stories, setStories] = useState<ProductStories>({ almostWentWrong: null, customersSay: null, howItsMade: null })
  const [relationship, setRelationship] = useState<EntityRelationship | null>(null)
  const [type, setType] = useState<EntityType | null>(null)
  const [personalUse, setPersonalUse] = useState<PersonalUse | null>(null)
  // ⚠️ ASKED HERE SO THE PRODUCT IS NOT BORN UNSHOWABLE. #497 made the claim
  // inherit the ACCOUNT default; this is the better answer, about THIS thing,
  // and `attestedEntity` prefers an explicit flag over the default.
  const [showability, setShowability] = useState<Showability | null>(null)
  // ⚠️ ONLY A COMMUNITY IS ASKED THESE, and the state exists regardless so
  //  switching type away and back does not silently lose what was typed.
  const [community, setCommunity] = useState<CommunityAnswers>(EMPTY_COMMUNITY)

  const link = url.trim()
  // ⚖️ REFUSED HERE SO THE CREATOR IS TOLD NOW, not after a job fails silently
  // on the worker minutes later. `requestProductExtraction` refuses the same
  // shape; this is the copy that reaches a person.
  const linkLooksReal = looksLikeLink(link)
  // ⚠️ A NAME IS REQUIRED ONLY WHEN THERE IS NO LINK. With one, extraction
  // supplies it; without one, nothing else will, and a nameless entity reaches
  // the prompt as "the product".
  // ⚠️ PHOTOS COUNT AS SOMETHING TO INSPECT. A product with no page and three
  // pictures is a complete submission; demanding a name for it would make the
  // typing mandatory again in the one case where the pictures say more.
  const named = link !== '' || imagePaths.length > 0 || name.trim() !== ''
  // ⚠️ REQUIRE ONLY WHAT IS ACTUALLY ASKED, OR THE FORM CANNOT BE SUBMITTED AT
  // ALL. The old gate demanded `personalUse` from everyone; now that an owner is
  // never asked it, demanding it would leave them staring at a disabled button
  // with no visible field to fill — the worst kind of dead end, because nothing
  // on screen says what is missing.
  const ctx = { type, relationship }
  const capability = type !== null && relationship !== null ? capabilityQuestion(ctx) : null
  // ⚠️ A COMMUNITY MUST CARRY A USABLE MAP OR IT IS NOT READY. `buildCommunityMap`
  // returns null rather than a half-map, so this is the same test every consumer
  // downstream applies — and `whatIsMissing` names the gaps below, because a
  // disabled button with no reason is this page's oldest bug and shipped once.
  const communityMap = type === 'COMMUNITY' ? buildCommunityMap(community) : null
  const communityGaps = type === 'COMMUNITY' ? whatIsMissing(community) : []
  const ready = named && linkLooksReal && !uploading && relationship !== null
    && type !== null
    && (!asksPersonalUse(ctx) || personalUse !== null)
    && (capability === null || showability !== null)
    && (type !== 'COMMUNITY' || communityMap !== null)

  const addPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploading(true); setImgErr(null)
    try {
      for (const file of Array.from(files).slice(0, 4 - imagePaths.length)) {
        const dataUrl: string = await new Promise((res, rej) => {
          const r = new FileReader()
          r.onload = () => res(String(r.result)); r.onerror = rej
          r.readAsDataURL(file)
        })
        const path = await uploadProductImage(dataUrl)
        setImagePaths((prev) => [...prev, path])
      }
    } catch (e) {
      setImgErr(e instanceof Error ? e.message : 'That image could not be uploaded.')
    } finally { setUploading(false) }
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg bg-white/[0.03] p-3 md:mt-4 md:space-y-4 md:bg-transparent md:p-0">
      {/* ⚠️ RELATIONSHIP FIRST (Maya #10). Three add buttons led to near-
          identical forms; now one "Add a product" asks this before anything
          else, and the rest of the form adapts to the answer. */}
      <Choices
        label="What is your relationship to it?"
        options={RELATIONSHIP_CHOICES.filter((o) => kind === 'any'
          || (kind === 'promote' ? (o.value === 'AFFILIATE' || o.value === 'SPONSOR')
            : (o.value === 'OWN_PRODUCT' || o.value === 'OWN_SERVICE')))}
        chosen={relationship}
        onPick={(v) => setRelationship(v)}
      />
      {/* Laptop canvas D21: a paid tie says, before saving, what Twin will do.
          True to the writer: disclosureRequiredFor() is true for both, and a
          paid script without a disclosure is refused. */}
      {(relationship === 'SPONSOR' || relationship === 'AFFILIATE') && (
        <p className="m-0 rounded-[16px] border border-[rgba(101,229,216,0.3)] bg-[rgba(101,229,216,0.08)] px-[14px] py-3 text-[14px] leading-[1.45] text-cream">
          Every script about this says it is {relationship === 'SPONSOR' ? 'sponsored' : 'an affiliate link'}. You can’t turn it off.
        </p>
      )}
      {/* ── THE ORDER IS THE INSTRUCTION, AND IT WAS BACKWARDS ─────────────
          ⚠️ REPORTED: the link came first and is OPTIONAL; the name came
          second and is what the card is titled by. So the first thing asked
          was the thing a creator is least likely to have to hand, and the
          required answer looked like an afterthought.

          ⚖️ THE OLD ORDER HAD A REAL ARGUMENT AND IT IS NARROWED, NOT
          DISCARDED. "Link first" existed because a creator asked to summarise
          their own product from memory writes something different every time,
          and that becomes the only thing the writer knows. True — which is why
          the link is still here and still reads the page. It just is not the
          FIRST question, because a form opens with what the person already
          knows, and everyone knows what they call their own product. */}

      {/* ⚖️ THE NAME IS OFFERED, NOT REQUIRED, ONLY WHEN A LINK CAN SUPPLY ONE.
          Some products have no page — a service, a community, something not
          launched — and refusing those would make the link the price of entry. */}
      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone" htmlFor="product-name">
          {link ? 'Name (what you call it on camera)' : 'What do you call it?'}
        </label>
        <input
          id="product-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={link ? 'Twin will read this from the page' : 'e.g. Twin'}
          className="mt-2 min-h-11 w-full rounded-[12px] border border-white/10 bg-white/5 px-3 py-2 text-sm text-cream outline-none placeholder:text-stone/60 focus:border-signature md:min-h-[50px] md:rounded-[16px] md:border-white/[0.14] md:bg-[#0F0F14] md:px-4 md:text-[15.5px]"
        />
      </div>

      {/* ⚠️ THE SENTENCE THAT SURVIVES A PAGE THAT CANNOT BE READ. Evidently
          common — see the "we could not start reading that page" report — and
          until now a failed scrape left the entity with nothing at all to fall
          back on. The worker turns this into the entity's first fact exactly
          where extraction itself produced nothing; see `extractProduct.ts`. */}
      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone" htmlFor="product-summary">
          In one line, what is it and who is it for?
        </label>
        <input
          id="product-summary"
          type="text"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          /* ⚠️ KEPT AS AN EXAMPLE, AND THE `e.g.` IS WHAT MAKES IT ONE. This
             sits in "Add a product", where nothing has been saved yet and the
             box is unambiguously empty — unlike the library card, where the
             same shape of text read as a stored value. */
          placeholder="e.g. an editing app for creators who film on their phone"
          className="mt-2 min-h-11 w-full rounded-[12px] border border-white/10 bg-white/5 px-3 py-2 text-sm text-cream outline-none placeholder:text-stone/60 focus:border-signature md:min-h-[50px] md:rounded-[16px] md:border-white/[0.14] md:bg-[#0F0F14] md:px-4 md:text-[15.5px]"
        />
        <p className="mt-1 text-xs text-stone">
          Used if the page cannot be read — Twin will not leave this product with nothing.
        </p>
      </div>
      {/* ⚖️ THE SAME QUESTION THE OPENED PRODUCT ASKS, IN THE SAME WORDS. Two
          wordings for one field is how a creator concludes they are two fields.
          Optional here exactly as it is there: a price nobody typed is not a
          price, and `recordedOffer` stores null rather than an empty string. */}
      <div>
        {/* ⚠️ 2026-09-23 "add and edit show different fields": this was one
            free-text box while the opened product had option/price rows. Both
            now render the same `OfferEditor` (components/ProductFields.tsx),
            stored as the same `offer` text. */}
        <p className="text-xs font-medium uppercase tracking-wide text-stone">Options &amp; prices</p>
        <p className="mt-0.5 text-xs text-stone">What does it cost, and what do they get? One row per size or style.</p>
        <div id="product-offer">
          <OfferEditor value={offer || null} found={[]} onSave={(v) => setOffer(v ?? '')} />
        </div>
        <p className="mt-1 text-xs text-stone">
          Optional. Used when a script names the offer — including more than one
          price or variant, if that is how you sell it.
        </p>
      </div>


      <Choices
        label="What is it?"
        options={TYPE_CHOICES}
        chosen={type}
        onPick={(v) => setType(v)}
      />

      {/* ⚠️ THE TWO PERMISSION QUESTIONS. Neither is derivable from the other and
          neither is readable off a page — see this component's own note. */}
      {/* ⚠️ ASKED OF AN OWNER TOO, AND THAT IS A REVERSAL. This used to read
          "owning a thing already authorises 'we built this', so asking an owner
          is not a permission question, it is noise." That conflated two facts:
          OWNERSHIP IS COMMERCIAL, USE IS EXPERIENTIAL. A bakery owner may be
          coeliac; a supplement founder may not take them. `NEEDS_PERSONAL_USE`
          in questionRegistry carries the full reasoning and the production
          measurement that forced it.

          ⚖️ AND AN OWNER'S "NO" IS A REAL ANSWER, NOT A FAILURE STATE, so the
          wording asks the natural question rather than an entitlement one. */}
      {asksPersonalUse(ctx) && (
      <Choices
        label={ownsIt(ctx.relationship) ? 'Do you use this yourself?' : 'Have you actually used it yourself?'}
        options={[
          // ⚠️ THIS SAID `'DENIED' as PersonalUse`, AND THE CAST IS WHAT HID IT.
          // `PersonalUse` is CONFIRMED | NOT_CONFIRMED, and the database agrees:
          // `product_entities_personal_use_known` is CHECK (personal_use IN
          // ('CONFIRMED','NOT_CONFIRMED')). `attestedEntity` passes the value
          // straight through, so answering honestly sent 'DENIED' to the insert
          // and the constraint refused it — a creator telling the truth about an
          // affiliate product could not add it at all.
          //
          // ⚖️ NO CAST HERE, ON PURPOSE. Typed as PersonalUse, a third value is a
          // compile error rather than a runtime refusal nobody sees until a
          // creator hits it.
          { value: 'CONFIRMED', label: ownsIt(ctx.relationship) ? 'Yes, I use it' : 'Yes, I have used it' },
          // ⚠️ ONE NEGATIVE OPTION, COVERING BOTH "no" AND "I'd rather not say".
          // Different sentences, the SAME permission — neither licenses a
          // first-person claim — and the column stores exactly two states
          // (`product_entities_personal_use_known`). Two buttons writing one
          // value would BOTH render as chosen, which is worse than one button
          // that is honest about what it covers.
          { value: 'NOT_CONFIRMED', label: ownsIt(ctx.relationship) ? 'No, or I\u2019d rather not say' : 'No, I have not' },
        ]}
        chosen={personalUse}
        onPick={(v) => setPersonalUse(v)}
      />
      )}

      {/* ⚠️ ONE CAPABILITY QUESTION, CHOSEN BY WHAT THE THING IS — the fix for
          the flow's most visible carelessness. A book is an object in the room
          and a SaaS product is a thing on a screen, so "can you record your
          screen" and "can you have it with you" are different favours to ask.
          A service is asked NEITHER, because there is nothing to point a camera
          at. The registry decides; this only renders. */}
      {capability !== null && (
        <Choices
          label={CAPABILITY_PROMPT[capability]}
          options={CAPABILITY_CHOICES}
          chosen={showability}
          onPick={(v) => setShowability(v)}
        />
      )}

      {/* ⚠️ ONLY A COMMUNITY GETS THESE. Asking a book which of its pages you can
          open on a phone is the kind of question that teaches creators the form
          is not paying attention. */}
      {type === 'COMMUNITY' && (
        <CommunityQuestions value={community} onChange={setCommunity} />
      )}


      {/* ── WHAT TWIN CAN READ, LAST AND OPTIONAL ────────────────────────────
          ⚖️ BOTH OF THESE GIVE TWIN SOMETHING TO READ RATHER THAN ASKING THE
          CREATOR TO BE THE EXTRACTOR, so they sit together at the end: by here
          the product exists as far as the form is concerned, and anything
          supplied only makes it better known. */}

      {/* ⚖️ PHOTOGRAPHS ESTABLISH WHAT A THING IS AND WHAT IT LOOKS LIKE, and
          nothing else — not its price, not what it does for anyone. The wording
          says so plainly, because a creator who uploads a pricing screenshot
          expecting Twin to learn the price should find that out here rather than
          from a script that never mentions it. */}
      <div>
        <span className="text-xs font-medium uppercase tracking-wide text-stone">
          Photos of it (optional)
        </span>
        <p className="mt-1 text-xs text-stone">
          Up to four. Twin uses these to know what it looks like, so a scene can show it.
          It will not take prices or promises from a picture.
        </p>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          disabled={uploading || imagePaths.length >= 4}
          onChange={(e) => { void addPhotos(e.target.files); e.target.value = '' }}
          className="mt-2 block w-full text-xs text-stone file:mr-3 file:rounded-lg file:border file:border-white/15 file:bg-white/5 file:px-3 file:py-1.5 file:text-xs file:text-cream"
        />
        {uploading && <p className="mt-1 text-xs text-stone">Uploading…</p>}
        {imagePaths.length > 0 && (
          <p className="mt-1 text-xs text-teal">{imagePaths.length} photo{imagePaths.length === 1 ? '' : 's'} ready</p>
        )}
        {/* ⚖️ A WRONG PICK CAN BE TAKEN BACK HERE TOO, before it is ever stored. */}
        {imagePaths.length > 0 && (
          <ul className="mt-1 flex flex-wrap gap-2 text-xs text-stone">
            {imagePaths.map((p, i) => (
              <li key={p}>
                Photo {i + 1}{' '}
                <button type="button" className="underline hover:text-coral" aria-label={`Remove photo ${i + 1} before adding`}
                  onClick={() => setImagePaths((prev) => prev.filter((x) => x !== p))}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        {imgErr && <p className="mt-1 text-xs text-coral">{imgErr}</p>}
      </div>

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone" htmlFor="product-link">
          Paste a link to it
        </label>
        <p className="mt-1 text-xs text-stone">
          Its website, store page, or app listing. Twin will read it and tell you what it
          found — you only correct what is wrong.
        </p>
        <input
          id="product-link"
          // ⚠️ type="text", NOT "url": a url input tells the browser a bare
          // domain like thedogdaysco.com is invalid. `normalizeLink` adds https://.
          type="text"
          inputMode="url"
          autoCapitalize="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="yourshop.com/your-product"
          className="mt-2 min-h-11 w-full rounded-[12px] border border-white/10 bg-white/5 px-3 py-2 text-sm text-cream outline-none placeholder:text-stone/60 focus:border-signature md:min-h-[50px] md:rounded-[16px] md:border-white/[0.14] md:bg-[#0F0F14] md:px-4 md:text-[15.5px]"
        />
        {!linkLooksReal && (
          <p className="mt-1 text-xs text-coral">That does not look like a web address — try something like twinai.com/shop</p>
        )}
      </div>
      {/* ⚖️ THE BUTTON SAYS WHY IT IS DISABLED. The old gate demanded a field
          that was never rendered, leaving a dead button and nothing on screen
          saying what was missing — the worst kind of dead end. */}
      {/* ── OPTIONAL, AND THE SAME THREE QUESTIONS AS THE OPENED PRODUCT ── */}
      <details className="rounded-lg border border-white/10 p-3">
        <summary className="cursor-pointer text-xs font-medium uppercase tracking-wide text-stone">In your words (optional)</summary>
        <div className="mt-3">
          <StoryFields idPrefix="add-story" value={stories}
            promoted={relationship === 'AFFILIATE' || relationship === 'SPONSOR'}
            onCommit={(key, v) => setStories((p) => ({ ...p, [key]: v || null }))} />
        </div>
      </details>
      {communityGaps.length > 0 && (
        <p className="text-xs text-stone">
          Still needed: {communityGaps.join(' · ')}
        </p>
      )}

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          disabled={!ready || busy}
          onClick={() => onClaim({
            relationship: relationship!,
            // ⚖️ NOT_CONFIRMED WHEN THE QUESTION WAS NEVER ASKED, which is the
            // literal truth: nobody confirmed personal use, because for an owner
            // it is not a permission question at all. It must not become
            // CONFIRMED by default — that would manufacture a first-hand
            // experience claim out of silence.
            personalUse: asksPersonalUse(ctx) ? personalUse! : 'NOT_CONFIRMED',
            type: type!,
            name: name.trim(), creatorSummary: summary.trim() || null, offer: offer.trim() || null, productUrl: normalizeLink(link) || null, imagePaths, stories,
            // ⚠️ THE ANSWER ABOUT THIS PRODUCT, WHICH BEATS THE ACCOUNT DEFAULT.
            // `attestedEntity` derives showability from flags, so the flag that
            // matches the question asked is the one sent.
            // ⚠️ THE MAP TRAVELS WITH THE CLAIM OR IT IS LOST. Everything the
            // creator ticked lives only in this component's state until here;
            // `claimProductEntity` writes it to `community_map`, and writes null
            // when it is not usable rather than failing the whole insert.
            communityMap,
            // ⚠️ THE ANSWER TRAVELS AS THE ANSWER, NOT AS A BOOLEAN. This form
            // has offered "Usually / Sometimes / No" since it shipped and then
            // sent SOMETIMES through as `false`, which `inferShowability` read
            // as a denial and stored as NEVER -- so a creator who said "I can
            // usually show it" got talking-only scripts. The flags still travel,
            // because they are the honest pre-fill for anything that did not
            // ask; `answeredShowability` prefers the answer where one was given.
            showability,
            // ⚠️ AND "NOT SURE" TRAVELS AS null, NOT AS false. `answeredShowability`
            // returns `inferShowability(type, flags)` for an UNKNOWN answer —
            // it is the ONE answer that does not win over the flags — and
            // `inferShowability` reads `false` as NEVER and null as UNKNOWN.
            // So `showability === 'ALWAYS'` would have turned the option a
            // creator picks to say "I do not know yet" into a stored denial,
            // silently forbidding every scene that shows the thing. The null
            // check has to precede the coercion, here as everywhere.
            // ⚠️ `place` SENDS THE OBJECT FLAG, because `inferShowability`
            // reads a BUSINESS through `canFilmObjects` — what is filmed is
            // the room, which is the same permission as holding a thing up.
            // A third flag would be a second authority on one fact.
            flags: capability === 'physical' || capability === 'place'
              ? { canFilmObjects: capabilityFlag(showability) }
              : capability === 'screen' ? { canRecordScreen: capabilityFlag(showability) }
                : undefined,
          })}
          className="btn-gradient rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
        >{busy ? 'Adding…' : submitLabel ?? ((link || imagePaths.length > 0) ? 'Add it and take a look' : 'Add it')}</button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-stone"
        >Cancel</button>
      </div>
      {link && (
        <p className="text-xs text-stone">
          Reading the page takes a few minutes and happens in the background. Nothing it
          finds is used in a script until you confirm it.
        </p>
      )}
    </div>
  )
}

/** A labelled row of single-choice chips. Extracted because three of them in one
 *  form is where copy-paste starts producing three slightly different behaviours. */
function Choices<T extends string>({ label, options, chosen, onPick }: {
  label: string
  options: Array<{ value: T; label: string }>
  chosen: T | null
  onPick: (v: T) => void
}) {
  return (
    <div>
      <span className="text-[12.5px] font-bold uppercase tracking-[.12em] text-stone">{label}</span>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={chosen === o.value}
            onClick={() => onPick(o.value)}
            className={
              chosen === o.value
                ? 'min-h-11 rounded-full border px-[14px] py-[9px] text-[14px] border-coral/50 bg-coral/[0.08] text-cream md:min-h-0'
                : 'min-h-11 rounded-full border border-white/10 bg-transparent px-[14px] py-[9px] text-[14px] text-sand hover:border-white/25 md:min-h-0'
            }
          >{o.label}</button>
        ))}
      </div>
    </div>
  )
}

// ── A BRAND IS A BOX, AND ITS PRODUCTS LIVE INSIDE IT ─────────────────────
//
// ⚠️ REPORTED 2026-09-22, from the screen, after the first version shipped:
// "Add a product" was the big button and "Add another brand" a small link, so
// the page read product-first; the brand sat in its own box with the products
// in a separate list below it, so "it's not linking the products with the
// brand" — although in the database both bandanas WERE linked (measured, 2 of
// 2). And a brand could be edited but never removed.
//
// ⚖️ SO THE BRAND IS NOW THE CONTAINER. Its card carries its own "+ Add a
// product", which files the new product under it; its products render inside
// its border; and it can be removed (its products stay, only unlinked).
//
// ⚠️ THE OWNER'S STANDING CONDITION STILL HOLDS: "every time you pre-fill
// something, it's not the right one." A suggestion is labelled "please check
// this" and is saved only on "Yes, that's right"; the writer reads no brand
// without `confirmed`.

type BrandDraft = { id?: string; name: string; website: string | null; description: string | null; confirmed: boolean }

const BRAND_LBL = 'flex flex-col gap-[7px] text-[13.5px] font-semibold text-sand'
const BRAND_FLD = 'min-h-[50px] w-full rounded-[16px] border border-white/[0.14] bg-[#0F0F14] px-4 font-[inherit] text-[15.5px] font-normal text-cream outline-none placeholder:text-stone focus:border-white/30'

function BrandForm({ initial, isSuggestion, onSave, onCancel }: {
  initial: { id?: string; name: string; website: string | null; description: string | null }
  isSuggestion: boolean
  onSave: (b: BrandDraft) => Promise<void>
  onCancel: (() => void) | null
}) {
  const [draft, setDraft] = useState({
    name: initial.name, website: initial.website ?? '', description: initial.description ?? '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    if (draft.name.trim() === '') { setErr('Give your brand a name first.'); return }
    // ⚠️ "bjhbjbhj" WAS ACCEPTED AS A WEBSITE. Same rule as a product link.
    if (draft.website.trim() !== '' && !looksLikeLink(draft.website.trim())) {
      setErr('That website does not look like a web address — try something like yourshop.com.')
      return
    }
    setBusy(true); setErr(null)
    try {
      await onSave({
        id: initial.id, name: draft.name, description: draft.description || null, confirmed: true,
        website: draft.website.trim() ? normalizeLink(draft.website.trim()).replace(/^https?:\/\//, '').replace(/\/$/, '') : null,
      })
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'That could not be saved. Please try again.')
    } finally { setBusy(false) }
  }
  return (
    <div className="flex flex-col gap-[14px]">
      {isSuggestion && (
        <p className="text-xs text-sand">
          Twin read this from your shop's page. Please check it — scripts will not use it until you say it is right.
        </p>
      )}
      {/* Laptop canvas D19: three labelled fields. ⚖️ No logo box and no "Twin
          reads it" hint: brands have no logo column and nothing reads a brand's
          website, so the screen does not promise either. */}
      <label className={BRAND_LBL}>Brand name
        <input className={BRAND_FLD} placeholder="Brand name" value={draft.name}
          onChange={(ev) => setDraft({ ...draft, name: ev.target.value })} />
      </label>
      {/* ⚖️ THE "WHOLE BUSINESS" DESCRIPTION LIVES HERE (decision 2026-09-23):
          the brand is that entity, and a video "about the brand as a whole"
          is written from this sentence (generate-blueprint, `chosenBrand`). */}
      <label className={BRAND_LBL} htmlFor={`brand-desc-${initial.id ?? 'new'}`}>
        Your whole business, in a line or two
        <textarea id={`brand-desc-${initial.id ?? 'new'}`} className={`${BRAND_FLD} py-3`} rows={2}
          placeholder="What you make, who it is for, and why you started" value={draft.description}
          onChange={(ev) => setDraft({ ...draft, description: ev.target.value })} />
      </label>
      <label className={BRAND_LBL}>Website or Instagram
        <input className={BRAND_FLD} placeholder="Website (optional)" value={draft.website}
          onChange={(ev) => setDraft({ ...draft, website: ev.target.value })} />
      </label>
      {err && <p className="text-xs text-coral">{err}</p>}
      <div className="flex flex-col gap-[6px] pt-1">
        <button type="button" disabled={busy} onClick={() => void save()}
          className="btn-gradient pl-tap h-[54px] rounded-[18px] text-[16.5px] font-extrabold disabled:opacity-40">
          {busy ? 'Saving…' : isSuggestion ? "Yes, that's right" : 'Save brand'}
        </button>
        {onCancel && <button type="button" className="pl-tap h-11 text-[15px] font-semibold text-sand" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  )
}


// ── WHAT'S MISSING, AS A CHECKLIST ────────────────────────────────────────
// ⚠️ THE PANEL WAS A LONG FORM WITH NO TOP. A creator opening a half-filled
// product had to read every box to learn which ones mattered. Only things a
// script actually uses are listed, and each is something they can fix here.
function missingFor(e: ProductEntityRecord, photoCount: number, asksFilming: boolean): string[] {
  const out: string[] = []
  const kind = pageKindOf(e.productUrl)
  if (!e.productUrl) out.push('A link to its page')
  else if (kind === 'homepage' || kind === 'collection') out.push('A link to its own page, not the shop front')
  if (!e.offer) out.push('The price and what is included')
  if (asksFilming && !e.showability) out.push('Whether you can film it')
  if (photoCount === 0 && e.type === 'PHYSICAL_PRODUCT') out.push('A photo')
  return out
}

function MissingList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-teal/30 bg-teal/[0.06] px-4 py-2.5 text-sm text-teal">
        Nothing missing — Twin has what it needs for scripts.
      </p>
    )
  }
  return (
    <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.05] px-4 py-3">
      <p className="text-sm font-semibold text-cream">To make better scripts, add:</p>
      <ul className="mt-1.5 space-y-1">
        {items.map((m) => (
          <li key={m} className="flex items-start gap-2 text-sm text-sand">
            <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />{m}
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── ONE BRAND, OPENED ─────────────────────────────────────────────────────
function BrandPanel({ brand, facts, productCount, onSave, onRemove, onClose }: {
  brand: Brand
  facts: string[]
  productCount: number
  onSave: (b: BrandDraft) => Promise<void>
  onRemove: () => Promise<void>
  onClose: () => void
}) {
  const [confirmRemove, setConfirmRemove] = useState(false)
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="brand-panel-title"
      className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/60 p-3 backdrop-blur-sm sm:p-6">
      <section className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-ink2 p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-teal">Brand</p>
            <h2 id="brand-panel-title" className="mt-0.5 text-lg font-semibold text-cream">{brand.name}</h2>
          </div>
          <button type="button" onClick={onClose}
            className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-stone hover:text-cream">Done</button>
        </div>
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <p className="mb-3 text-sm font-semibold text-cream">Details</p>
          <BrandForm initial={brand} isSuggestion={false} onSave={onSave} onCancel={null} />
        </div>
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <ClaimBans
            label={`Never say about ${brand.name}`}
            hint="Every product under this brand inherits these."
            initial={brand.forbiddenClaims ?? []}
            onSave={(list) => setBrandForbiddenClaims(brand.id, list)} />
        </div>
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <p className="text-sm font-semibold text-cream">What Twin knows about {brand.name}</p>
          <p className="mt-0.5 text-xs text-stone">True of the whole brand — scripts about any of its products may use it.</p>
          {facts.length > 0 ? (
            <ul className="mt-2 divide-y divide-white/5">
              {facts.map((v) => <li key={v} className="py-1.5 text-sm text-sand">{v}</li>)}
            </ul>
          ) : <p className="mt-2 text-sm text-stone">Nothing yet. It fills in as Twin reads your products' pages.</p>}
        </div>
        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
          {confirmRemove ? (
            <>
              <span className="text-sand">
                Remove {brand.name}?{productCount > 0 ? ` Its ${productCount} product${productCount === 1 ? '' : 's'} stay in your library.` : ''}
              </span>
              <button type="button" className="text-coral underline" onClick={() => void onRemove()}>Yes, remove</button>
              <button type="button" className="underline" onClick={() => setConfirmRemove(false)}>Keep it</button>
            </>
          ) : (
            <button type="button" className="text-stone underline hover:text-cream" onClick={() => setConfirmRemove(true)}>Remove this brand</button>
          )}
        </div>
      </section>
    </div>
  )
}

// ── FIX C (master fix doc): A CLAIM IS NOT A FACT ─────────────────────────
// ⚠️ "That's right" on "clinically proven" looked and felt exactly like "That's
// right" on a price. Confirming that the page SAYS something is not confirming it
// is TRUE. A claim now takes a deliberate second tap with different words.
function ClaimConfirm({ onConfirm }: { onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <button type="button" className="whitespace-nowrap rounded-md border border-amber-400/40 px-2 py-0.5 text-xs text-amber-200 hover:border-amber-300"
        onClick={() => setAsking(true)}>Review claim</button>
    )
  }
  return (
    <span className="flex flex-col items-end gap-1 text-right" data-testid="claim-confirm">
      <span className="max-w-[14rem] text-[11px] leading-snug text-sand">This is the page's claim, not a checked fact. Can you stand behind it yourself?</span>
      <span className="flex gap-2">
        <button type="button" className="rounded-md border border-amber-400/60 px-2 py-0.5 text-xs text-cream" onClick={onConfirm}>Yes, I stand behind it</button>
        <button type="button" className="text-xs text-stone underline" onClick={() => setAsking(false)}>Not sure</button>
      </span>
    </span>
  )
}

/** A short list of claims scripts must never make. Saved on each change. */
function ClaimBans({ label, hint, initial, onSave }: {
  label: string
  hint: string
  initial: string[]
  onSave: (list: string[]) => Promise<void>
}) {
  const [list, setList] = useState<string[]>(initial)
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState(false)
  const put = (next: string[]) => {
    setList(next); setErr(false)
    onSave(next).catch(() => setErr(true))
  }
  const add = () => {
    const t = draft.trim()
    if (!t || list.includes(t)) return
    put([...list, t]); setDraft('')
  }
  return (
    <div className="mt-4" data-testid="claim-bans">
      <p className="text-xs font-medium uppercase tracking-wide text-stone">{label}</p>
      <p className="mt-0.5 text-xs text-stone">{hint}</p>
      {list.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {list.map((c) => (
            <li key={c} className="flex items-center gap-1 rounded-full border border-coral/25 px-2.5 py-0.5 text-xs text-cream">
              {c}
              <button type="button" aria-label={`Remove: ${c}`} className="text-stone hover:text-cream"
                onClick={() => put(list.filter((x) => x !== c))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex gap-2">
        <input className="w-full rounded-lg border border-white/12 bg-white/5 px-3 py-2 text-sm"
          placeholder="Something scripts must never claim" aria-label={label}
          value={draft} onChange={(ev) => setDraft(ev.target.value)}
          onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add() } }} />
        <button type="button" onClick={add} className="shrink-0 rounded-lg border border-white/15 px-3 text-xs text-cream">Add</button>
      </div>
      {err && <p className="mt-1 text-xs text-coral">Could not save — try again.</p>}
    </div>
  )
}
