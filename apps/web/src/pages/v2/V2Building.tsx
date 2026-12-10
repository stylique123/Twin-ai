// Screen 2 — AI Building (Loading). Makes the wait feel productive: a live step
// list that names what the AI is doing (never a naked spinner), with a skeleton
// of the Plan screen behind it. Runs the real build, then auto-advances to the
// Plan screen the instant the timeline is ready. See PRODUCT_VISION §13.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check, Loader2, Eye, Wand2, FileText, Clapperboard, Captions } from 'lucide-react'
import { generateBlueprint, ingestReference, getJob, findGenerationByKey, listBrandVoices } from '../../lib/api'
import { NameTheReference } from '../../components/NameTheReference'
import { creatorFacingMessage, GENERIC_BUILD_FAILURE, concreteness, CONCRETE_HINT } from '@twinai/shared'

/** The only honest sentence after a lost answer: the build is not a durable job. */
const BUILD_UNSURE = "We're not sure if this finished. Check your Library in a few minutes, or try again."
import { loadProductEntities, loadBrands, type Brand } from '../../lib/api'
import type { ProductEntityRecord } from '../../lib/api'
import { judgeFit, warningForPickedVideo, recordTalkingHeadChoice } from '../../lib/api'
import type { FitWarning, FitReason } from '../../lib/api'
import { TalkingHeadWarning } from '../../components/TalkingHeadWarning'
import { buildVideoPlan, planUseItems, defaultExcluded, twinIds } from '@twinai/shared'
import { compileVideoIntent, showsCommercialBlock } from '@twinai/shared'
import { recognitionLines, RECOGNITION_CITATION, type RecognitionLine } from '@twinai/shared'
import { readProfileAnswers } from '../../lib/profileAnswersRead'
import { storeTypedMaterial } from '../../lib/creatorAnswers'
import { BUSINESS_OBJECTIVES, BUSINESS_OBJECTIVE_QUESTIONS, readIdeaParagraph, type IdeaRead } from '@twinai/shared'
import { productCtaOnRecord, brandCtaOnRecord } from '@twinai/shared'
import { readCreatorCtas } from '../../lib/creatorCtasRead'
import {
  VIDEO_GOALS, CONTENT_FOCUS, VIEWER_OUTCOMES, REFERENCE_USE,
  // ⚖️ THE WRITER'S OWN TARGET, shown to the creator before the money moves.
  targetSeconds, spokenTime,
  INTENT_QUESTIONS, choiceFollowUp, followUpLines, FOLLOWUP_PREFIX, ideaLines, ideaCardLines, REQUIRED_FOLLOW_UPS, NOTHING_SPECIFIC_SUFFIX, WHY_ASK_WHAT_HAPPENED, type IntentQuestion, type VideoGoal, focusForGoal,
  promotedObjectiveQuestion, PRODUCT_CHOICE_FIELD, NO_PRODUCT_CHOICE, NO_PRODUCT_EXPLANATION, BRAND_CHOICE_PREFIX,
  selectProduct,
  productChoiceConstraint,
  // ⚖️ THIS BRANCH'S OWN ADDITION, kept alongside main's rather than instead of
  // them: the picker's constraint line and the refusal message answer different
  // moments — one before the creator chooses, one when a finished script failed
  // to disclose — and neither replaces the other.
  disclosureRefusalMessage,
  defaultVideoGoalFromContentGoals, goalDisplayLabel,
  // ⚖️ THE SAME TWO FUNCTIONS `assessReadiness` USES FOR THIS WORDING, not a
  // second copy of the wording. The card re-derives; it does not redefine.
  objectiveQuestion, offerFormOf,
  // ⚖️ THE POOL AND ITS ROTATION: a different question each time, per product.
  nextObjectiveQuestion, answeredForProduct, pooledWording, objectiveProductKey,
} from '@twinai/shared'
import { classifyReferenceRead, LOW_SPEECH_TEXT, REFERENCE_REASON_TEXT } from '../../lib/api'
import { referenceLengthFit, tooLongMatters } from '@twinai/shared'
import { waitForVisualProfile } from '../../lib/visualProfileLoad'
import { REFERENCE_UNREAD_TEXT, REFERENCE_UNREAD_CODE, isReadCapacityExhausted } from '../../lib/api'
import { READINESS_INCOMPLETE_CODE, NEEDS_STORY_CODE, SELL_WITHOUT_TARGET_CODE, OUT_OF_REMIXES_CODE, GENERATION_FAILED_CODE } from '../../lib/api'
import type { ReadinessQuestion } from '../../lib/api'
import { isSupportedReference, platformFromUrl, platformIsUnreadable, isSingleVideoUrl } from '@twinai/shared'
import { useAuth } from '../../context/AuthContext'
import '../../styles/onboarding.css'
import '../../styles/app.css'
import { cn } from '../../lib/cn'
import { VideoPlanCard } from '../../components/VideoPlanCard'
import type { VideoPlanInput } from '@twinai/shared'
import { loadKnowledgeForPlan, loadObjectiveAnswers, rememberLeftOut } from '../../lib/creatorAnswers'
import { LogoMark } from '../../components/Logo'
import { buildRecordingScript } from '../../lib/api'
import { saveRecordingScript } from '../../lib/api'
import { readPickAngle, readTwoStepSignal, rememberTwoStep, twoStepKnown, angleRequestFields, rememberDirection, directionChosen, isYesNo, questionCountLead, SKIP_BUTTON_LABEL } from '../../lib/createFlow'
import { readNeedsStory, readFinalWriter, rememberFinalWriter, rememberAskedSoFar, recallAskedSoFar, echoFields, progressAt, QE_DEFAULT_SKIP_LABEL, QE_RENDER_FALLBACK_MS } from '../../lib/qeV2'

const STEPS = [
  { label: 'Watching your reference', icon: Eye },
  { label: 'Finding the strongest hook', icon: Wand2 },
  { label: 'Writing your script', icon: FileText },
  { label: 'Planning your shots', icon: Clapperboard },
  // Honest: this build produces the caption packet + title/cover, not b-roll (b-roll
  // is an edit-time, env-gated feature that isn't on by default).
  { label: 'Writing your captions & title', icon: Captions },
]
// Target progress % per active step, so the bar always shows forward motion and
// the last (long) model call never looks frozen. Index 5 = finished → 100.
const STEP_PCT = [12, 34, 58, 80, 94, 100]
// The last step is one model call and it can run for minutes. Parking the bar on
// STEP_PCT[4] made it sit at exactly 94% the whole time, which reads as a hang —
// reported from a real run as "it stayed on ninety-four for five minutes". It
// creeps toward this ceiling instead: never still, never claiming to be done.
const LAST_STEP_CEILING = 99

// ⚖️ HOW OFTEN THE RECOVERY POLL ASKS "IS IT DONE YET". One indexed read on
// `idempotency_key`, only while this screen is visible AND still believes it is
// building. Three seconds is well under the time a creator will wait before
// deciding the product is broken, and far above anything that would trouble the
// database.
const RECOVERY_POLL_MS = 3000
// ⚠️ BOUNDED, BUT GENEROUSLY. Measured 2026-09-02: a real build with a live
// reference read took 2m35s end to end. 100 attempts is ~5 minutes, comfortably
// past that, and the loop simply STOPS rather than showing an error — the work
// may still be running server-side, and saying otherwise would be a claim we
// cannot support. Returning to the tab resets the budget.
const RECOVERY_MAX_ATTEMPTS = 100

// ⚖️ HOW LONG A LOST REQUEST WAITS BEFORE IT IS CALLED A FAILURE. 30 attempts
// at 3s is 90 seconds — five times the 18-second gap that stranded a real
// creator, and still short enough that a genuine failure is not held behind a
// spinner for minutes.
const RESCUE_ATTEMPTS = 30

// ⚠️ THE HOST LIST MOVED TO @twinai/shared, because there were two of them and
// only one was ever consulted. This copy answered "is it supported?" while the
// PLATFORM was taken from a parameter the client never sent — so 44 of 51
// reference transcripts stored a NULL platform and the studio showed the
// creator "unknown" beside a youtube.com link. One derivation now answers both.
const isSupportedRef = (url: string): boolean => isSupportedReference(url)

interface BuildState {
  reference_url?: string
  reference_note?: string
  fidelity?: 'close' | 'balanced' | 'loose'
  tone?: 'understated' | 'balanced' | 'punchy'
  // How long they asked for. Absent means they were never asked.
  target_seconds?: 30 | 60 | 90
  // What this video is for. Absent means an engagement CTA — see GenerateInput.
  goal?: VideoGoal
  /** ⚖️ v4 CREATE: "What's it for?" picked on the Create screen in Product
   *  mode — her own tap on the product objective, already resolved to the one
   *  `VideoGoal` vocabulary. It answers the product objective question so she
   *  is not asked twice; a standing goal still never does. */
  objective?: VideoGoal
  // Minted by V2Create, one per click of "build". Carried in nav state so a
  // remount of THIS screen reuses it — see buildKey below.
  idempotency_key?: string
  /** "Make a new version": the server must write a new script, not replay the last one. */
  regenerate?: boolean
  /** ⚠️ THE PRODUCT THE CREATOR STARTED FROM. Two paths set it, and both are
   *  the creator's own tap rather than a default:
   *   · "Make a video about this" on a Library card;
   *   · the studio's "Something I sell" door, which now chooses in place
   *     instead of handing them off to the Library and abandoning the build.
   *
   *  ⚖️ CARRIED SO THIS SCREEN DOES NOT ASK AGAIN — re-asking for something
   *  they just chose is the duplicate-question defect — and it is still put
   *  through `selectProduct` before it is sent, because arriving by either
   *  path skips the picker where the commercial gate would otherwise apply. */
  selected_product_id?: string
  /** Which door she came through. Absent on an older client — treated as "not
   *  stated", never as a default door. */
  door?: 'reference' | 'idea' | 'product' | 'browse'
  /** ⚠️ AN "IDEAS FOR YOU" CARD'S FRAMING. The card showed a type, a goal, a
   *  suggested hook and sometimes a product; only the premise used to arrive
   *  here, so a card labelled "EXPLAIN · AUTHORITY" built a script that heard
   *  neither word. Carried whole; `goal` above takes the card's goal. */
  idea_mode?: string
  idea_hook?: string
  /** A product the idea ties in NATURALLY — a mention, never the subject, so
   *  it travels as `mentioned_product_id` and cannot unlock a pitch. */
  idea_product_id?: string
  /** A ready-draft idea: built only from her confirmed record, so the Idea
   *  follow-up questions are skipped. Other required questions still ask. */
  idea_ready?: boolean
}

// ONE CLICK-INTENT, ONE REMIX.
//
// The build runs in an effect guarded by `started` — a ref, which dies with the
// component. Navigating away and back mounts a fresh instance, the guard is
// false again, and the creator is charged a second time for the same video. The
// server (0119) converges on an idempotency key; this decides what that key is.
//
// Preference order matters. A key minted by V2Create is per-CLICK, so asking for
// the same video twice on purpose correctly costs twice. When there isn't one we
// derive a key from the INPUT and park it in sessionStorage, which makes a
// remount converge without making a deliberate rebuild impossible: sessionStorage
// dies with the tab, and V2Create mints a fresh key on the next real click.
/** ⚠️ ROUND 4, 3.7(c): A BUILD THAT "VANISHED" AT ~10% AND RETURNED HER TO THE
 *  START. The build's input lived only in router state, which a page reload
 *  (a phone discarding a background tab, a network hiccup) drops — and the
 *  no-input guard below then sent her back to Create with no message, as if
 *  nothing had been submitted. The input is now kept for this tab and restored,
 *  so a reload resumes the same build (same key, so never a second charge). */
const LAST_BUILD_SLOT = 'twinai.lastBuild'
function durableBuildState(raw: unknown): BuildState {
  const s = (raw || {}) as BuildState
  try {
    if (s.reference_url || s.reference_note) {
      sessionStorage.setItem(LAST_BUILD_SLOT, JSON.stringify(s))
      return s
    }
    const saved = sessionStorage.getItem(LAST_BUILD_SLOT)
    if (saved) return JSON.parse(saved) as BuildState
  } catch { /* storage off: behave as before */ }
  return s
}

function buildKey(state: BuildState): string {
  if (state.idempotency_key) return state.idempotency_key
  const sig = JSON.stringify([
    (state.reference_url || '').trim(),
    (state.reference_note || '').trim(),
    state.fidelity ?? 'balanced',
    state.tone ?? 'balanced',
    // ⚠️ LENGTH IS PART OF THE IDENTITY OF A BUILD, for the same reason goal is.
    // "The same reference, but sixty seconds" is a different script; without
    // this it would collide with the thirty-second version already in
    // sessionStorage and hand the creator the old one back with no sign that
    // their choice was ignored.
    state.target_seconds ?? 'unasked',
    // GOAL IS PART OF THE IDENTITY OF A BUILD. Omitting it would make "the same
    // reference, now as a sell video" collide with the awareness version
    // already in sessionStorage, and the creator would be handed the old script
    // back with no sign anything was ignored.
    state.goal ?? 'none',
  ])
  const slot = `twinai.buildkey.${sig}`
  try {
    const existing = sessionStorage.getItem(slot)
    if (existing) return existing
    const minted = crypto.randomUUID()
    sessionStorage.setItem(slot, minted)
    return minted
  } catch {
    // Private mode / storage disabled. Falling back to a fresh key is the honest
    // failure: idempotency is unavailable, so the build behaves as it did before
    // 0119 rather than silently colliding with someone else's intent.
    return crypto.randomUUID()
  }
}

// A transcript that was fetched, measured and judged fit to follow is a fact
// about the REFERENCE, not about this component. Parking it under the build key
// means a remount that happens while the first build is still writing (so no
// generation row exists to find yet) doesn't sit through the ~72s read a second
// time for an answer we already have. It dies with the tab, like the key.
/** Per-video, never persisted to a profile: which of the two subjects she
 *  named this build is about. `__all__` means she kept both. */
const IDEA_FOCUS_FIELD = 'idea_focus'
const IDEA_FOCUS_ALL = '__all__'

const transcriptSlot = (key: string) => `twinai.transcript.${key}`
function rememberTranscript(key: string, id: string): void {
  try { sessionStorage.setItem(transcriptSlot(key), id) } catch { /* storage off — just re-read */ }
}
function recallTranscript(key: string): string | undefined {
  try { return sessionStorage.getItem(transcriptSlot(key)) ?? undefined } catch { return undefined }
}

// ⚠️ TYPED ANSWERS DIED WITH A TAB SWITCH, AND THE BUILD STARTED OVER. Reported
// from a real session: the creator was part-way through answering the readiness
// questions, switched to another tab, came back to a blank screen and a build
// running from the beginning. Everything they had typed was component state, so
// a discarded tab (mobile Safari and Chrome both reclaim background tabs) took
// it — and the restored page had no questions open, so it went straight back to
// building.
//
// ⚖️ PARKED UNDER THE BUILD KEY, like the transcript above and for the same
// reason: it belongs to THIS build intent, not to this component instance, and
// it should die with the tab rather than outlive it into someone's next video.
const answersSlot = (key: string) => `twinai.answers.${key}`
const askSlot = (key: string) => `twinai.ask.${key}`
function rememberAnswers(key: string, answers: Record<string, string>): void {
  try { sessionStorage.setItem(answersSlot(key), JSON.stringify(answers)) } catch { /* storage off */ }
}
function recallAnswers(key: string): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(answersSlot(key))
    const parsed = raw ? JSON.parse(raw) : null
    // ⚖️ A CORRUPT SLOT IS AN EMPTY ONE. Restoring junk into the form would be
    // worse than asking again.
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, string> : {}
  } catch { return {} }
}
// ── THE THREE THINGS ONLY THE CREATOR KNOWS ABOUT *THIS* VIDEO ────────────
//
// ⚠️ THE QUESTIONS AND THEIR PLAIN-ENGLISH LABELS LIVE IN @twinai/shared, beside
// the enums they map onto. They were defined here, which meant the wording and
// the behaviour it selects could drift apart silently — and the wording is the
// part a creator actually experiences.
//
// ⚖️ AND THE CARD CARRIES NO MAPPING LOGIC. A grouped option's sub-choices, the
// values that are deliberately unreachable on screen, and the routing that keeps
// a retired label's behaviour alive are all decided in one place. This file
// renders what it is given.
type ChipQuestion = IntentQuestion

const INTENT_FIELDS: ReadonlySet<string> = new Set(INTENT_QUESTIONS.map((q) => q.field))

/** A question the card can render: free text, or chips. */
type AskItem = (ReadinessQuestion | ChipQuestion) & {
  /** ⚖️ ITEM 25: shown only once the LIVE answers make this video carry a
   *  product. The picker used to be decided once, before the goal chip was
   *  tapped, so an idea build that became "about my product" on this card
   *  never asked WHICH product. */
  whenCommercial?: boolean
  /** Idea mode's two content questions (owner's menu redesign). Optional text,
   *  rendered with the decisions, never under "About what you sell". */
  idea?: boolean
  /** Idea Mode's purpose: a caption with [Change], not a chip row (owner, 2026-09-28). */
  purpose?: boolean
  purposeGuessed?: boolean
}
// One read per build key: a reclaimed tab or a re-render must not re-ask the model.
const IDEA_READS = new Map<string, Promise<IdeaRead>>()
/** What she picked the last time she sent this exact idea, if she did. */
function pickedFor(paragraph: string): string | null {
  try { return paragraph.trim() ? sessionStorage.getItem(`twin.purposeFor.${paragraph.trim().toLowerCase().slice(0, 300)}`) : null } catch { return null }
}
function readIdeaOnce(key: string, paragraph: string): Promise<IdeaRead> {
  const hit = IDEA_READS.get(key)
  if (hit) return hit
  const p = readIdeaParagraph(paragraph)
  IDEA_READS.set(key, p)
  return p
}
/** Her answers to the paragraph questions, as lines for her note (her own words). */
function ideaReadLines(answers: Readonly<Record<string, string | undefined>>, questions: Readonly<Record<string, string>>): string {
  const out: string[] = []
  for (const [field, q] of Object.entries(questions)) {
    const a = (answers[field] ?? '').trim().slice(0, 600)
    if (a) out.push(`${q}\nMy answer: ${a}`)
  }
  return out.length ? `${out.join('\n\n')}\n\n` : ''
}

const isChip = (q: AskItem): q is ChipQuestion =>
  Array.isArray((q as ChipQuestion).options)


/** THE PRODUCT SHE ACTUALLY PICKED.
 *
 *  ⚠️ SHE ANSWERS "WHICH ONE IS THIS VIDEO ABOUT?" AND NOTHING ASKED HER. The
 *  picker has existed for months — `mustAskWhichProduct`, `PRODUCT_CHOICE_FIELD`
 *  and a real "None of these" — and her answer was resolved ~160 lines BELOW the
 *  readiness check that needed it, used only to decide whether to show the
 *  picker again. `assessReadiness` went on looking the product up by
 *  `pre_script_brief.offer`, which 0 of 53 production voices carry.
 *
 *  ⚖️ SO THE FOUR SYMPTOMS WERE ONE NULL. The claims question said "the OFFER"
 *  rather than her product's name; the relationship resolved only for creators
 *  with exactly one product, and sent the rest out of Create to a screen that
 *  already had the answer; and `libraryFacts` asked a creator with two products
 *  to retype facts Twin had already extracted. Every one of them is the same
 *  lookup missing the same input.
 *
 *  ⚠️ AND A PICK IS AN ANSWER, NOT A HEURISTIC — which is the distinction that
 *  makes this safe where `libraryOfferName` below has to be cautious. That one
 *  INFERS from a library of one and must therefore never settle a field. This is
 *  the creator's own explicit choice about this video, so it settles all of them.
 *
 *  ⚖️ "NONE OF THESE" RESOLVES TO NOTHING, DELIBERATELY. It is an answer meaning
 *  no product, not an unanswered question, and treating it as a miss would put
 *  the picker straight back on screen under her finger. */
function pickedProduct(
  products: readonly ProductEntityRecord[] | null,
  chosenId: string | null | undefined,
): ProductEntityRecord | null {
  const id = (chosenId ?? '').trim()
  if (!id || id === NO_PRODUCT_CHOICE) return null
  return products?.find((p) => p.id === id) ?? null
}
/** ⚠️ COFFEE REPORT 3.1: one line on each product row saying what is on file,
 *  so she can see before picking that a blank product gives a general script. */
function onFileLine(p: ProductEntityRecord): string {
  const usable = (p.knowledge ?? []).filter((f) => f.trust === 'usable')
  const prices = [...new Set(usable.filter((f) => f.field === 'price' || f.field === 'plan').map((f) => f.value.trim()).filter(Boolean))].slice(0, 3)
  if (prices.length > 0) return `On file: ${prices.join(', ')}`
  if (usable.length >= 3) return `On file: ${usable.length} details from its page`
  return 'Little on file yet, so the script stays general.'
}



// ⚖️ D3: THE SAME FALLBACK SHAPE AS D2, ONE FIELD OVER. The server
// (`generate-blueprint/index.ts`, `readyFacts`) already treats the
// Quick-things "What does the OFFER do?" answer as a fallback — it is
// consulted only when the matched product entity's `evidence.sections` is
// empty. Mirroring that HERE, before the question is ever put on screen, is
// what makes the fallback actually work: without it, a creator whose product
// already carries full extracted facts is still asked to retype them, and
// the answer is then silently discarded server-side because `readyFacts.
// length > 0`. Asked-and-ignored is a worse experience than never asked.
//
// ⚠️ MIRRORS THE SERVER'S DERIVATION EXACTLY: `evidence.sections` labels,
// not `knowledge` (the separate URL-extraction table) — matching
// `readyFacts` in `generate-blueprint/index.ts` line-for-line so client and
// server agree on when the fallback question is needed.
function libraryFacts(
  products: readonly ProductEntityRecord[] | null,
  offer: string | null | undefined,
): readonly string[] | null {
  if (!products?.length) return null
  const offerNorm = (offer ?? '').trim().toLowerCase()
  const match = offerNorm
    ? products.find((p) => (p.name ?? '').trim().toLowerCase() === offerNorm)
    : (products.length === 1 ? products[0] : null)
  if (!match) return null
  const ev = match.evidence
  if (!ev || ev === 'declined' || typeof ev !== 'object' || !Array.isArray(ev.sections)) return null
  return ev.sections.map((s) => String(s?.label ?? '')).filter((x) => x.trim() !== '')
}

/** ⚠️ A RESTORED ANSWER IS UNTRUSTED INPUT. sessionStorage can hold a value
 *  written by an older build whose enum has since changed, and a cast would
 *  send it anyway. Unknown reads as unanswered, which is the safe state. */
const asOneOf = <T extends string>(all: readonly T[], v: string | undefined): T | undefined =>
  (v && (all as readonly string[]).includes(v)) ? v as T : undefined

// ── THE PLAN SCREEN'S TWO PIECES OF MEMORY ────────────────────────────────
//
// ⚖️ ONE PER BUILD, NOT ONE PER MOUNT. `sessionStorage`, keyed the same way the
// questions are, so a reclaimed tab returns to a build that already showed its
// plan without showing it a second time.
const planSlot = (key: string) => `twin.plan.shown.${key}`
function planShown(key: string): boolean {
  try { return sessionStorage.getItem(planSlot(key)) === '1' } catch { return false }
}
function markPlanShown(key: string): void {
  try { sessionStorage.setItem(planSlot(key), '1') } catch { /* storage off — shows once more */ }
}

// ⚠️ THE OPT-OUT IS `localStorage`, SO IT OUTLIVES THE TAB — a preference that
// forgot itself every session would be a worse tax than the screen.
//
// ⚖️ AND IT IS PER-DEVICE, WHICH IS HONEST RATHER THAN IDEAL. A server-side
// preference is the right home once anyone actually uses this; storing it there
// today would be a write on the paid path for a setting nobody has expressed.
// Recorded so the follow-up is a decision rather than a discovery.
// ⚠️ RETIRED (owner, 2026-09-28): "Don't show this again" hid the only place
// she learns something is missing. The screen is now skipped only when there

function rememberAsk(key: string, qs: AskItem[] | null): void {
  try {
    if (qs?.length) sessionStorage.setItem(askSlot(key), JSON.stringify(qs))
    else sessionStorage.removeItem(askSlot(key))
  } catch { /* storage off */ }
}
function recallAsk(key: string): AskItem[] | null {
  try {
    const raw = sessionStorage.getItem(askSlot(key))
    const parsed = raw ? JSON.parse(raw) : null
    return Array.isArray(parsed) && parsed.length ? parsed as AskItem[] : null
  } catch { return null }
}

type PickKind = 'brand' | 'own' | 'promoted'
const PICK_KIND_LABEL: Record<PickKind, string> = {
  brand: 'The brand as a whole', own: 'One of my products', promoted: 'Something I promote',
}

export default function V2Building() {
  const nav = useNavigate()
  const loc = useLocation()
  const { refreshProfile, profile } = useAuth()
  // ── WAVE 5.2: RECOGNITION BEFORE THE SCRIPT ──────────────────────────────
  //
  // ⚠️ MEASURED 0 STATED, 34 GUESSED. Twin holds real answers from signup and
  // the creator never sees them again, so a script arrives reading as though it
  // were written for nobody in particular — and they cannot tell whether it
  // missed because the writer is weak or because it never knew who they were.
  //
  // ⚖️ SAID WHILE IT BUILDS, WHICH IS THE ONLY MOMENT IT IS NOT AN INTERRUPTION.
  // The creator is already waiting and already watching this screen.
  //
  // ⚠️ THE READ IS BEST-EFFORT AND FAILURE IS SILENCE, NEVER A GUESS. If the
  // voice does not load, no line appears — citing something as "you told me
  // this" when we could not read what they told us is the one failure this
  // feature must not have.
  const [statedLines, setStatedLines] = useState<RecognitionLine[]>([])
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const voices = await listBrandVoices()
        const def = voices.find((v) => v.is_default) ?? voices[0]
        if (!alive) return
        setStatedLines(recognitionLines(readProfileAnswers(profile?.id, def?.pre_script_brief)))
      } catch { /* silence, never a guess */ }
    })()
    return () => { alive = false }
  }, [profile?.id])
  const state = durableBuildState(loc.state)
  // ⚠️ THE DOOR SHE CHOSE, OR A PRODUCT SHE TAPPED — BOTH ARE STATED FACTS,
  // NEITHER IS INFERRED. `readEntryDoor` will not return 'product' from text, so
  // an absent door means "she did not say" and the generic sheets are the honest
  // fallback rather than a guess at what she is holding.
  //
  // ⚖️ ONE DEFINITION AT COMPONENT SCOPE, BECAUSE FOUR THINGS READ IT: which
  // questions are asked, whether a standing content goal may answer the product
  // objective, whether the chip renders, and whether the offer questions appear
  // at all. It lived inside one effect, which is why the second reader could not
  // see it — and a re-derivation is a second thing that can disagree.
  const isProductSubject = state.door === 'product' || !!state.selected_product_id
  const [active, setActive] = useState(0)
  const [pct, setPct] = useState(6)
  // ⚠️ THE BAR KEPT CLIMBING AFTER THE REQUEST HAD ALREADY DIED. The rescue
  // loop below spends up to ninety seconds asking whether the server finished
  // the thing this fetch lost — a good thing to do, and for the whole of it the
  // creator was shown a progress bar advancing through steps that were no
  // longer happening. Progress is a claim about what is being done; once the
  // request is gone the only honest claim is that we are checking.
  const [rescuing, setRescuing] = useState(false)
  const rescuingRef = useRef(false)
  rescuingRef.current = rescuing
  // The server's sentence when she has none left. Null while she has some.
  const [outOfRemixes, setOutOfRemixes] = useState<string | null>(null)
  // Facts-only thin stop with nothing left to ask: what to add, and where.
  const [thinStop, setThinStop] = useState<{ message: string; steps: Array<{ kind: string; suggestion: string; where: { path: string; label: string } }>; missing?: string[]; retryAsks?: boolean; retryQuestions?: Array<{ field: string; question: string; quick?: string[] }> } | null>(null)
  // QE v2 card stop (3.L): answers to the listed questions, sent under their
  // question keys in readiness_answers on "Try again".
  const [stopAnswers, setStopAnswers] = useState<Record<string, string>>({})
  // True while the reference is being scraped/transcribed (step 0 is held the whole
  // time). Drives a slow crawl so the bar never freezes at 12% and reads as stuck.
  const [ingesting, setIngesting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // ⚠️ NO ENDLESS SPINNER. Time since this attempt began: "taking longer" at
  // 90s, and a visible failure with Retry at 5 minutes. A finished script still
  // lands in the Library, and only a finished script is ever charged.
  const [slow, setSlow] = useState(false)
  // A reference we measured and will not build from. Distinct from `error`: this
  // is a decision about the INPUT, taken before any credit is spent, so the copy
  // says what to do next rather than apologising for a failure.
  const [unusableRef, setUnusableRef] = useState<string | null>(null)
  // ⚠️ THE SENTENCE ALONE WAS NOT ENOUGH TO DECIDE THE WAY OUT. Every cause
  //  used to share one button — "Try a different reference" — which is right
  //  for a video we could not read and WRONG when Twin's reading budget is
  //  spent, because the next reference fails identically. The screen needs to
  //  know WHICH refusal it is showing, so the cause is kept beside the copy.
  const [unreadCause, setUnreadCause] = useState<keyof typeof REFERENCE_UNREAD_TEXT | null>(null)
  // ── THE TALKING-HEAD WARNING ──────────────────────────────────────────────
  //
  // ⚠️ IT WARNS AND WAITS; IT DOES NOT REFUSE. Unlike `unusableRef` above, which
  // is a decision Twin makes alone, this one is the CREATOR'S. Twin agreed with
  // a human on 73% of the visual claims it was judged on, so it must never be
  // able to stop anybody — it may only say what it saw and hand back the choice.
  //
  // ⚖️ THE READ PAUSES HERE RATHER THAN RACING ON. The whole value is that the
  // question is asked BEFORE the slow work and before any spend, so the loop
  // holds on this promise until a button is pressed.
  const [gateWarn, setGateWarn] = useState<FitWarning | null>(null)
  const [gateBusy, setGateBusy] = useState(false)
  const gateResolve = useRef<((c: 'used_anyway' | 'picked_another') => void) | null>(null)
  // What Twin actually said, kept so the recorded row describes the warning the
  // creator SAW rather than what the rules would produce today.
  const gateCtx = useRef<{ jobId: string | null; reason: FitReason; framesLookedAt: number | null } | null>(null)
  // ⚠️ ASKED ONCE PER BUILD. The poll runs up to 60 times and the answer sits on
  // the job row for all of them; without this the card would reappear on every
  // tick after the creator had already answered it.
  const gateAsked = useRef(false)
  // ⚖️ ITEM 24: ONE OVERRIDE PER REFERENCE. A creator who already said "use it
  // anyway" to the early check is not asked again about the same video.
  const usedAnyway = useRef(false)
  // The low-speech card's answer, awaited exactly like the early gate's.
  const lowSpeechResolve = useRef<((c: 'used_anyway' | 'picked_another') => void) | null>(null)
  const [lowSpeechAsk, setLowSpeechAsk] = useState(false)
  // ⚖️ A CONTRADICTION, NOT A MISSING INPUT. Readiness asks a question because an
  // answer would unblock the build; this one has no question — the goal and what
  // the creator has to sell disagree, and only they can settle which was wrong.
  const [contradiction, setContradiction] = useState<{ message: string; remedies: string[] } | null>(null)
  /** ⚠️ THE OFFER QUESTION WAS A BLANK TEXT BOX FOR A THING WE ALREADY KNOW. A
   *  creator who registered a product then had to type its name from memory, and
   *  whatever they typed — a nickname, a typo, a different product — became what
   *  the script pointed at, with no link back to the entity carrying its facts,
   *  its permissions and its photos.
   *
   *  ⚖️ SO THE ANSWER IS A CARD, AND TYPING IS THE FALLBACK. Null means the
   *  library has not been read yet, which is not the same as an empty library. */
  const [products, setProducts] = useState<ProductEntityRecord[] | null>(null)
  // ⚖️ A REFUSAL THAT ASKS, NOT ONE THAT APOLOGISES. The server could not settle
  // 1-3 inputs it needs to write confidently, so it declined to charge. This is
  // the reader for those questions — without it the server would be asking into
  // a void, which is the one thing this project never ships.
  // ⚠️ RESTORED, NOT RESET. A tab the browser reclaimed comes back to the card
  // it left — with the questions still open and the words still in the boxes.
  // ⚠️ THE PLAN IS A PAUSE, NOT A GATE, AND IT SITS EXACTLY WHERE THE QUESTION
  // CARD DOES: after the answers are in, before any ingest and before any
  // spend. Non-null means "show it and wait"; `null` means there is nothing to
  // show, which is also what a FAILED knowledge read produces — a plan built on
  // an outage would tell a creator "I have nothing from you" about a store that
  // is full.
  const [plan, setPlan] = useState<VideoPlanInput | null>(null)
  // Stories/numbers she tapped to leave out of THIS script; sent to the writer.
  const [excludedKnowledge, setExcludedKnowledge] = useState<Set<string>>(new Set())
  const ideaPurposeLabel = useRef<string | null>(null)
  // ⚖️ THE ANGLE (owner brief 2026-10-01): three directions from the same cheap
  // read, shown before any script is written. Her pick rides the request.
  const [ideaAngles, setIdeaAngles] = useState<Array<{ kind: string; label: string; gist: string }>>([])
  const [pickedAngle, setPickedAngle] = useState<string | null>(null)
  // ⚖️ CREATE FLOW v5: "Pick a direction" is its own screen. Open while she
  // picks; the build waits for it. The ORDER of the screens is one switch
  // (`twoStep`, lib/createFlow.ts), on only once the server has said it can
  // send the directions after the answers.
  const [directionOpen, setDirectionOpen] = useState(false)
  const [directionLead, setDirectionLead] = useState('')
  const twoStepRef = useRef(twoStepKnown(profile?.id))
  // The server asked for a pick and offered none: the next request writes without one.
  const angleDeclinedRef = useRef(false)
  // She said she has no concrete detail for the objective's question.
  const [noDetail, setNoDetail] = useState(false)
  // compare-3: facts-only question step offers "Skip and write now".
  const [canSkipAsk, setCanSkipAsk] = useState(false)
  // QE v2: the server's own lead for its question round (`error` on the 409).
  const [qeLead, setQeLead] = useState('')
  const skipQuestionsRef = useRef(false)
  // QE v2: the server's skip label, and the count it sent, echoed back as
  // `fo_asked` so the cap of 3 holds and nothing is re-asked.
  const [skipLabel, setSkipLabel] = useState(QE_DEFAULT_SKIP_LABEL)
  const askedSoFarRef = useRef<number>(recallAskedSoFar(buildKey(durableBuildState(loc.state))))
  // 10 s render fallback (design §11): set when the question card has rendered.
  const qeRenderedRef = useRef(false)
  const [askQuestions, setAskQuestions] = useState<AskItem[] | null>(
    () => recallAsk(buildKey(durableBuildState(loc.state))))
  // ⚖️ WHAT KIND OF VIDEO FIRST, THEN WHICH ONE. Reported 2026-09-22: one long
  // list of brands, products and promoted items was confusing. Three plain
  // choices come first; the list underneath only shows items of that kind.
  const [pickKind, setPickKind] = useState<PickKind | null>(null)
  const pickerKindOf = (v: string): PickKind | 'none' => {
    if (v.startsWith(BRAND_CHOICE_PREFIX)) return 'brand'
    if (v === NO_PRODUCT_CHOICE) return 'none'
    const rel = (products ?? []).find((p) => p.id === v)?.relationship
    return rel === 'AFFILIATE' || rel === 'SPONSOR' ? 'promoted' : 'own'
  }
  const pickerKinds = (options: readonly { value: string }[], current: string) => {
    const kinds = (['brand', 'own', 'promoted'] as const).filter((k) => options.some((o) => pickerKindOf(o.value) === k))
    const cur = current ? pickerKindOf(current) : 'none'
    const active: PickKind | null = pickKind ?? (cur !== 'none' ? cur : null) ?? kinds[0] ?? null
    return { kinds, active }
  }
  const [askAnswers, setAskAnswers] = useState<Record<string, string>>(
    () => recallAnswers(buildKey(durableBuildState(loc.state))))
  // Answers survive the retry so a second refusal never re-asks what was typed.
  // ⚖️ SEEDED FROM THE SAME SLOT. The ref is what the build actually sends, so
  // restoring only the visible form would show the creator their answers and
  // then generate without them.
  // ⚖️ BOTH SIDES OF THIS CONFLICT WERE NEEDED AND NEITHER REPLACED THE OTHER.
  // main seeds the ref from a product card's `selected_product_id`; this branch
  // added `chosenProductName` for the refusal screen. They touch different
  // things and are simply kept together.
  // ⚖️ AUDIT 2026-09-29 #15: ONE READ OF "WHICH PRODUCT DID SHE PICK". The same
  // expression was repeated at seven sites; one of them drifting is how the
  // picked product was later reported as "No product attached".
  const productChoice = (from: Record<string, string>): string | null =>
    from[PRODUCT_CHOICE_FIELD] ?? state.selected_product_id ?? null
  const answersRef = useRef<Record<string, string>>({
    // ⚖️ THE REMEMBERED ANSWER WINS. A creator who arrived from a product card
    // and then changed their mind in the picker must not have the card's
    // choice reinstated by a remount.
    ...(durableBuildState(loc.state).selected_product_id
      ? { [PRODUCT_CHOICE_FIELD]: String(durableBuildState(loc.state).selected_product_id) }
      : {}),
    ...recallAnswers(buildKey(durableBuildState(loc.state))),
  })
  /** The name of the product this build was about, when we know it.
   *
   *  ⚖️ FROM THE LIBRARY ALREADY LOADED FOR THE PICKER, never re-fetched: a
   *  refusal screen must not depend on a second network call that can fail. */
  function chosenProductName(): string | null {
    const id = (answersRef.current[PRODUCT_CHOICE_FIELD] ?? '').trim()
    if (id === '') return null
    const hit = (products ?? []).find((p) => p.id === id)
    return typeof hit?.name === 'string' && hit.name.trim() !== '' ? hit.name : null
  }

  /** Record one answer and persist it in the same breath.
   *
   *  ⚠️ FIVE AFFORDANCES ANSWER THESE QUESTIONS — a chip, a sub-chip, a product
   *  chip, the "or type something else" box and the plain text box — and each
   *  one had its own copy of "merge, then remember". Five copies of a save is
   *  five chances for the next affordance to be added without one, and the event
   *  that loses an answer is not a submit: it is a background tab reclaimed with
   *  no warning and no unload.
   *
   *  ⚖️ SO THE SAVE IS THE FUNCTION, NOT A LINE INSIDE EACH HANDLER. A new
   *  control cannot forget to persist, because setting an answer is what
   *  persisting IS. */
  // The questions read from her paragraph, by field, so her answers reach the note with them.
  const ideaQuestionText = useRef<Record<string, string>>({})
  const answersByGoal = useRef<Record<string, Record<string, string>>>({})
  // `auto`: Twin filled it (standing goal, the paragraph's guess), not her tap.
  // Only her own change of objective drops the old objective's answers.
  const answer = (field: string, value: string, auto = false): void => setAskAnswers((a) => {
    // ⚠️ ROUND 4, 3.9: "Say why I made it" arrived pre-filled with her "Explain
    // what it does" answer — answers are saved per build, and the objective is
    // an answer, so switching it kept the old objective's text. A changed
    // objective drops the answers that belonged to the old one.
    const switched = !auto && field === 'video_goal' && (a.video_goal ?? '') !== '' && a.video_goal !== value
    const shared = (k: string) => INTENT_FIELDS.has(k) || k === PRODUCT_CHOICE_FIELD
    // ⚖️ AUDIT 2026-09-29 #14: EACH OBJECTIVE KEEPS ITS OWN ANSWERS. They were
    // one field per build, so switching wiped what she typed; switching back
    // now brings her answers for that objective back, and never carries them
    // into a different one.
    if (switched) {
      answersByGoal.current[a.video_goal!] = Object.fromEntries(Object.entries(a).filter(([k]) => !shared(k)))
    }
    const restored = switched ? (answersByGoal.current[value] ?? {}) : {}
    const kept = switched
      ? { ...Object.fromEntries(Object.entries(a).filter(([k]) => shared(k))), ...restored }
      : a
    if (switched) {
      for (const k of Object.keys(a)) if (!(k in kept)) delete answersRef.current[k]
      Object.assign(answersRef.current, restored)
    }
    const next = { ...kept, [field]: value }
    rememberAnswers(buildKey(state), next)
    return next
  })
  // ⚖️ THE ONE PIECE OF STATE THE "CHANGE" AFFORDANCE NEEDS. False is the whole
  // point: the standing goal is shown, not asked, and the eight chips exist for
  // the exception rather than the rule.
  // ⚠️ ADDING A PRODUCT MUST NOT LOSE HER PLACE (owner, 2026-09-28). The link
  // navigated away and the draft was gone. It opens the library in a NEW TAB;
  // when she comes back to this tab the list re-reads, so the new product can
  // be picked here with her paragraph, answers and choices intact.
  const openAddProduct = () => {
    window.open('/products?add=1', '_blank', 'noopener')
    const reload = () => { window.removeEventListener('focus', reload); setProducts(null) }
    window.addEventListener('focus', reload)
  }
  // The product this idea is about: null = untouched (auto-picked if her
  // paragraph names one), '' = none, else a product id. Rides as a MENTION,
  // so it can never be treated as the video's claimed subject.
  const [ideaProduct, setIdeaProduct] = useState<string | null>(null)
  // Round 2 (2.1/2.2): the product line is a guess with "Change", like purpose.
  const [ideaBrands, setIdeaBrands] = useState<{ id: string; name: string }[]>([])
  // Answered objective-question rows, for rotation. null = not loaded yet.
  const [objectiveAnswers, setObjectiveAnswers] = useState<Array<{ source_ref: string; last_observed_at: string | null; created_at: string | null }> | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)
  const writeStartRef = useRef<number | null>(null)
  const started = useRef(false)
  // Set ONLY by the explicit Cancel button — so leaving via the nav (Library,
  // Calendar…) keeps the build running in the background, but Cancel truly stops
  // it (and never spends a credit).
  const cancelled = useRef(false)

  // While a build is in flight, warn before a tab close / refresh (that WOULD lose
  // the in-flight work). In-app navigation is safe — the build keeps running.
  useEffect(() => {
    if (error) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [error])

  // Ease the % bar toward the current step's target so it always creeps forward
  // (never a dead bar), and snaps to 100 the instant the plan is ready.
  //
  // The reference scrape holds step 0 for the whole read; if the bar just sat at
  // 12% it read as frozen ("people think it's stuck"). So while ingesting, step 0
  // gets a SLOW independent crawl up to a ~40% ceiling — always visibly moving,
  // but paced so it doesn't reach the ceiling before the read realistically ends.
  // Once the steps advance, the normal per-step targets take over.
  useEffect(() => {
    // ⚖️ `rescuing` STOPS THE CLIMB THE SAME WAY `error` DOES — the bar freezes
    // where it stood rather than resetting, because the work up to that point
    // did happen and rewinding it would be its own lie.
    if (error || rescuing) return
    const scraping = active === 0 && ingesting
    const writing = active === STEPS.length - 1 // the long model call
    const target = scraping ? 40 : writing ? LAST_STEP_CEILING : STEP_PCT[Math.min(active, STEP_PCT.length - 1)]
    const factor = scraping ? 0.012 : writing ? 0.004 : 0.08 // gentler climb during the long waits
    // No floor while writing: a floor is a promised RATE, and this step has no
    // known duration. Purely proportional motion is slow, always visible, and
    // never arrives — which is the honest shape of "still working".
    const floor = scraping ? 0.12 : writing ? 0 : 0.4
    // QE v2: while writing, the bar also follows the clock toward the server's
    // 110 s guard (progressAt), and holds below done until the script arrives.
    if (writing && writeStartRef.current === null) writeStartRef.current = Date.now()
    if (!writing) writeStartRef.current = null
    const id = setInterval(() => {
      setPct((p) => {
        const eased = p >= target ? p : Math.min(target, p + Math.max(floor, (target - p) * factor))
        return writing && writeStartRef.current !== null ? Math.max(eased, Math.min(95, progressAt(Date.now() - writeStartRef.current))) : eased
      })
    }, 90)
    return () => clearInterval(id)
  }, [active, ingesting, error, rescuing])

  useEffect(() => {
    setSlow(false)
    if (plan || askQuestions || error) return
    const t1 = setTimeout(() => setSlow(true), 90_000)
    const t2 = setTimeout(() => {
      // ⚠️ AUDIT 2026-09-29 #17: this clock and the rescue poll were independent,
      // so "Twin stopped waiting" could appear while the rescue was still
      // finding a finished script. While the rescue runs, it owns the outcome.
      if (rescuingRef.current) return
      setError("This is taking far longer than it should, so Twin stopped waiting. " + BUILD_UNSURE + " You are only charged for a finished script.")
    }, 300_000)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [retryNonce, plan, askQuestions, error])

  useEffect(() => {
    // No input (e.g. refresh) → go back to Create.
    if (!state.reference_url && !state.reference_note) {
      nav('/v2', { replace: true })
      return
    }
    // ⚖️ `started` guards against a double-mount, not against a RETRY. A
    // readiness refusal is a legitimate second attempt with new inputs, so the
    // nonce re-arms the latch — without it the answers would be collected and
    // never sent, which is the "question with no reader" failure wearing a
    // different hat.
    if (started.current) return
    started.current = true

    const key = buildKey(state)
    const refUrl = (state.reference_url || '').trim()
    const willIngest = !!refUrl && isSupportedRef(refUrl)
    let ticker: ReturnType<typeof setInterval> | null = null
    // Advance the visible steps AFTER the reference is read (steps 1..4 track the
    // blueprint write). During a real ingest we hold on step 0 ("Watching your
    // reference") — which is now literally true.
    let alive = true
    const startPacing = () => {
      // Guard against a post-unmount start leaking an interval that never clears.
      if (!alive || cancelled.current) return
      setActive(willIngest ? 1 : 0)
      ticker = setInterval(() => { if (alive) setActive((a) => Math.min(a + 1, STEPS.length - 1)) }, 1400)
    }

    ;(async () => {
      try {
        // 0) IS THERE ANYTHING LEFT TO BUILD? Ask before doing any of it.
        //
        // `started` is a ref, so it dies with the component and every mount
        // re-runs everything below. 0119 made that safe for the creator's
        // credits — the key converges and the server returns the build it
        // already made — but nothing told THIS screen, so it re-walked the whole
        // sequence, ~72s reference read included, to arrive at a generation that
        // had existed the entire time. Reported from a real run: the bar reached
        // 94%, then started again from the beginning while the finished plan was
        // already sitting in the Library.
        //
        // One indexed lookup on the same key answers it. Found → there is
        // nothing to build, only somewhere to go, and the plan opens itself.
        //
        // A failed lookup NEVER blocks a build: the server's own idempotency is
        // the guarantee against a double charge, and this is only ever an
        // optimisation on top of it.
        try {
          const done = await findGenerationByKey(key)
          if (done) {
            if (alive) { setActive(STEPS.length); setPct(100); nav(`/result/${done.id}`, { replace: true }) }
            return
          }
        } catch (e) {
          console.warn('[build] existing-build lookup failed; building', e)
        }
        if (cancelled.current) return
        // 1) READING the reference is BEST-EFFORT. A supported link gets truly read
        //    (transcript + structure) for the most tailored script — but if the read
        //    fails, the video is private/unreadable, or the worker is briefly backed
        //    up, we DON'T hard-fail: we build the plan from the reference + the
        //    creator's DNA (pattern mode). A slightly-less-tailored script always
        //    beats "We hit a snag". The wait is also capped so a slow read never
        //    strands the creator for minutes.
        // EVERY UNREAD PATH STOPS HERE (§12 step 1). Below, four different
        // things can go wrong and all four used to end the same way: a
        // pattern-mode build, charged. They now end with a sentence naming
        // which one happened, and no spend.
        //
        // The server refuses the same case as a backstop, but it only ever
        // learns "no transcript arrived". This is the layer that knows the
        // host was unsupported, or the read timed out rather than failed — so
        // the creator is told what to change instead of what went wrong.
        const halt = (cause: keyof typeof REFERENCE_UNREAD_TEXT) => {
          if (alive) { setUnusableRef(REFERENCE_UNREAD_TEXT[cause]); setUnreadCause(cause); setActive(0) }
        }
        // ⚖️ ITEM 24: THE LOW-SPEECH OVERRIDE, ALWAYS OFFERED, ASKED ONCE. True
        // means go ahead with this reference; false means the build stopped
        // (picked another, or cancelled) and nothing was spent.
        const lowSpeechUsedAnyway = async (text: string = LOW_SPEECH_TEXT): Promise<boolean> => {
          if (usedAnyway.current) return true
          const choice = await new Promise<'used_anyway' | 'picked_another'>((resolve) => {
            lowSpeechResolve.current = resolve
            if (alive) { setUnusableRef(text); setLowSpeechAsk(true); setIngesting(false); setActive(0) }
          })
          lowSpeechResolve.current = null
          if (alive) { setUnusableRef(null); setLowSpeechAsk(false) }
          if (cancelled.current) return false
          if (choice === 'picked_another') {
            if (alive) nav('/v2', { replace: true })
            return false
          }
          usedAnyway.current = true
          if (alive) setIngesting(true)
          return true
        }

        // ── ASK BEFORE THE WAIT, NOT AFTER IT ──────────────────────────
        //
        // ⚠️ THE ORDER WAS BACKWARDS AND A CREATOR FELT IT. The readiness
        // questions are returned by the SERVER, and the server is not called
        // until the reference has been ingested — `ingestReference` plus a poll
        // of up to 60 x 1.2s. So the creator watched a two-minute progress bar,
        // was then asked two questions, and pressing the build button
        // started the bar again. The questions are about the creator's own
        // intent; not one of them needs the reference read.
        //
        // ⚖️ SO THEY ARE ASKED FIRST, FROM ONE CHEAP ROW. `listBrandVoices` is a
        // single indexed read — milliseconds against two minutes — and it
        // carries the brief and profile the verdict needs.
        //
        // ⚖️ THE SERVER GATE STAYS. This is a courtesy layer that saves the
        // wait; the refusal that protects the charge still lives beside
        // `spend_credits`, where no caller — an old client, a direct POST — can
        // route around it.
        // ⚠️ THE GATE NOW ASKS "IS ANYTHING STILL UNANSWERED", not "has
        // anything been answered". The old form skipped the whole pre-check the
        // moment a single answer existed, which was correct when every question
        // was a repair and wrong now that three of them are always asked.
        // ⚠️ NOT `INTENT_QUESTIONS` — see `intentQuestionsFor`. A build from
        // the creator's own idea has no original, so requiring an answer about
        // one held the build behind a question with no true answer.
        // ⚠️ THE DOOR SHE CHOSE, OR A PRODUCT SHE TAPPED — BOTH ARE STATED
        // FACTS, NEITHER IS INFERRED. `readEntryDoor` will not return 'product'
        // from text, so an absent door here means "she did not say" and the
        // generic goal sheet is the honest fallback rather than a guess at what
        // she is holding.
        //
        // ⚖️ HOISTED BECAUSE THE STANDING PREFILL BELOW HAS TO READ IT. It used
        // to live inline in this call, which is why that prefill could not tell
        // which question it was answering.
        // ⚖️ CREATE FLOW v5: RUN ON EVERY PASS. It asks nothing now, so the
        // old "skip once the intent chips are answered" gate would only skip
        // the goal prefill and the directions; the reads are cheap and cached.
        if (!askQuestions) {
          try {
            // ⚖️ THE LIBRARY IS READ ALONGSIDE THE VOICE, NOT AFTER IT. Both are
            // cheap indexed reads, and the relationship verdict below needs the
            // library's answer before it can decide whether to ask anything —
            // fetching it later, only once a question was already on screen,
            // would mean asking first and checking second.
            const [voices, libraryProducts, libraryBrands] = await Promise.all([
              listBrandVoices(),
              // A failed read falls back to "nothing on file" — the same
              // conservative default `assessReadiness` already treats a gap
              // as, never a reason to block this courtesy pre-check.
              loadProductEntities().catch(() => [] as ProductEntityRecord[]),
              // ⚖️ ONLY BRANDS SHE CONFIRMED CAN BE A VIDEO'S SUBJECT. A
              // suggestion she has not checked is not an answer (0224).
              loadBrands().then((b) => b.filter((x) => x.confirmed)).catch(() => [] as Brand[]),
            ])
            // Reused by the `offer` chip's product picker below, so a creator
            // who reaches that branch does not pay for the same fetch twice.
            if (products === null) setProducts(libraryProducts)
            const v = voices.find((x) => x.is_default) ?? voices[0] ?? null
            const vBrief = ((v as { pre_script_brief?: Record<string, unknown> } | null)
              ?.pre_script_brief ?? {}) as Record<string, unknown>
            const str = (x: unknown) => (typeof x === 'string' ? x : undefined)
            // ⚠️ RESOLVED BEFORE THE VERDICT, WHICH IS THE WHOLE FIX. The same
            // expression already existed ~160 lines below, feeding only the
            // decision of whether to ask the picker AGAIN. The answer was in
            // hand the entire time; nothing that needed it could see it.
            const chosen = pickedProduct(
              libraryProducts,
              productChoice(answersRef.current))
            // ⚖️ THE WHOLE BRAND AS THE SUBJECT. Picked as `brand:<id>` in the same
            // "Which one is this video about?" question. A brand is hers by
            // definition, so its relationship is OWN_PRODUCT, and her own
            // description of it is what the video may say about it.
            const pickedId = (productChoice(answersRef.current) ?? '')
            const chosenBrand = pickedId.startsWith(BRAND_CHOICE_PREFIX)
              ? libraryBrands.find((b) => `${BRAND_CHOICE_PREFIX}${b.id}` === pickedId) ?? null
              : null
            // ⚖️ ITEM 28: THE CTA ON RECORD FOR THIS PRODUCT. When it exists the
            // generic "what should viewers do" question is not asked; the card
            // shows the value that will be used, as an editable box.
            // ⚠️ §2.5 AT BRAND LEVEL: a brand has no CTA column, so a brand build
            // re-asked it. Her products under that brand answer it.
            const productCta = productCtaOnRecord(chosen as { knowledge?: unknown; offer?: unknown } | null)
              ?? (chosenBrand ? brandCtaOnRecord(chosenBrand.id, libraryProducts) : null)
            // ⚖️ CREATE FLOW v5 (owner, 2026-12-09): THIS PRE-CHECK ASKS
            // NOTHING. What it used to ask here (what the video is for, the
            // offer, which product) is chosen on the Create screen and rides the
            // request as `goal` and `selected_product_id`; every question a
            // creator sees now comes from the server (QE v2). What stays is what
            // needs no answer: the goal she already gave, the CTA on record, and
            // the directions for "Pick a direction".
            //
            // ⚠️ WRITTEN TO THE REF AS WELL AS THE FORM. The ref is what the
            // request reads, and with no card there is no button to copy one
            // into the other.
            const prefill = (field: string, value: string, auto = false): void => {
              answersRef.current[field] = value
              answer(field, value, auto)
            }
            const hasGoal = (): boolean => !!(answersRef.current.video_goal ?? '').trim()
            const standingGoal = defaultVideoGoalFromContentGoals(
              Array.isArray(vBrief.contentGoals) ? vBrief.contentGoals as string[] : null)
            // Her tap on the Create screen first; her standing goal only outside Product mode.
            if (state.objective && isProductSubject && !hasGoal()) prefill('video_goal', state.objective)
            if (state.goal && !isProductSubject && !hasGoal()) prefill('video_goal', state.goal, true)
            else if (standingGoal && !isProductSubject && !hasGoal()) prefill('video_goal', standingGoal, true)
            // ⚖️ ITEM 28: the CTA on record is USED, never asked.
            if (productCta && !(answersRef.current.cta ?? '').trim()) prefill('cta', productCta)
            const isIdea = !(state.reference_url || '').trim() && !isProductSubject && !state.idea_ready
            ideaQuestionText.current = {}
            const wantDirections = !twoStepRef.current && !directionChosen(key)
            let angles: Array<{ kind: string; label: string; gist: string }> = []
            if (isIdea && (wantDirections || !hasGoal())) {
              const ideaRead = await readIdeaOnce(key, state.reference_note || '')
              if (!alive) return
              // "Let Twin decide" on Create: the reading of her paragraph decides.
              const guess = ideaRead?.purpose ?? null
              ideaPurposeLabel.current = guess?.label ?? null
              const hers = pickedFor(state.reference_note || '')
              if (!hasGoal() && hers) prefill('video_goal', hers, true)
              else if (!hasGoal() && guess) prefill('video_goal', guess.value, true)
              angles = ideaRead?.angles ?? []
            } else if (!isIdea && wantDirections) {
              // Not an idea: the directions are read from the subject she brought
              // (the product or business she picked, the reference, her note) and
              // the goal, through the same one small read idea mode uses.
              const subjectName = chosenBrand ? `${chosenBrand.name} (the whole business)` : (chosen?.name ?? '').trim()
              const subject = [
                subjectName ? `A video about ${subjectName}.` : '',
                refUrl ? `Made in the style of this reference video: ${refUrl}` : '',
                (state.reference_note || '').trim(),
                (answersRef.current.video_goal || '').trim() ? `What it is for: ${(answersRef.current.video_goal || '').trim()}.` : '',
              ].filter(Boolean).join(' ').slice(0, 2000)
              if (subject.length >= 12) {
                const r = await readIdeaOnce(`angle:${subject}`, subject).catch(() => null)
                if (!alive) return
                angles = r?.angles ?? []
              }
            }
            // ── PICK A DIRECTION, ITS OWN SCREEN, BEFORE ANY SPEND ──────────
            // ⚖️ THE CARD SHOWS ONLY WHAT THE SERVER SENT, and nothing is
            // pre-selected. Fewer than two directions is no choice: the build
            // goes on without the screen and the server picks.
            if (wantDirections && angles.length >= 2) {
              setIdeaAngles(angles)
              setPickedAngle((p) => (angles.some((a) => a.kind === p) ? p : null))
              setDirectionLead('')
              setDirectionOpen(true)
              setActive(0)
              setIngesting(false)
              return
            }

            // ⚠️ THE PLAN, ONCE, AFTER THE QUESTIONS AND BEFORE THE SPEND. It
            // sits here rather than earlier because the angle is only settled
            // once the intent answers are in, and later would be after money.
            //
            // ⚖️ SKIPPED SILENTLY IN THREE CASES, AND ALL THREE ARE DELIBERATE:
            // the creator turned it off, this build key already showed it (a
            // reclaimed tab must not re-ask), or the knowledge read FAILED —
            // because a plan assembled from an outage would tell a creator
            // "I have nothing from you" about a store that is full.
            if (alive && !planShown(key)) {
              const items = await loadKnowledgeForPlan()
              if (!alive) return
              const facts = libraryFacts(libraryProducts, str(vBrief.offer))
              const nothingToSay = items !== null && planUseItems(items as never, state.reference_note || '', askAnswers.video_goal ?? answersRef.current.video_goal ?? null).length === 0
                && buildVideoPlan({ angle: null, knowledge: items, readyFacts: facts }).gaps.length === 0
              if (items && !nothingToSay) {
                markPlanShown(key)
                setPlan({
                  // ⚖️ THE SAME EXPRESSION THE READINESS CHECK CALLS "angle"
                  // twenty lines above. Two notions of what this video is
                  // would be two answers to the creator's question.
                  angle: state.reference_note || refUrl || str(vBrief.idea) || null,
                  knowledge: items,
                  // ⚖️ AND THE SAME `libraryFacts` THE SERVER MIRRORS. This is
                  // what makes "no confirmed facts" true of the actual script.
                  readyFacts: facts,
                  // ⚠️ `canShowProduct` IS DELIBERATELY NOT PASSED. The
                  // capability is not on `pre_script_brief` — it is written and
                  // read elsewhere — and passing a key that does not exist
                  // would assert "they cannot film it" from a lookup miss.
                  // Unanswered is not no, and a wrong gap is worse than none.
                })
                setActive(0)
                setIngesting(false)
                return
              }
            }
          } catch (e) {
            // ⚖️ A FAILED PRE-CHECK MUST NOT BLOCK A BUILD. The server asks the
            // same question authoritatively a moment later; losing the courtesy
            // is a slower path, not a broken one.
            console.warn('[build] readiness pre-check skipped', e)
          }
        }

        // An unreadable host never even reaches the worker. This used to sail
        // straight past into a paid build whose reference was decoration.
        if (refUrl && !willIngest) { halt('unsupported_host'); return }

        // ⚠️ A PLATFORM WE HAVE NEVER READ IS REFUSED BEFORE THE WAIT, NOT AFTER
        // IT. Measured on production 2026-09-12: Instagram is 60 of 60 attempts
        // failed, 0 transcripts ever, every one carrying the identical
        // `no audio url found` from the Apify actor. The outcome is certain from
        // the first second.
        //
        // ⚠️ WHAT SHE USED TO GET WAS `read_timed_out`, AFTER 72 SECONDS OF
        // POLLING — a sentence describing OUR session limit, for a read that was
        // never going to return. Wrong about the cause and expensive about the
        // manner: knowing the answer and making her wait for it anyway is the
        // part that cannot be defended.
        //
        // ⚖️ AND IT LIFTS ITSELF. `platformIsUnreadable` reads
        // `UNREADABLE_PLATFORMS`, which is a confession meant to shrink — the
        // moment the actor works, deleting that one entry restores Instagram
        // here and on the account card together.
        if (refUrl && platformIsUnreadable(platformFromUrl(refUrl))) {
          halt('platform_unreadable'); return
        }

        // ⚠️⚠️ THE CHECK THAT SHOULD HAVE BEEN HERE INSTEAD OF A PLATFORM BAN.
        // 109 of 160 Instagram reference attempts were `explore/tags/` browse
        // pages: no video on them, so the Actor's "no audio url found" was
        // right every time. Blocking the PLATFORM on that evidence refused 51
        // real posts — 22 of which read fine — to avoid 109 links that were
        // never videos.
        //
        // ⚖️ AND IT STILL STOPS BEFORE THE WAIT, which is the rule the halt
        // above exists for: knowing the answer and making her wait for it
        // anyway is the part that cannot be defended. The difference is that
        // this one tells her something she can act on.
        if (refUrl && !isSingleVideoUrl(refUrl)) {
          halt('not_a_single_video'); return
        }

        // A read this key already completed. Skipping it skips only the WAIT —
        // the transcript it returns was measured and accepted the first time.
        let transcript_id: string | undefined = willIngest ? recallTranscript(key) : undefined
        // null = we have a transcript, or there was no read to do.
        let unread: keyof typeof REFERENCE_UNREAD_TEXT | null = null
        if (willIngest && !transcript_id) {
          setIngesting(true)
          try {
            const { jobId, transcriptId } = await (earlyIngestRef.current ?? ingestReference(refUrl, platformFromUrl(refUrl) ?? undefined))
            transcript_id = transcriptId // cache hit → immediate
            if (!transcript_id) {
              // Starts as the timeout, because that is what an answer that
              // never comes IS. Each branch below that learns something more
              // specific overwrites it; reaching the end of the loop leaves it
              // true. Defaulting to `null` instead would make silence look
              // like success.
              unread = 'read_timed_out'
              // Poll on a tighter 1.2s cadence so a transcript that finishes early is
              // picked up promptly (was 2.5s → up to 2.5s wasted after it was ready).
              // ~72s ceiling preserved, then we proceed in pattern mode regardless.
              for (let i = 0; i < 60; i++) {
                await new Promise((r) => setTimeout(r, 1200))
                if (cancelled.current) return // explicit Cancel → stop, no spend
                const job = await getJob(jobId)
                if (!job) continue

                // ⚠️ THE EARLY ANSWER ARRIVES BEFORE THE TRANSCRIPT, ON PURPOSE.
                // The worker publishes it on the way past, so this fires while
                // the job is still running — which is the entire point. Asking
                // after `done` would be an apology, not a warning.
                //
                // ⚖️ `unsure` FALLS THROUGH SILENTLY. warningForPickedVideo
                // returns null for anything but does_not_fit, so a check that
                // failed, timed out or simply could not tell costs the creator
                // nothing and says nothing. A broken check must never become an
                // obstacle.
                const early = job.result?.early_look
                if (early && !gateAsked.current) {
                  gateAsked.current = true
                  const decision = judgeFit(early)
                  const warn = warningForPickedVideo(decision)
                  if (warn) {
                    gateCtx.current = {
                      jobId,
                      reason: decision.reason,
                      framesLookedAt: early.framesLookedAt ?? null,
                    }
                    const choice = await new Promise<'used_anyway' | 'picked_another'>((resolve) => {
                      gateResolve.current = resolve
                      if (alive) { setGateWarn(warn); setIngesting(false) }
                    })
                    if (cancelled.current) return // Cancel during the question → no spend
                    if (choice === 'picked_another') {
                      // ⚠️ NO SPEND, AND STRAIGHT BACK TO THE COMPOSER. They took
                      // the advice; the useful next screen is the one with the
                      // link box on it, not a progress bar they must abandon.
                      if (alive) nav('/v2', { replace: true })
                      return
                    }
                    if (alive) setIngesting(true)
                  }
                }
                if (job.status === 'done' && job.result?.transcript_id) {
                  // REJECT AN UNUSABLE REFERENCE BEFORE IT POISONS THE SCRIPT.
                  // §5: "a bad reference link — 12 minutes, no speech, a
                  // slideshow, a song. Currently goes straight in and produces
                  // confident nonsense." The nonsense is confident precisely
                  // because nothing said the input was unusable.
                  //
                  // Withholding the transcript id is the WHOLE mechanism —
                  // `generate-blueprint` already builds from the reference plus
                  // the creator's DNA when no transcript arrives, which is the
                  // same pattern mode a failed read has always fallen back to.
                  // So this adds a reason, not a new code path.
                  //
                  // An UNKNOWN verdict proceeds. A reference we could not
                  // measure is one we have no opinion about, and discarding the
                  // creator's own choice on no evidence is the same overreach in
                  // the other direction.
                  // ⚖️ ITEM 24: ONE CLASSIFIER, SHARED WITH THE FAILED-JOB BRANCH
                  // below, so the same video gets the same class, the same
                  // sentence and the same override on every attempt.
                  const read = classifyReferenceRead({
                    status: job.status, error: job.error ?? null,
                    transcriptId: job.result.transcript_id,
                    durationSec: job.result.duration_sec ?? null,
                    words: job.result.words ?? null,
                  })
                  if (read.cls === 'low_speech') {
                    if (!(await lowSpeechUsedAnyway())) return
                    transcript_id = job.result.transcript_id
                    unread = null
                  } else if (read.cls === 'usable'
                    || (read.cls === 'too_long' && !tooLongMatters(answersRef.current.reference_use))) {
                    // ⚖️ MAYA #11–#12: length is judged against the option
                    // she chose. Opening-only builds take any length; pacing and
                    // stay-close warn (with an override) when far off her target.
                    const fit = referenceLengthFit(job.result.duration_sec ?? null,
                      state.target_seconds ?? null, answersRef.current.reference_use)
                    if (fit && !(await lowSpeechUsedAnyway(fit))) return
                    transcript_id = job.result.transcript_id
                    unread = null // read, measured, and fit to follow
                  } else {
                    // STOP. DO NOT SPEND.
                    //
                    // This used to record the reason and carry on into a
                    // pattern-mode build, on the theory that a less-tailored
                    // script beats "We hit a snag". That theory charges a remix
                    // for a video the creator did not ask for: they pasted a
                    // reference precisely so the script would follow it, and we
                    // announced at 94% that we had ignored it — after the money
                    // was gone.
                    //
                    // A creator who wants a build from their own style alone can
                    // have one for free: leave the reference out. What they must
                    // never get is a bill for us silently substituting that.
                    if (alive) {
                      setUnusableRef(read.message ?? REFERENCE_REASON_TEXT.duration_unknown)
                      setActive(0)
                    }
                    return
                  }
                  break
                }
                // A job that finished WITHOUT a transcript is a different fact
                // from one that failed, and from one still running. Naming it
                // stops all three collapsing into "taking too long".
                // ⚠️ CHECKED BEFORE THE STATUS, AND WHILE THE JOB IS STILL
                // `queued`. A job retrying against an exhausted DAILY quota
                // never reaches `failed` inside this 72s window, so it used to
                // fall out of the loop as `read_timed_out` — telling the
                // creator their video was slow when nothing about their video
                // was involved. The error text is on the row from the first
                // attempt, which is what makes it answerable in time.
                if (isReadCapacityExhausted(job.error)) { unread = 'read_unavailable'; break }
                // ⚖️ ITEM 24: a reader that said "no speech / no captions /
                // empty transcript" is LOW SPEECH, not "private or deleted".
                if ((job.status === 'failed' || job.status === 'done')
                  && classifyReferenceRead({ status: job.status, error: job.error ?? null }).cls === 'low_speech') {
                  if (!(await lowSpeechUsedAnyway())) return
                  unread = null
                  break
                }
                if (job.status === 'done') { unread = 'read_empty'; break }
                if (job.status === 'failed') { unread = 'read_failed'; break }
              }
            }
          } catch (e) {
            // Ingest itself errored. Logged, then refused — this is exactly the
            // case that used to become a silent pattern-mode charge.
            console.warn('[build] reference read failed; refusing to spend', e)
            unread = 'read_failed'
          } finally {
            setIngesting(false)
          }
        }

        if (cancelled.current) return // Cancel pressed during the read → no spend
        if (unread) { halt(unread); return }
        if (transcript_id) rememberTranscript(key, transcript_id)
        startPacing()
        // ⚖️ SPLIT AT THE POINT OF SEND, from one stored map. Two maps in
        // sessionStorage would be two things a reclaimed tab could restore out
        // of step with each other.
        const intentAnswers: Record<string, string> = {}
        const readinessAnswers: Record<string, string> = {}
        // ⚠️ THE PRODUCT CHOICE IS NEITHER. It is not a creator-stable fact to
        // persist to the brief, and not one of the three intent enums — it is
        // one video's answer to "which of yours is this about", and it rides
        // its own field so neither bucket has to grow a special case.
        // ⚠️ AND THE COMMERCIAL GATE IS APPLIED HERE, NOT ONLY WHERE THE
        // QUESTION IS ASKED. A choice can arrive from the Product Library's
        // "Make a video about this" OR from the studio's product door without
        // the picker ever rendering, so a seeded id would otherwise reach the
        // writer on a video that may not carry a product at all — the CTA bug
        // in a different costume. `selectProduct` already orders those
        // branches; asking it is cheaper than restating them.
        //
        // ⚖️ BOTH SOURCES, IN PRECEDENCE ORDER. An answer given ON this screen
        // outranks the one carried into it: if the picker did render and they
        // chose again, the later choice is the one they made last.
        const seeded = (productChoice(answersRef.current) ?? '').trim()
        const decided = selectProduct({
          ownedProductIds: seeded === '' ? [] : [seeded],
          chosenId: seeded,
          mayUseAProduct: showsCommercialBlock(compileVideoIntent({
            goal: asOneOf(VIDEO_GOALS, answersRef.current.video_goal),
            focus: asOneOf(CONTENT_FOCUS, answersRef.current.content_focus),
            outcome: asOneOf(VIEWER_OUTCOMES, answersRef.current.viewer_outcome),
          }), { isProductSubject }),
        })
        const chosenProductId = decided.kind === 'chosen' || decided.kind === 'auto'
          ? decided.productId
          // ⚖️ A DECLINE STILL TRAVELS, AND ITS REASON HAS CHANGED. This used
          // to read "an absence would let the oldest-first stopgap answer for
          // them"; that stopgap is deleted, so an absence and a decline now
          // reach the same place. It is still sent because the two are different
          // ANSWERS — "I considered it and this video is about none of them" is
          // a decision worth recording, and the day anything downstream wants to
          // tell them apart, the sentinel is already there.
          : seeded === NO_PRODUCT_CHOICE ? NO_PRODUCT_CHOICE : ''
        // ⚠️⚠️ A SEPARATE FIELD, NOT A FLAG ON THE SAME ONE, AND THAT IS THE
        // SAFETY PROPERTY. Every existing reader of `selected_product_id`
        // treats its value as the product this video is ABOUT — claim
        // entitlement, substance, the CTA. If a mention travelled under that
        // name, every one of those readers would have to learn a new
        // distinction on the same day or silently promote a mention to a
        // subject. Under its own name they cannot see it at all, which is the
        // correct default for a permission this narrow.
        const mentionedProductId = decided.kind === 'mention' ? decided.productId : ''
        // The idea card's product rides as a mention too — only when nothing
        // was chosen as the subject, so it can never compete with one.
        const ideaPick = decided.kind !== 'chosen' && decided.kind !== 'auto' ? (ideaProduct ?? state.idea_product_id ?? '') : ''
        // ⚖️ THE WHOLE BUSINESS (round 2, 2.2) is a subject, not a mention: it
        // rides `selected_product_id` as `brand:<id>`, exactly as Product Mode's.
        const ideaBrandPick = ideaPick.startsWith(BRAND_CHOICE_PREFIX) ? ideaPick : ''
        const ideaMentionId = ideaBrandPick ? '' : ideaPick
        for (const [k, v] of Object.entries(answersRef.current)) {
          if (k === PRODUCT_CHOICE_FIELD) continue
          // Follow-up answers ride her note (below), never the brief.
          if (k.startsWith(FOLLOWUP_PREFIX)) continue
          if (INTENT_FIELDS.has(k)) intentAnswers[k] = v
          else readinessAnswers[k] = v
        }
        // ⚖️ ABSENT WHEN SHE WAS NEVER ASKED, OR KEPT BOTH. "All of it" is a
        // real answer meaning the video is about both, so it adds no directive
        // rather than a line saying she chose nothing.
        const chosenFocus = (answersRef.current[IDEA_FOCUS_FIELD] ?? '').trim()
        // The clicked idea card's type and hook lead her note.
        const ideaFocusLine = ideaCardLines(state.idea_mode, state.idea_hook) + (chosenFocus === '' || chosenFocus === IDEA_FOCUS_ALL
          ? ''
          : `This video is about: ${chosenFocus}.\n\n`)
        // ⚠️ MAYA #27: give the shot analysis (a separate job) a bounded
        // moment to land, so the writer reads the reference's real framing and
        // camera work instead of her brand defaults. Never blocks for long.
        if (refUrl && transcript_id) await waitForVisualProfile(refUrl).catch(() => null)
        const gen = await generateBlueprint({
          mentioned_product_id: mentionedProductId || ideaMentionId || undefined,
          reference_url: refUrl,
          // ⚠️ HER CHOICE RIDES HER OWN PARAGRAPH, AND THE PARAGRAPH SURVIVES
          // WHOLE. Narrowing `reference_note` to the chosen half would throw
          // away material she typed — the defect Issue 3 was about — so the
          // answer arrives as a line ABOVE everything she wrote, and the writer
          // reads the same field it always has. No new request field, and
          // nothing persisted to a profile: this is a fact about THIS video.
          reference_note: ideaFocusLine + ideaReadLines(answersRef.current, ideaQuestionText.current) + ideaLines(answersRef.current) + followUpLines(answersRef.current, { isProductSubject }) + (state.reference_note || ''),
          fidelity: state.fidelity ?? 'balanced',
          tone: state.tone,
          target_seconds: state.target_seconds,
          // ⚠️ THE THREE INTENT ANSWERS RIDE THE REQUEST, NOT `readiness_answers`.
          // Readiness answers are creator-stable facts that get persisted to the
          // brief so they are never asked twice; these are per-VIDEO and must
          // not be written to a profile — the next video gets its own answers.
          // `state.goal` is gone with the Advanced Settings picker.
          // ⚖️ NARROWED THROUGH THE ENUMS RATHER THAN CAST. A cast would let a
          // stale sessionStorage value from an older build reach the request as
          // a goal that no longer exists.
          goal: asOneOf(VIDEO_GOALS, intentAnswers.video_goal),
          focus: asOneOf(CONTENT_FOCUS, intentAnswers.content_focus),
          outcome: asOneOf(VIEWER_OUTCOMES, intentAnswers.viewer_outcome),
          // ⚖️ THE ONE ANSWER ABOUT THE REFERENCE RATHER THAN THE CREATOR.
          // Narrowed through the enum like the other three, so a stale value
          // from an older build cannot reach the request as a setting that no
          // longer exists.
          reference_use: asOneOf(REFERENCE_USE, intentAnswers.reference_use),
          // ⚠️ THE DOOR TRAVELLED THIS FAR AND STOPPED. It has ridden the nav
          // state since the studio named the four doors, and this screen already
          // reads it (`isProductSubject`) — but it was never sent, so the outcome
          // row could not be grouped by the one thing that decides what kind of
          // build it was. Sent only when she said; an absent door reaches the
          // server as absent and is stored as null, never as a default.
          ...(state.door ? { door: state.door } : {}),
          // The angle she picked on "Pick a direction", with what she was
          // offered (her pick over the first becomes a lesson). In the two-step
          // order the first request goes without one and says so.
          ...angleRequestFields({ twoStep: twoStepRef.current, angles: ideaAngles, picked: pickedAngle, declined: angleDeclinedRef.current }),
          ...(Object.keys(readinessAnswers).length ? { readiness_answers: readinessAnswers } : {}),
          ...(skipQuestionsRef.current ? { skip_questions: true } : {}),
          ...echoFields(askedSoFarRef.current),
                    // Same intent → same key → the server returns the build it already
          // made instead of charging for it twice (0119).
          idempotency_key: key,
          ...(state.regenerate ? { regenerate: true } : {}),
          ...(excludedKnowledge.size > 0 ? { exclude_knowledge_ids: [...excludedKnowledge] } : {}),
          ...((ids) => (ids ? { use_knowledge_ids: ids } : {}))(usedKnowledgeIds ?? idsAtWrite.current),
          ...((ids) => (ids?.length ? { excluded_by_her_ids: ids } : {}))(excludedByHer ?? herExclusionsAtWrite.current),
          ...((ids) => (ids?.length ? { on_by_her_ids: ids } : {}))(onByHer),
          ...(transcript_id ? { transcript_id } : {}),
          // ⚖️ ONLY WHEN THEY ANSWERED. An absent field means "not asked or not
          // answered" and leaves the server's stopgap exactly as it was;
          // sending '' would be a claim that they chose nothing.
          ...(chosenProductId ? { selected_product_id: chosenProductId } : ideaBrandPick ? { selected_product_id: ideaBrandPick } : {}),
        })
        // ── KEEP WHAT THEY TYPED, NOT JUST SPEND IT ───────────────────────
        //
        // ⚠️⚠️ EVERY SENTENCE IN THESE BOXES USED TO REACH ONE SCRIPT AND THEN
        // EXIST NOWHERE. `creator_knowledge` has three writers — the scan, the
        // asked-questions card, the beat-ask — and none of them is this screen.
        // Measured by the owner across three generations: the strength counter
        // read "2 real stories and 1 number" before the session and after it,
        // having been handed four idea paragraphs and several product answers
        // in between.
        //
        // ⚠️ AND A FROZEN POOL IS WHAT FORCES A BAD MATCH. With two stories
        // stored, a Daisy Candle script needing a second one reused the
        // peony-wedding order and welded it to a claim about ambient burn. This
        // is the supply side of that failure.
        //
        // ⚖️ FIRE-AND-FORGET, AFTER THE SCRIPT EXISTS, AND REFUSING BY DEFAULT.
        // `typedMaterialToKnowledge` stores only what reads as something that
        // happened to them — an instruction like "make the hook punchier" is
        // about ONE video and would read back later as a fact about the
        // creator. A failure here costs the row and nothing else.
        void storeTypedMaterial(state.reference_note, {
          generationId: gen.id, field: 'idea', voiceId: gen.brand_voice_id ?? null,
        })
        for (const [field, value] of Object.entries(readinessAnswers)) {
          void storeTypedMaterial(value, {
            generationId: gen.id, field, voiceId: gen.brand_voice_id ?? null,
          })
        }

        // A recreation was just spent — refresh so the remixes-left counter is
        // accurate everywhere (AppShell / Dashboard / Settings), not one behind.
        void refreshProfile()
        // ⚖️ THE ENDING IS THEIRS OR THERE ISN'T ONE. Read here because this is
        // the build that gets PERSISTED — the timeline every later screen loads.
        // A failed read yields an empty list, which produces the honest
        // "ends without an ask" state rather than a default sentence.
        const ownCtas = await readCreatorCtas()
        const timeline = buildRecordingScript({
          generationId: gen.id,
          blueprint: gen.blueprint,
          selectedHook: gen.selected_hook,
          platform: gen.blueprint?.reference_read?.platform,
          creatorCtas: ownCtas,
        })
        await saveRecordingScript(timeline)
        // QE v2 / 3.E-1: remember the writer path for this account; the build is done, so its count is cleared.
        rememberFinalWriter(profile?.id, readFinalWriter(gen))
        rememberAskedSoFar(key, null)
        if (ticker) clearInterval(ticker)
        // The blueprint is saved server-side regardless of navigation, so it's
        // already in the Library. Only route the user there if they're still here.
        if (alive) { setActive(STEPS.length); nav(`/result/${gen.id}`, { replace: true }) }
      } catch (e) {
        if (ticker) clearInterval(ticker)
        if (!alive) return
        // ── THE SERVER MAY HAVE FINISHED THE THING THIS REQUEST LOST ─────
        //
        // ⚠️ REPORTED AS "it stopped at 40%", AND THE DATABASE AGREES. Every
        // script_attempt on this project has settled `succeeded` — including
        // one that produced a generation while the creator watched a bar sit
        // still. The build is ONE long request, ~50-70 seconds; a backgrounded
        // tab, a sleeping phone or a dropped connection kills the socket, and
        // the work carries on server-side to completion. The creator is charged
        // for a script they are never shown.
        //
        // ⚖️ THE LOOKUP ALREADY EXISTED AND RAN IN ONLY ONE PLACE — on mount,
        // before building. That covers a reload and nothing else. It never ran
        // for the case it was written for, because a creator whose bar froze
        // stays on the page rather than reloading it.
        //
        // ⚖️ IDEMPOTENCY IS WHAT MAKES THIS SAFE. `key` is the same value the
        // server keyed the charge on, so this can only ever find the build this
        // request paid for.
        try {
          const rescued = await findGenerationByKey(key)
          if (rescued) {
            if (alive) { setActive(STEPS.length); setPct(100); nav(`/result/${rescued.id}`, { replace: true }) }
            return
          }
        } catch (lookupErr) {
          console.warn('[build] post-failure lookup failed', lookupErr)
        }
        // The server's own hard stop. Reached only when this screen's checks
        // did not fire first — a client older than the server, or a read that
        // looked fine here and produced nothing there. It is a refusal, not a
        // failure, and nothing was charged, so it must not wear "We hit a
        // snag": that copy sends the creator to retry the thing that will
        // refuse again.
        if ((e as { code?: string } | null)?.code === REFERENCE_UNREAD_CODE) {
          setUnusableRef(e instanceof Error ? e.message : REFERENCE_UNREAD_TEXT.read_failed)
          setActive(0)
          return
        }
        // ⚠️ A COMPLIANCE REFUSAL, AND THE REMIX WAS PUT BACK. The script named
        // a product the creator is paid to feature and never said so; the edge
        // refused it and refunded. It is not a snag — "try again" is exactly
        // right here, and the next attempt carries the obligation as a hard
        // instruction.
        //
        // ⚖️ THE WORDS COME FROM THE SHARED MODULE, not from the server's
        // message. Two texts for one rule drift, and the one a creator reads
        // should live where the rule lives — the server's sentence stays as the
        // fallback for callers that are not this screen.
        if ((e as { code?: string } | null)?.code === 'DISCLOSURE_MISSING') {
          const named = chosenProductName()
          setUnusableRef(named === null && e instanceof Error
            ? e.message
            : disclosureRefusalMessage(named))
          setActive(0)
          return
        }
        // ── CREATE FLOW v5, TWO-STEP: THE ANSWERS ARE IN, PICK A DIRECTION ──
        // Not a failure and not a charge. The server sends the directions now
        // (design-handoff/specs/create-flow-v5-two-step.md); her pick is sent
        // back on the same request with everything else it already carried.
        const pick = readPickAngle((e as { body?: unknown }).body)
        if (pick) {
          twoStepRef.current = true
          rememberTwoStep(profile?.id, true)
          if (pick.angles.length === 0) {
            // Nothing to choose between: write now, without a direction.
            angleDeclinedRef.current = true
            started.current = false
            setRetryNonce((n) => n + 1)
            return
          }
          setIdeaAngles(pick.angles)
          setPickedAngle(null)
          setDirectionLead(pick.lead)
          setDirectionOpen(true)
          setActive(0)
          return
        }
        // Facts-only (test accounts): too little of her material and nothing
        // left to ask. Not a failure, not a charge: show the next steps.
        if ((e as { code?: string } | null)?.code === NEEDS_STORY_CODE) {
          // QE v2 (docs/notes/qe-v2-contract.md): one reader for every
          // NEEDS_STORY body. A body from an older client path (no raw body)
          // is rebuilt from the fields api.ts already copied.
          const raw = (e as { body?: Record<string, unknown> }).body ?? {
            error: e instanceof Error ? e.message : '', questions: (e as { questions?: unknown }).questions,
            next_steps: (e as { nextSteps?: unknown }).nextSteps, can_skip: (e as { canSkip?: unknown }).canSkip,
          }
          rememberFinalWriter(profile?.id, readFinalWriter(raw))
          // The switch for the screen order: only the server's own word moves it.
          rememberTwoStep(profile?.id, readTwoStepSignal(raw))
          const needs = readNeedsStory(raw)
          // compare-3 / Phase 2: the question step before the script, 1-3
          // questions, with the server's skip button. Its count is kept and
          // sent back so the cap of 3 holds.
          if (needs.view === 'questions' && needs.canSkip) {
            if (needs.askedSoFar !== null) { askedSoFarRef.current = needs.askedSoFar; rememberAskedSoFar(key, needs.askedSoFar) }
            setSkipLabel(needs.skipLabel)
            setQeLead(needs.lead)
            qeRenderedRef.current = false
            setCanSkipAsk(true); rememberAsk(key, needs.questions); setAskQuestions(needs.questions); setActive(0); return
          }
          // NEVER A MESSAGE-ONLY DEAD END: what is missing, the steps sent, and
          // a box to answer in place (rendered on the stop screen).
          if (needs.view === 'message') {
            setStopAnswers({})
            setThinStop({ message: needs.message, steps: needs.steps, missing: needs.missing, retryAsks: needs.retryAsks, retryQuestions: needs.retryQuestions })
            setActive(0)
            return
          }
        }
        // Also not a failure and not a charge, and NOT answerable here.
        if ((e as { code?: string } | null)?.code === SELL_WITHOUT_TARGET_CODE) {
          setContradiction({
            message: e instanceof Error ? e.message : 'This video is set to sell, but there is nothing to sell.',
            remedies: (e as { remedies?: string[] }).remedies ?? [],
          })
          setActive(0)
          return
        }
        // Not a failure and not a charge — the build is waiting on the creator.
        if ((e as { code?: string } | null)?.code === READINESS_INCOMPLETE_CODE) {
          // ⚠️ THE SERVER CAN STILL SEND THIS (generate-blueprint, after the
          // facts-only stand-down: audience, CTA, offer). It renders on the one
          // question screen, with "Write it" and "Start over", so it can never
          // strand her; nothing on it blocks the button but a chip left empty.
          const qs = (e as { questions?: ReadinessQuestion[] }).questions ?? []
          if (qs.length) { setQeLead(e instanceof Error ? e.message : ''); setCanSkipAsk(false); rememberAsk(key, qs.slice(0, 3)); setAskQuestions(qs.slice(0, 3)); setActive(0); return }
          // A code with no questions is a server we do not understand. Falling
          // through to the generic error beats rendering an empty form.
        }
        // ⚠⚠ OUT OF REMIXES IS A DECISION, NOT A LOST ANSWER, AND IT MUST NOT
        // REACH THE RESCUE. Reported live 2026-09-13: a creator with none left
        // saw "Checking whether your script finished — the connection dropped",
        // waited out the poll, and was told neither the true thing nor the one
        // thing she could do about it. Nothing was charged and no generation is
        // coming, so waiting only stalls somebody who needs to act — exactly the
        // reason the three refusals above sit here rather than below.
        //
        // ⚖️ THE SERVER'S OWN SENTENCE IS SHOWN, NOT A SECOND ONE WRITTEN HERE.
        // It is the only copy that knows what earning routes are actually live,
        // and a screen that invents its own would drift from it silently.
        if ((e as { code?: string } | null)?.code === OUT_OF_REMIXES_CODE) {
          setOutOfRemixes(e instanceof Error && e.message
            ? e.message
            : "You're out of remixes.")
          setActive(0)
          return
        }

        // ⚠️ THE SERVER ALREADY ANSWERED: it failed, refunded and said so. There
        // is no script to rescue, so say it now instead of polling for ninety
        // seconds under "the connection dropped".
        if ((e as { code?: string } | null)?.code === GENERATION_FAILED_CODE) {
          setRescuing(false)
          setError(e instanceof Error && e.message ? e.message : 'Generation failed. Your credits were not charged.')
          return
        }

        // ── ASKING ONCE, AT THE WORST POSSIBLE MOMENT ────────────────────
        //
        // ⚠️ MEASURED 2026-09-02, AND THIS IS THE RACE. The single lookup above
        // fires the INSTANT the request died — which is exactly when the server
        // is most likely to still be finishing. Real numbers from production:
        // charged 13:55:33, generation row written 13:58:08. A fetch that died
        // around 13:57:50 got its one lookup at 13:57:51, EIGHTEEN SECONDS
        // before the script existed, found nothing, and showed "We hit a snag".
        // The row landed moments later and nothing looked again.
        //
        // ⚠️ THE CREATOR WAS CHARGED, TOLD IT FAILED, AND THE SCRIPT WAS SITTING
        // IN THEIR LIBRARY. That is the worst of the three possible outcomes:
        // worse than a clean failure with a refund, and worse than a slow
        // success, because they have no reason to go looking for the thing they
        // were just told does not exist.
        //
        // ⚖️ SO KEEP ASKING BEFORE DECLARING FAILURE. Placed BELOW the coded
        // refusals on purpose: REFERENCE_UNREAD, SELL_WITHOUT_TARGET and
        // READINESS_INCOMPLETE are decisions, not lost answers — no generation
        // is coming for them and waiting would only stall a creator who needs to
        // act. This waits only on the genuinely-unknown failure.
        if (alive) setRescuing(true)
        for (let i = 0; i < RESCUE_ATTEMPTS; i++) {
          await new Promise((r) => setTimeout(r, RECOVERY_POLL_MS))
          if (!alive) return
          try {
            const late = await findGenerationByKey(key)
            if (late) {
              if (alive) { setActive(STEPS.length); setPct(100); nav(`/result/${late.id}`, { replace: true }) }
              return
            }
          } catch (lookupErr) {
            // A failed read is not evidence the build failed. Keep asking.
            console.warn('[build] late lookup failed', lookupErr)
          }
        }
        // ⚠️ NEVER THE LIBRARY'S OWN WORDS. `e.message` here was
        // "Edge Function returned a non-2xx status code" on a real creator's
        // screen — supabase-js's FunctionsHttpError, printed verbatim. The
        // original still reaches the console for whoever is debugging; the
        // creator gets a sentence written for them.
        console.warn('[build] failed', e)
        setRescuing(false)
        // ⚠️ NO PROMISE WE CANNOT KEEP (owner, 2026-09-28). The build is one
        // synchronous edge call, not a durable job, so after a lost answer we
        // genuinely do not know. Say that; never promise the Library.
        // A sentence the server wrote for her still shows; anything else is unknown.
        const said = creatorFacingMessage(e)
        setError(said === GENERIC_BUILD_FAILURE ? BUILD_UNSURE : said)
      }
    })()

    // Unmount (in-app nav): the build keeps running so it lands in the Library —
    // we only stop the visual ticker. Explicit Cancel is what actually aborts it.
    return () => { alive = false; if (ticker) clearInterval(ticker) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce])

  // ── A HIDDEN TAB MUST NOT COST A SCRIPT ───────────────────────────────
  //
  // ⚠️ REPORTED TWICE, AS TWO SYMPTOMS OF ONE THING: "it stopped at 40%", and
  // "when I go to another tab it does not carry on in the background". Both are
  // the same request. The build is a single ~50-70 second fetch that the browser
  // is free to throttle or drop when the tab is not visible, and when the socket
  // dies quietly nothing rejects — so the catch above never runs and the bar
  // simply stops where the pacing ticker left it.
  //
  // ⚖️ THE WORK NEVER STOPPED. `generate-blueprint` runs server-side to
  // completion and settles its own charge, which is why every script_attempt in
  // production reads `succeeded`. What was lost is only the answer, and the
  // answer is addressable by the same idempotency key the charge used.
  //
  // ⚖️ SO COMING BACK IS THE TRIGGER. On every return to the tab, while this
  // screen still believes it is building, ask whether the build already exists.
  // It is one indexed read on a user gesture, it cannot double-charge, and a
  // failure leaves the screen exactly as it was.
  //
  // ⚠️ A ONE-SHOT LOOKUP ON THE GESTURE WAS NOT ENOUGH, AND THE GAP IS THE
  // COMMON CASE. Returning to the tab fires this once. If the build is still
  // in flight at that instant the lookup finds nothing, and when it finishes
  // ten seconds later NOTHING NOTICES — the screen sits at its frozen
  // percentage until the creator switches tabs again to re-trigger the very
  // handler meant to rescue them. Reported from production: "when I minimize
  // the tab it gets stuck without moving forward".
  //
  // ⚠️ AND THE BAR FREEZING IS NOT THE BUG, IT IS THE SYMPTOM. Both intervals
  // on this screen are cosmetic — the progress climb and the step ticker.
  // Browsers throttle background timers, so the animation stalls while the real
  // work, a single long `await` on generate-blueprint, continues server-side.
  // What actually strands the creator is the fetch itself being dropped when a
  // mobile browser reclaims a background tab: the promise never settles, and no
  // amount of returning to the tab settles it.
  //
  // ⚖️ SO RECOVERY IS A POLL WHILE VISIBLE, NOT A SINGLE SHOT. It costs one
  // indexed read on `idempotency_key` every few seconds, only while this screen
  // still believes it is building, and it cannot double-charge because it only
  // ever reads. It covers both cases at once: the fetch that died in the
  // background, and the fetch that is still running fine.
  useEffect(() => {
    // Nothing to recover once the screen has settled into an outcome.
    if (error || unusableRef || contradiction || askQuestions) return
    const key = buildKey(state)
    let timer: ReturnType<typeof setTimeout> | null = null
    let stopped = false
    let attempts = 0

    const stop = () => { stopped = true; if (timer) { clearTimeout(timer); timer = null } }

    const look = () => {
      if (stopped || document.visibilityState !== 'visible') return
      // ⚖️ BOUNDED. A screen left open for an hour must not read forever; the
      // cap is far beyond any real build and simply stops the loop rather than
      // showing an error, because the work may genuinely still be running.
      if (attempts >= RECOVERY_MAX_ATTEMPTS) return
      attempts += 1
      void findGenerationByKey(key)
        .then((done) => {
          if (stopped) return
          if (done) {
            stop()
            setActive(STEPS.length); setPct(100)
            nav(`/result/${done.id}`, { replace: true })
            return
          }
          timer = setTimeout(look, RECOVERY_POLL_MS)
        })
        .catch((e) => {
          if (stopped) return
          console.warn('[build] recovery lookup failed', e)
          // A failed read is not evidence the build failed — keep looking.
          timer = setTimeout(look, RECOVERY_POLL_MS)
        })
    }

    const onVisible = () => {
      if (document.visibilityState !== 'visible') { if (timer) { clearTimeout(timer); timer = null } ; return }
      // ⚖️ RE-ARM ON EVERY RETURN. Attempts reset so a creator who steps away
      // repeatedly is never quietly out of budget.
      attempts = 0
      if (!timer) look()
    }

    document.addEventListener('visibilitychange', onVisible)
    // Start immediately when the screen is already in front of them: a dropped
    // fetch does not wait for a tab switch to strand someone.
    if (document.visibilityState === 'visible') look()
    return () => { stop(); document.removeEventListener('visibilitychange', onVisible) }
  }, [state, error, unusableRef, contradiction, askQuestions, nav])

  // ⚠️ THE ROW IS WRITTEN BEFORE THE FLOW RESUMES, and the buttons are disabled
  // while it is in flight. Two rows from one decision would corrupt the only
  // evidence that says whether this gate is any good.
  //
  // ⚖️ BUT A FAILED WRITE NEVER TRAPS THE CREATOR. recordTalkingHeadChoice
  // swallows its own errors, so the resolve below always runs.
  const answerGate = async (choice: 'used_anyway' | 'picked_another') => {
    if (gateBusy) return
    setGateBusy(true)
    const ctx = gateCtx.current
    if (ctx) {
      await recordTalkingHeadChoice({
        jobId: ctx.jobId,
        // does_not_fit is the only verdict that produces a card, and its three
        // reasons are exactly the values the table accepts.
        reason: ctx.reason as 'ANIMATED' | 'NOBODY_ON_CAMERA' | 'NOBODY_TALKING_TO_CAMERA',
        framesLookedAt: ctx.framesLookedAt,
        choice,
      })
    }
    setGateBusy(false)
    setGateWarn(null)
    if (choice === 'used_anyway') usedAnyway.current = true
    const resolve = gateResolve.current
    gateResolve.current = null
    resolve?.(choice)
  }

  const echo = state.reference_url ? 'From your reference link' : 'From your idea'
  // ⚖️ HER PICK, SHOWN BACK TO HER. This used to read the goal default and go
  // deliberately silent on any build with a reference, because the length came
  // from the reference's measured duration and that is not known on this screen.
  //
  // ⚠️ THAT REASON IS GONE, NOT WORKED AROUND. Owner's ruling, 2026-09-09: the
  // reference does not decide the length, her pick does — and her pick arrived
  // in nav state before this screen mounted. So the number is knowable on every
  // build, including a reference build, and `resolveTarget` is the same ladder
  // the server walks.
  const targetSec = targetSeconds({ pickedSeconds: state.target_seconds })
  const shownPct = Math.round(pct)
  // Only a supported host is actually watched/transcribed; a described idea or an
  // unsupported link is used as a guide (pattern mode). Keep the first step honest so
  // it never claims to "watch" something it can't read.
  const willRead = !!state.reference_url && isSupportedRef(state.reference_url)
  const stepLabel = (i: number, base: string) =>
    i !== 0 ? base : willRead ? 'Watching your reference' : state.reference_url ? 'Using your reference as a guide' : 'Reading your idea (a short screen follows)'
  // A voice-not-ready failure has a specific fix (set up your brand voice), not just
  // "try a different reference".
  const isVoiceIssue = /voice/i.test(error ?? '')

  // ── THE CARD IS TWO BLOCKS, AND THEY ARE NOT THE SAME KIND OF THING ───────
  //
  // ⚖️ THE DECISIONS ARE ASKED OF EVERY VIDEO; THE COMMERCIAL BLOCK IS ASKED OF
  // ALMOST NONE. Stacking them into one undifferentiated list made a card that
  // is normally three taps look like a form, because the two free-text boxes
  // below the chips read as more work rather than as a different subject that
  // only appears when Twin already believes there is an offer to talk about.
  //
  // ⚠️ THE SPLIT IS ON `isChip`, WHICH IS THE EXISTING DISTINCTION AND NOT A NEW
  // ONE. Chips are the fixed-enum decisions that drive the intent record; every
  // other item fires from an inferred offer and is answered in the creator's own
  // words. Introducing a second, parallel notion of "which block is this" would
  // be a field that can disagree with the renderer.
  // ⚖️ LOADED ONLY WHEN SOMETHING IS BEING ASKED. On the ordinary path — no
  // questions, the build just runs — the library is never read, because a fetch
  // nobody's answer depends on is a fetch that can only slow a build down.
  useEffect(() => {
    if (!askQuestions?.some((q) => q.field === 'offer' || q.purpose) || products !== null) return
    let alive = true
    void loadBrands().then((bs) => { if (alive) setIdeaBrands(bs.filter((x) => x.confirmed).map((x) => ({ id: x.id, name: x.name }))) }).catch(() => {})
    loadProductEntities()
      .then((rows) => { if (alive) setProducts(rows) })
      // ⚖️ A FAILED READ FALLS BACK TO TYPING RATHER THAN BLOCKING THE ANSWER.
      // [] would claim the creator has no products, which is a different thing.
      .catch(() => { if (alive) setProducts([]) })
    return () => { alive = false }
  }, [askQuestions, products])

  // ⚖️ A PRODUCT HER PARAGRAPH NAMES IS PRE-SELECTED, shown and removable —
  // never attached silently ("my signature blend" → Signature Blend Beans).
  useEffect(() => {
    if (ideaProduct !== null || !products?.length || !askQuestions?.some((q) => q.purpose)) return
    const para = (state.reference_note || '').toLowerCase()
    const GENERIC = new Set(['beans', 'coffee', 'the', 'and', 'with', 'limited', 'release'])
    const hit = products.find((p) => {
      const name = String(p.name ?? '').toLowerCase().trim()
      if (!name) return false
      if (para.includes(name)) return true
      const ws = name.split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !GENERIC.has(w))
      return ws.length >= 1 && ws.every((w) => para.includes(w))
    })
    if (hit) { setIdeaProduct(hit.id); return }
    // Her business named outright → the whole business, still one tap to undo.
    const brand = ideaBrands.find((b) => b.name.trim().length > 2 && para.includes(b.name.toLowerCase().trim()))
    if (brand) setIdeaProduct(`${BRAND_CHOICE_PREFIX}${brand.id}`)
  }, [products, ideaBrands, askQuestions, ideaProduct, state.reference_note])
  // Legal/sensitive items, unconfirmed numbers and "first/only" claims start OFF.
  // ⚠️ "15 of 31" BECAME "14" WITH NO ACTION (owner, 2026-09-28): this seeded
  // again every time the plan object was rebuilt, and the card re-measured "fits"
  // against answers as she typed. Now it seeds ONCE per set of items, measured
  // against her paragraph only, and what is left on is sent as the exact list
  // the writer gets (`use_knowledge_ids`). Only her taps change it after that.
  const seededFor = useRef<string | null>(null)
  useEffect(() => {
    const src = plan
    if (!src) return
    const items = planUseItems(src.knowledge as never, state.reference_note || '', askAnswers.video_goal ?? answersRef.current.video_goal ?? null)
    const sig = items.map((i) => i.id).join('|')
    if (seededFor.current === sig) return
    seededFor.current = sig
    // ⚖️ FACT-SCOPING: what she tapped out survives a reload of this build.
    let saved: string[] | null = null
    try { saved = JSON.parse(sessionStorage.getItem(`twinai.excluded.${buildKey(state)}`) ?? 'null') } catch { /* storage off */ }
    setExcludedKnowledge(new Set(Array.isArray(saved) ? saved.map(String) : defaultExcluded(items)))
  }, [plan, state.reference_note])
  useEffect(() => {
    if (!seededFor.current) return
    try { sessionStorage.setItem(`twinai.excluded.${buildKey(state)}`, JSON.stringify([...excludedKnowledge])) } catch { /* storage off */ }
  }, [excludedKnowledge])
  // The exact list the plan card shows as "in". Null when no card was shown,
  // so the server keeps choosing for itself.
  // ⚠️ ROUND 3, 2.9: a product she had picked was later reported as "No product
  // attached" — the gap line read the load-time library, not her pick. Any pick
  // (the question card, the build state, or the idea product line) counts.
  const pickedSubjectId = [answersRef.current[PRODUCT_CHOICE_FIELD], state.selected_product_id, ideaProduct]
    .find((v): v is string => typeof v === 'string' && v.trim() !== '' && v !== NO_PRODUCT_CHOICE) ?? null
  const productPicked = pickedSubjectId !== null
  // ⚠️ ROUND 4, 3.1: TWO PRODUCT QUESTIONS LOOKED LIKE ONE THAT KEPT CHANGING —
  // "which is this video about" (business / product / none) and the "what you
  // sell" list with its readiness notes. The subject she picked is now named at
  // the top of the screen, and once picked the second question is not asked:
  // her pick is its answer.
  const pickedSubjectName = pickedSubjectId === null ? null
    : pickedSubjectId.startsWith(BRAND_CHOICE_PREFIX)
      ? `${ideaBrands.find((b) => `${BRAND_CHOICE_PREFIX}${b.id}` === pickedSubjectId)?.name ?? 'Your business'} (the whole business)`
      : (products ?? []).find((p) => p.id === pickedSubjectId)?.name ?? null
  useEffect(() => {
    if (!pickedSubjectName || !askQuestions?.some((q) => q.field === 'offer')) return
    if ((askAnswers.offer ?? '').trim()) return
    answer('offer', pickedSubjectName.replace(/ \(the whole business\)$/, ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedSubjectName, askQuestions])
  // ⚠️ AUDIT 2026-09-29 #2: "Write it" clears the plan in the same batch that
  // starts the build, so the list she saw was null when the request read it and
  // the server chose for itself. The list is captured at the tap.
  const idsAtWrite = useRef<string[] | null>(null)
  // ⚖️ ONE TOGGLE FOR BOTH CARDS. Her tap takes the fact AND its near-duplicate
  // twins out (the card shows one of a pair), and is saved to her rows at once
  // so the writer's view honours it even if the request does not.
  const toggleLeftOut = (id: string): void => {
    const src = plan
    const ids = twinIds((src?.knowledge ?? []) as never, id)
    const leaving = !excludedKnowledge.has(id)
    setExcludedKnowledge((prev) => {
      const next = new Set(prev)
      for (const x of ids) if (leaving) next.add(x); else next.delete(x)
      return next
    })
    void rememberLeftOut(ids, leaving)
  }
  // ⚖️ AUDIT #3 (0253): only what SHE tapped off is remembered for later videos;
  // what starts off by default (private, unconfirmed numbers, off-topic) is not.
  const herExclusionsAtWrite = useRef<string[] | null>(null)
  const excludedByHer = useMemo(() => {
    const src = plan
    if (!src) return null
    const defaults = new Set(defaultExcluded(planUseItems(src.knowledge as never, state.reference_note || '', askAnswers.video_goal ?? answersRef.current.video_goal ?? null)))
    return [...excludedKnowledge].filter((id) => !defaults.has(id))
  }, [plan, state.reference_note, excludedKnowledge])
  // Facts she switched ON although they start off (off-purpose, private, left
  // out before): her own choice, sent so the writer lets exactly these through
  // and the learner counts them as votes (0268).
  const onByHer = useMemo(() => {
    const src = plan
    if (!src) return null
    const items = planUseItems(src.knowledge as never, state.reference_note || '', askAnswers.video_goal ?? answersRef.current.video_goal ?? null)
    const defaults = new Set(defaultExcluded(items))
    return items.filter((i) => defaults.has(i.id) && !excludedKnowledge.has(i.id)).map((i) => i.id)
  }, [plan, state.reference_note, excludedKnowledge, askAnswers.video_goal])
  const usedKnowledgeIds = useMemo(() => {
    const src = plan
    if (!src) return null
    return planUseItems(src.knowledge as never, state.reference_note || '', askAnswers.video_goal ?? answersRef.current.video_goal ?? null)
      .filter((i) => !excludedKnowledge.has(i.id)).map((i) => i.id)
  }, [plan, state.reference_note, excludedKnowledge])

  // ⚖️ WHICH POOLED QUESTIONS SHE HAS ANSWERED, loaded only on a product build
  // that is asking the claims question. A failed read is [] — pool order.
  useEffect(() => {
    if (!isProductSubject || objectiveAnswers !== null
      || !askQuestions?.some((q) => q.field === 'claims')) return
    let alive = true
    void loadObjectiveAnswers().then((rows) => { if (alive) setObjectiveAnswers(rows) })
    return () => { alive = false }
  }, [askQuestions, isProductSubject, objectiveAnswers])

  // ── THE GOAL, DISPLAYED RATHER THAN RE-ASKED ─────────────────────────────
  //
  // ⚠️ DERIVED, NOT STORED, SO A RECLAIMED TAB STILL SHOWS IT. The condition is
  // exactly "we have an answer for the goal and we are not asking for one" —
  // which is true both when the pre-check just filled it from the standing
  // preference and when sessionStorage restored it, without a second flag that
  // could disagree with the first.
  // ⚠️ THE PRODUCT FORM ON A PRODUCT BUILD. "Change" used to reopen the generic
  // sheet, so a product creator changing her objective was offered a different
  // question with different words for the same values.
  // ── THE QUESTION RENDERED BEFORE THE OBJECTIVE ──────────────────────────
  //
  // ⚠️⚠️ THE TEN OBJECTIVE-KEYED CLAIMS WORDINGS COULD NOT RENDER, AND THE GATE
  // THAT RUNS THE ASSESSMENT IS WHY. `assessReadiness` picks the `claims`
  // wording from `input.objective`, which the effect above sources from
  // `answersRef.current.video_goal`. That effect only runs when the intent
  // chips are NOT yet all answered:
  //
  //     if (!askQuestions && !(intentAnswered && Object.keys(...).length))
  //
  // So the objective is empty BY THE VERY CONDITION that lets the wording be
  // chosen, and when it is answered the block is skipped entirely and no
  // readiness question is computed at all. Both arms of that gate yield a
  // generic claims question. Not "usually null" — structurally null, on every
  // first build in the product door.
  //
  // ⚖️ SO THE CARD RE-DERIVES IT AT RENDER, from the chip the creator just
  // tapped. `decisions` (the chips) render above `commercial` (this question)
  // on the same card, and React re-renders on `askAnswers` — so the wording
  // becomes the objective's own the moment she picks one, in front of her.
  //
  // ⚖️ SAME EXPRESSION FOR THE PRODUCT, TOO. `pickedProduct` over the live
  // `products` and the live choice field is exactly what the effect computed
  // from `answersRef`; reading it here also means a product chosen ON THIS CARD
  // reaches the wording, which the frozen verdict could never do.
  //
  // ⚖️ AND NULL FALLS BACK TO WHAT THE SERVER ALREADY CHOSE. An objective with
  // no question of its own, or a non-product build, keeps `q.question`
  // untouched — this only ever replaces a generic sentence with a specific one.
  const liveProductId = productChoice(askAnswers)
  const liveOfferForm = offerFormOf(pickedProduct(products, liveProductId)?.type ?? null)
  // ⚖️ ROTATION: the next pooled question she has NOT answered for this product
  // (then the least recently answered). Null when the objective has no pool.
  const pooledQuestion = isProductSubject
    ? nextObjectiveQuestion(askAnswers.video_goal ?? null,
      answeredForProduct(objectiveAnswers ?? [], liveProductId))
    : null
  // ⚠️ AUDIT: a promoted item asks why she recommends it now, not why she made it.
  const promotedQuestion = isProductSubject
    ? promotedObjectiveQuestion(askAnswers.video_goal ?? null,
      (pickedProduct(products, liveProductId) as { relationship?: string | null } | null)?.relationship ?? null)
    : null
  const liveIsBusiness = String(liveProductId ?? '').startsWith(BRAND_CHOICE_PREFIX)
  const businessQuestion = isProductSubject && liveIsBusiness
    ? BUSINESS_OBJECTIVE_QUESTIONS[askAnswers.video_goal ?? ''] ?? null
    : null
  const liveClaimsQuestion = businessQuestion
    ? businessQuestion
    : promotedQuestion
    ? promotedQuestion
    : pooledQuestion
    ? pooledWording(pooledQuestion, liveOfferForm)
    : isProductSubject
    ? objectiveQuestion(
      askAnswers.video_goal ?? null,
      offerFormOf(pickedProduct(
        products,
        productChoice(askAnswers),
      )?.type ?? null),
    )
    : null

  // ⚖️ ITEM 25: THE LIVE COMMERCIAL READING, from the chips as they stand on
  // this card — the same expression the build uses to decide whether a product
  // may travel at all, so the picker appears exactly when a pick would be used.
  const liveCommercial = showsCommercialBlock(compileVideoIntent({
    goal: asOneOf(VIDEO_GOALS, askAnswers.video_goal ?? answersRef.current.video_goal),
    focus: asOneOf(CONTENT_FOCUS, askAnswers.content_focus ?? answersRef.current.content_focus),
  }), { isProductSubject })
  // "Skip and write now": the script is written from what is known.
  const skipAndWrite = (): void => {
    skipQuestionsRef.current = true
    rememberAsk(buildKey(state), null)
    markPlanShown(buildKey(state))
    setAskQuestions(null)
    setCanSkipAsk(false)
    started.current = false
    setError(null)
    setActive(0)
    setPct(6)
    setRetryNonce((n) => n + 1)
  }
  const skipAndWriteRef = useRef(skipAndWrite)
  skipAndWriteRef.current = skipAndWrite
  // QE v2 10 s render fallback (design §11): a question round that has not
  // painted within 10 s is skipped, so she is never left on a blank screen.
  useEffect(() => {
    if (!askQuestions || !canSkipAsk) return
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => { qeRenderedRef.current = true }) : null
    if (raf === null) qeRenderedRef.current = true
    const t = setTimeout(() => { if (!qeRenderedRef.current) skipAndWriteRef.current() }, QE_RENDER_FALLBACK_MS)
    return () => { clearTimeout(t); if (raf !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf) }
  }, [askQuestions, canSkipAsk])
  const visibleAsk = (askQuestions ?? []).filter((q) => !q.whenCommercial || liveCommercial)
  // ⚖️ ITEM 25: a pick made while the video was commercial, then left behind
  // when the goal changed, is not an answer to a question no longer on the card.
  const dropHiddenPick = () => {
    if (!liveCommercial && (askQuestions ?? []).some((q) => q.whenCommercial)) {
      delete answersRef.current[PRODUCT_CHOICE_FIELD]
    }
  }
  // ⚖️ SPLIT ONLY WHEN THERE IS AN OBJECTIVE QUESTION TO ASK. Everything else
  // keeps the single card it always had.
  // ⚠️ COFFEE REPORT 3.4: ONE STABLE LAYOUT. The objective list used to vanish
  // behind a second "answer" screen, the box resized as objectives changed, and
  // Back / Start over did the same thing. The list now stays on screen with the
  // chosen one highlighted and its question directly below, in a fixed-height
  // slot, on the same card.
  const objectiveInline = isProductSubject && pooledQuestion !== null
    && visibleAsk.some((q) => q.field === 'claims')
  const decisions = visibleAsk.filter(isChip)
  const ideaAsk = visibleAsk.filter((q) => q.idea)
  const commercial = visibleAsk.filter((q) => !isChip(q) && !q.idea && !(objectiveInline && q.field === 'claims') && !(pickedSubjectName && q.field === 'offer'))
  // ⚖️ MENU REDESIGN PART 4: the objective's answer must be concrete, or she
  // says plainly she has none — never a vague line the writer would pad out.
  const answerConcreteness = concreteness(askAnswers.claims)
  const answerBlocked = objectiveInline && !!(askAnswers.video_goal ?? '').trim()
    && answerConcreteness !== 'concrete' && !noDetail
  // ⚠️ A REQUIRED FOLLOW-UP (her version, on a reference) is answered or
  // explicitly declined — never skipped into an invented story.
  const followUpBlocked = [...REQUIRED_FOLLOW_UPS].some((f) =>
    choiceFollowUp(f, askAnswers[f], { isProductSubject })
    && !(askAnswers[FOLLOWUP_PREFIX + f] ?? '').trim()
    && askAnswers[FOLLOWUP_PREFIX + f + NOTHING_SPECIFIC_SUFFIX] !== '1')
  /** ⚖️ THE ANSWER TRAVELS WITH THE ID OF THE QUESTION IT ANSWERS, so the
   *  server stores it under that id and rotation can move on. The product key
   *  is the same one the rotation read with, so what is written is exactly
   *  what the next card will find. */
  const attachObjectiveAnswer = (): void => {
    if (objectiveInline && pooledQuestion && (askAnswers.claims ?? '').trim()) {
      answersRef.current.objective_question_id = pooledQuestion.id
      answersRef.current.objective_question = liveClaimsQuestion ?? pooledQuestion.question
      answersRef.current.objective_product_key = objectiveProductKey(liveProductId)
    } else {
      delete answersRef.current.objective_product_key
      delete answersRef.current.objective_question_id
      delete answersRef.current.objective_question
    }
  }

  /** ⚖️ ONE RENDERER, TWO COLUMNS. The blocks differ in what they ask and
   *  where they sit, never in how a question behaves — so the chip logic, the
   *  sub-option row and the keystroke-level save live here once. Copying them
   *  per column is how two lists drift into two behaviours. */
  /** ⚖️ ONE QUESTION PER CHOICE, ASKED AFTER IT (owner's redesign).
   *  Optional: a blank answer adds nothing, so the script is shorter rather
   *  than invented. Rendered under a picked chip AND under a displayed goal. */
  const renderFollowUp = (field: string, value: string | null | undefined) => {
    const fu = choiceFollowUp(field, value, { isProductSubject })
    if (!fu) return null
    const key = FOLLOWUP_PREFIX + field
    const required = REQUIRED_FOLLOW_UPS.has(field)
    const none = askAnswers[key + NOTHING_SPECIFIC_SUFFIX] === '1'
    return (
      <div className="mt-3 block" data-testid={`followup-${field}`}>
        <label className="block">
          <span className="block text-[13px] text-cream">{fu}</span>
          {required && <span className="mt-0.5 block text-[12px] text-stone">{WHY_ASK_WHAT_HAPPENED}</span>}
          <textarea
            value={askAnswers[key] ?? ''}
            onChange={(e) => answer(key, e.target.value.slice(0, 600))}
            rows={2}
            disabled={none}
            placeholder={required ? 'What really happened, in your own words' : 'In your own words — optional'}
            className="ob-inp mt-1.5 w-full rounded-[12px] border border-white/10 bg-ink px-4 py-3 text-[16px] text-cream outline-none placeholder:text-label disabled:opacity-40 md:text-[15px]"
          />
        </label>
        {required && (
          <label className="mt-1.5 flex items-center gap-2 text-[12px] text-sand">
            <input type="checkbox" checked={none}
              onChange={(e) => answer(key + NOTHING_SPECIFIC_SUFFIX, e.target.checked ? '1' : '')} />
            Nothing specific — keep it general, and don't make anything up
          </label>
        )}
      </div>
    )
  }
  // ⚖️ THE ANGLE IS EVERY MODE'S (owner, 2026-10-04): idea, product,
  // reference and brand all offer the same pick before the build.
  // ── 2 · ANGLES (v4 board) ─────────────────────────────────────────────────
  // ⚖️ THE CARD SHOWS ONLY WHAT THE SERVER SENT. An angle arrives as
  // { kind, label, gist }; the board's type names and "Feels:" lines are a fixed
  // design table keyed on kind, never generated. Opening line, Uses and Needs
  // are not on the wire yet, so they are not drawn rather than invented.
  const recapProduct = (products ?? []).find((p) => p.id === state.selected_product_id)?.name?.trim() ?? ''
  const recapGoalRaw = answersRef.current.video_goal ?? ''
  const recapGoal = (VIDEO_GOALS as readonly string[]).includes(recapGoalRaw)
    ? goalDisplayLabel(recapGoalRaw as VideoGoal, { isProductSubject }) : ''
  const recap = [recapProduct, recapGoal, state.target_seconds ? `${state.target_seconds}s` : ''].filter(Boolean)
  // "Write it" on Pick a direction: her pick rides the next request; the
  // build carries on from where it stopped (no screen is shown twice).
  const writeDirection = (kind: string | null): void => {
    if (kind) setPickedAngle(kind)
    rememberDirection(buildKey(state))
    // ⚖️ ONE SCREEN BETWEEN HER AND THE SCRIPT: the plan pause is not added after it.
    markPlanShown(buildKey(state))
    setDirectionOpen(false)
    started.current = false
    setError(null)
    setActive(0)
    setPct(6)
    setRetryNonce((n) => n + 1)
  }
  const directionCount = ideaAngles.length === 2 ? 'Two' : 'Three'
  // ── PICK A DIRECTION, ITS OWN SCREEN (create-flow v5; board 13) ──────────
  // ⚖️ THE CARD SHOWS ONLY WHAT THE SERVER SENT: { kind, label, gist }. The
  // board's opening line, Uses, Needs and "Feels:" are not on the wire, so
  // they are not drawn rather than invented. Nothing is pre-selected.
  const renderDirection = () => (
    <div className="flex flex-col gap-6" data-testid="pick-direction">
      {recap.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-white/[0.07] bg-row px-4 py-3 text-[14px]" data-testid="direction-recap">
          {recap.map((t, i) => (
            <span key={t} className="flex items-center gap-3">{i > 0 && <span className="text-stone-dim">·</span>}<span className="font-semibold text-cream">{t}</span></span>
          ))}
          <span className="flex-grow" />
          <span className="flex flex-wrap items-center gap-[14px] text-[13px] text-stone-dim">Change:
            {(['Product', 'What it’s for', 'Length'] as const).map((c) => (
              <button key={c} type="button" onClick={() => nav('/v2')} className="min-h-11 border-0 bg-transparent p-0 font-[inherit] text-[13px] font-semibold text-coral-soft">{c}</button>
            ))}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-[10px]">
        <div className="flex flex-grow flex-col gap-[6px]">
          <h2 className="m-0 text-[28px] font-bold tracking-[-0.03em] text-cream md:text-[34px]">Pick a direction</h2>
          <span className="text-[15px] text-sand-muted">{directionLead || `${directionCount} different ways to tell it. Tap one to see what Twin needs.`}</span>
        </div>
        <button type="button" data-testid="let-twin-pick" onClick={() => writeDirection(ideaAngles[0]?.kind ?? null)} className="min-h-11 rounded-[12px] border border-white/[0.12] bg-transparent px-4 py-[11px] font-[inherit] text-[14px] font-semibold text-sand-soft">Let Twin pick</button>
      </div>
      {ideaAngles.length < 3 && (
        <span className="text-[14px] text-amber-soft">You haven’t told Twin much about this yet. These need no personal story.</span>
      )}
      <div role="radiogroup" aria-label="Pick a direction" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ideaAngles.map((a) => {
          const sel = pickedAngle === a.kind
          return (
            <button key={a.kind} type="button" role="radio" aria-checked={sel} onClick={() => setPickedAngle(a.kind)}
              className={cn('relative flex min-h-11 flex-col gap-[14px] rounded-[20px] border-[1.5px] p-[22px] text-left font-[inherit] text-cream transition-[opacity,border-color] duration-[250ms] [touch-action:manipulation]',
                sel ? 'border-coral bg-[rgba(255,91,123,0.07)]' : 'border-white/[0.09] bg-card',
                pickedAngle && !sel && 'opacity-[0.55]')}>
              <span className="flex min-h-6 items-center gap-2">
                <span className="text-[12px] font-extrabold uppercase tracking-[.14em] text-amber">{a.label}</span>
                <span className="flex-grow" />
                {sel && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-coral text-[13px] font-black text-ink">✓</span>}
              </span>
              <span className="text-[19px] font-bold leading-[1.25]">{a.gist}</span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-col gap-3 md:max-w-[420px]">
        <button type="button" data-testid="direction-write" disabled={!pickedAngle} onClick={() => writeDirection(pickedAngle)}
          className="ob-cta ob-gbtn min-h-11 w-full rounded-[12px] border-0 py-[14px] font-[inherit] text-[15.5px] font-bold text-ink disabled:opacity-40">Write it</button>
        <button type="button" onClick={() => nav('/v2', { replace: true })} className="btn-board-ghost min-h-11 w-full">Start over</button>
      </div>
    </div>
  )
  const renderAsk = (q: AskItem) => renderAskInner(q)
  const renderAskInner = (q: AskItem) => (
            <div key={q.field} className="block">
              <span className="text-[15px] font-semibold leading-[1.4] text-cream">
                {q.field === 'claims' ? (liveClaimsQuestion ?? q.question) : q.question}
              </span>
              {q.field === PRODUCT_CHOICE_FIELD && isChip(q) ? (
                // ── PART 2: THE PICKER SURFACE ───────────────────────────
                //
                // ⚠️ CHIPS CANNOT CARRY THIS QUESTION. The other three are
                // fixed-enum decisions whose options explain themselves in two
                // words; these are the creator's own products, and choosing
                // between them blind is how a script comes back about the wrong
                // one. A name alone is not enough when two of them are called
                // "The course" and "The new course".
                //
                // ⚖️ IN PLACE, NEVER A NAVIGATION. This is the card the creator
                // is already answering — sending them to /products mid-build
                // loses the build.
                //
                // ⚖️ AND EVERY OPTION STATES ITS CONSTRAINT, from
                // `productChoiceConstraint`, which READS `claimRulesFor` rather
                // than restating it. A creator picking a sponsored product
                // should learn that the script must disclose it here, at the
                // moment of choosing, not from the finished script.
                <div className="mt-2.5 space-y-2">
                  {(() => {
                    const { kinds, active } = pickerKinds(q.options, askAnswers[q.field] ?? '')
                    return kinds.length > 1 ? (
                      <div className="flex flex-wrap gap-2 pb-1">
                        {kinds.map((k) => (
                          <button key={k} type="button" aria-pressed={active === k}
                            onClick={() => setPickKind(k)}
                            className={cn('min-h-11 rounded-full border px-[14px] py-2 text-[14px] font-medium transition-colors md:min-h-0',
                              active === k ? 'border-coral/50 bg-coral/[0.1] text-cream' : 'border-white/12 text-sand hover:border-white/25')}
                          >{PICK_KIND_LABEL[k]}</button>
                        ))}
                      </div>
                    ) : null
                  })()}
                  {q.options.filter((o) => {
                    const { kinds, active } = pickerKinds(q.options, askAnswers[q.field] ?? '')
                    const k = pickerKindOf(o.value)
                    return k === 'none' || kinds.length <= 1 || k === active
                  }).map((o) => {
                    const picked = (askAnswers[q.field] ?? '') === o.value
                    const entity = (products ?? []).find((p) => p.id === o.value) ?? null
                    return (
                      <button
                        key={o.value}
                        type="button"
                        aria-pressed={picked}
                        onClick={() => answer(q.field, picked ? '' : o.value)}
                        className={cn(
                          'block w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                          picked
                            ? 'border-coral/50 bg-coral/[0.08] text-cream'
                            : 'border-white/12 text-sand hover:border-white/25',
                        )}
                      >
                        <span className="block text-[13px] font-medium text-cream">{o.label}</span>
                        {/* ⚖️ THEIR OWN ONE-LINE DESCRIPTION, the one the
                            Product Library asks for and `generate-blueprint`
                            reads when a page has not been read. Absent is
                            silent — never a placeholder pretending to be one. */}
                        {entity?.creatorSummary && (
                          <span className="mt-0.5 block text-xs text-sand">{entity.creatorSummary}</span>
                        )}
                        {entity && (
                          <span className="mt-0.5 block text-xs text-sand" data-testid="picker-on-file">
                            {onFileLine(entity)}
                          </span>
                        )}
                        {entity && (
                          <span className="mt-1 block text-xs text-stone">
                            {productChoiceConstraint(entity.relationship, entity.personalUse)}
                          </span>
                        )}
                        {o.value.startsWith(BRAND_CHOICE_PREFIX) && (
                          <span className="mt-0.5 block text-xs text-stone">
                            Your brand's story — no single product.
                          </span>
                        )}
                        {o.value === NO_PRODUCT_CHOICE && (
                          // ⚠️ FIRST-CLASS, NOT A WAY OUT. Without it the card
                          // has no honest answer for a commercial video about
                          // none of these — pick a wrong one, or abandon the
                          // build.
                          <span className="mt-0.5 block text-xs text-stone">
                            {NO_PRODUCT_EXPLANATION.creator_chose_none}
                          </span>
                        )}
                      </button>
                    )
                  })}
                  {/* ⚠️ ADDING A PRODUCT IS NOT IN THIS CARD, AND THAT IS A
                      DECISION. Registering one means answering relationship,
                      personal use and type — the three answers that decide what
                      any script may claim about it. A name box here would mint
                      an entity with those unanswered, which is entitlement for
                      a tap: exactly what #746 closed. The Library is where that
                      question is asked properly. */}
                  <p className="pt-1 text-xs text-stone">
                    Something missing? Add it in Brands &amp; products — this video can go ahead without it.
                  </p>
                </div>
              ) : isChip(q) ? (
                // ⚖️ CHIPS, NOT A TEXT BOX. These three have a fixed set of
                // answers that map to decisions downstream; free text would
                // have to be interpreted, and an interpretation is a guess
                // wearing the creator's words.
                // ⚖️ A FRAGMENT: the chip branch is two siblings now — the
                // options row, and the sub-options row it can reveal.
                <>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {(q.field === 'video_goal' && isProductSubject
                    && (productChoice(askAnswers) ?? '').startsWith(BRAND_CHOICE_PREFIX)
                    ? BUSINESS_OBJECTIVES : q.options).map((o) => {
                    // A grouped option is chosen when ANY of its children is.
                    const kids = o.options ?? []
                    const picked = askAnswers[q.field] ?? ''
                    const active = kids.length
                      ? kids.some((c) => c.value === picked)
                      : picked === o.value
                    // ⚠️ "SELL SOMETHING" AND "MY PRODUCT OR SERVICE" READ AS ONE
                    // QUESTION ASKED TWICE, and a creator said so. The goal now
                    // fills the subject in and the chip SAYS WHY, so the pair
                    // explains itself where it is asked rather than in a doc.
                    //
                    // ⚖️ SHOWN, NOT STORED. `askAnswers` stays empty until the
                    // creator taps: an implied answer written as a chosen one
                    // makes "did creators actually want this" unanswerable
                    // forever — the `default_taken` lesson from the hook picker.
                    // The compiler applies the same implication server-side, so
                    // the untapped chip still takes effect.
                    const implied = !picked && q.field === 'content_focus'
                      && focusForGoal({
                        goal: asOneOf(VIDEO_GOALS, askAnswers.video_goal),
                        focus: null,
                      }).focus === o.value
                    return (
                      <button
                        key={o.value}
                        type="button"
                        aria-pressed={active}
                        title={o.hint}
                        onClick={() => {
                          // Tapping the active chip clears it, so a mis-tap
                          // is one tap to undo rather than a reload. A group
                          // opens on its FIRST child, which the second row
                          // then lets the creator change — so one tap is
                          // always a complete answer.
                          answer(q.field, active ? '' : (kids[0]?.value ?? o.value))
                        }}
                        className={cn(
                          'rounded-full border px-3.5 py-2 text-left text-[13px] transition-colors',
                          active
                            ? 'border-coral/50 bg-coral/[0.08] text-cream'
                            : implied
                              // ⚖️ DIMMER THAN A REAL CHOICE, ON PURPOSE. It reads
                              // as "already handled" without claiming the creator
                              // picked it.
                              ? 'border-coral/25 bg-coral/[0.04] text-cream/90'
                              : 'border-white/10 bg-white/[0.02] text-sand hover:border-white/20 hover:bg-white/[0.04]',
                        )}
                      >
                        <span className="block leading-tight">{o.label}</span>
                        {implied && (
                          <span className="mt-0.5 block text-[12px] leading-snug text-coral/70">
                            {focusForGoal({
                              goal: asOneOf(VIDEO_GOALS, askAnswers.video_goal), focus: null,
                            }).because}
                          </span>
                        )}
                        {/* ⚖️ THE HINT IS THE DISAMBIGUATION, so it only
                            appears where two labels could be confused. */}
                        {o.hint && (
                          <span className="mt-0.5 block text-[12px] leading-snug text-stone">{o.hint}</span>
                        )}
                      </button>
                    )
                  })}
                </div>
                {/* ⚠️ THE SECOND LEVEL, REVEALED ONLY WHEN ITS GROUP IS OPEN.
                    Comment, share and follow are three different endings and
                    collapsing them internally would have thrown two payoffs
                    away to save two chips. Grouping is visual; the behaviour
                    stays whole. */}
                {q.options.filter((o) => o.options?.length
                  && o.options.some((c) => c.value === (askAnswers[q.field] ?? '')))
                  .map((group) => (
                    <div key={`${group.value}-sub`} className="mt-2 flex flex-wrap gap-2 pl-1">
                      {(group.options ?? []).map((c) => {
                        const on = (askAnswers[q.field] ?? '') === c.value
                        return (
                          <button
                            key={c.value}
                            type="button"
                            aria-pressed={on}
                            onClick={() => answer(q.field, c.value)}
                            className={cn(
                              'rounded-full border px-3 py-1.5 text-[12px] transition-colors',
                              on
                                ? 'border-coral/40 bg-coral/[0.06] text-cream'
                                : 'border-white/8 bg-white/[0.015] text-stone hover:border-white/15',
                            )}
                          >{c.label}</button>
                        )
                      })}
                    </div>
                  ))}
                {/* ⚖️ ONE QUESTION PER CHOICE, ASKED AFTER IT (owner's redesign).
                    Optional: a blank answer adds nothing, so the script is
                    shorter rather than invented. */}
                {renderFollowUp(q.field, askAnswers[q.field])}
                </>
              ) : q.field === 'offer' && (products?.length ?? 0) > 0 ? (
                // ⚠️ THE ONE QUESTION WHOSE ANSWER WE ALREADY HAVE. Asking a
                // creator to retype a product they registered is asking them to
                // be their own database — and the string they type has no way
                // back to the entity that carries the product's facts, its
                // permissions and its photos.
                <>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {(products ?? []).map((pr) => {
                    const label = (pr.name ?? '').trim() || 'Unnamed product'
                    const active = (askAnswers[q.field] ?? '') === label
                    return (
                      <button
                        key={pr.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => answer(q.field, active ? '' : label)}
                        className={cn(
                          'rounded-xl border px-3.5 py-2 text-left text-[13px] transition-colors',
                          active
                            ? 'border-coral/50 bg-coral/[0.08] text-cream'
                            : 'border-white/10 bg-white/[0.02] text-sand hover:border-white/20 hover:bg-white/[0.04]',
                        )}
                      >
                        <span className="block leading-tight">{label}</span>
                        {/* ⚖️ WHAT TWIN KNOWS ABOUT IT, SO THE CHOICE IS
                            INFORMED. A creator with two products picks better
                            knowing one has been read and the other has not. */}
                        <span className="mt-0.5 block text-[12px] leading-snug text-stone">
                          {pr.knowledge === null
                            ? 'Twin has not read this one yet'
                            : pr.knowledge.length === 0
                              ? 'Nothing usable found on its page'
                              : `${pr.knowledge.length} thing${pr.knowledge.length === 1 ? '' : 's'} Twin can say about it`}
                        </span>
                      </button>
                    )
                  })}
                </div>
                {/* ⚖️ TYPING STAYS, BECAUSE THE LIBRARY IS NOT THE ONLY TRUTH.
                    A creator may be pointing this video at something they have
                    not registered, and a picker with no way out would make the
                    Product Library the price of answering a question. */}
                <input
                  type="text"
                  autoComplete="off"
                  value={askAnswers[q.field] ?? ''}
                  onChange={(ev) => answer(q.field, ev.target.value)}
                  className="ob-inp mt-2 w-full rounded-[12px] border border-white/10 bg-ink px-4 py-3 text-[16px] text-cream outline-none placeholder:text-label md:text-[15px]"
                  placeholder="Or type something else"
                />
                </>
              ) : q.field === 'relationship' ? (
                // ⚠️ D2: NOT A TEXT BOX. This is a duplicate of Product
                // Library's own four-chip question ("own it / earn from it /
                // paid to feature it / just covering it"), which writes the
                // real enum column (`product_entities.relationship`) that
                // every claim rule and disclosure check reads. A free-text
                // answer here never reached any of that — it only ever
                // satisfied a gate that matched it against the exact enum
                // spelling, which a typed sentence never is. So this sends the
                // creator to the one place that answer actually counts,
                // instead of asking it again for nothing.
                // ⚠️⚠️ AND THAT BUTTON WAS A DEAD END. Reported 2026-09-22:
                // "it showed me a button to go to product library… it was like
                // that relationship has been set. And whatever I did… it never
                // worked." The library opened on its main screen with the
                // answer already there, and nothing on it could satisfy THIS
                // card — so Create asked again, forever. A question whose only
                // action cannot answer it is not a question.
                //
                // ⚖️ SO THE FOUR ANSWERS ARE HERE, AS THE ENUM. The server's gate
                // accepts exactly these spellings in `answers.relationship`, so
                // a tap always unblocks Create. It answers for THIS video and
                // does not rewrite the product's stored relationship — that is
                // an entitlement change, made on its own in the Library.
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {([
                    ['OWN_PRODUCT', 'I make or sell it'],
                    ['AFFILIATE', 'I earn a commission on it'],
                    ['SPONSOR', 'A sponsor pays me to feature it'],
                    ['REVIEW_ONLY', 'I just talk about it'],
                  ] as const).map(([value, label]) => {
                    const active = (askAnswers[q.field] ?? '') === value
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => answer(q.field, active ? '' : value)}
                        className={cn(
                          'rounded-xl border px-3.5 py-2 text-left text-[13px] transition-colors',
                          active
                            ? 'border-coral/50 bg-coral/[0.08] text-cream'
                            : 'border-white/10 bg-white/[0.02] text-sand hover:border-white/20 hover:bg-white/[0.04]',
                        )}
                      >{label}</button>
                    )
                  })}
                </div>
              ) : (
                <>
                {/* ⚖️ A YES/NO QUESTION IS TWO BUTTONS AND NO BOX. The server marks
                    it with `quick: ['Yes', 'No']` (finalWriter.ts); nothing is
                    guessed from the wording. */}
                {isYesNo(q as { quick?: string[] }) ? (
                  <div className="mt-2.5 grid grid-cols-2 gap-3" role="radiogroup" aria-label={q.question} data-testid="qe-yes-no">
                    {((q as { quick?: string[] }).quick ?? []).map((c) => {
                      const on = (askAnswers[q.field] ?? '') === c
                      return (
                        <button key={c} type="button" role="radio" aria-checked={on} onClick={() => answer(q.field, on ? '' : c)}
                          className={cn('min-h-11 rounded-[12px] border px-4 py-3 text-[16px] font-semibold transition-colors',
                            on ? 'border-coral bg-coral/[0.1] text-cream' : 'border-white/12 text-sand hover:border-white/25')}
                        >{c}</button>
                      )
                    })}
                  </div>
                ) : (<>
                {/* QE v2: quick answers the server sent (`quick`).
                    A tap fills the box; she can still type a line of her own. */}
                {Array.isArray((q as { quick?: unknown }).quick) && ((q as { quick?: string[] }).quick ?? []).length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2" data-testid="qe-quick">
                    {((q as { quick?: string[] }).quick ?? []).map((c) => {
                      const on = (askAnswers[q.field] ?? '') === c
                      return (
                        <button key={c} type="button" aria-pressed={on} onClick={() => answer(q.field, on ? '' : c)}
                          className={cn('min-h-11 rounded-full border px-[14px] py-2 text-[14px] font-medium transition-colors md:min-h-0',
                            on ? 'border-coral/50 bg-coral/[0.1] text-cream' : 'border-white/12 text-sand hover:border-white/25')}
                        >{c}</button>
                      )
                    })}
                  </div>
                )}
                {canSkipAsk ? (
                  // QE v2 round: board panel A's answer box — a few lines, since
                  // the board invites long answers.
                  <textarea
                    rows={3}
                    autoComplete="off"
                    value={askAnswers[q.field] ?? ''}
                    onChange={(ev) => answer(q.field, ev.target.value)}
                    className="ob-inp mt-2 w-full resize-none rounded-[12px] border border-white/10 bg-ink px-4 py-3 text-[16px] leading-[1.5] text-cream outline-none placeholder:text-label md:text-[15px]"
                    placeholder="Type your answer… long answers are fine"
                  />
                ) : (
                <input
                  type="text"
                  autoComplete="off"
                  value={askAnswers[q.field] ?? ''}
                  // ⚠️ SAVED ON EVERY KEYSTROKE, because the event that loses
                  // them is not a submit — it is a background tab being
                  // reclaimed with no warning and no unload. `answer` is what
                  // makes that true for every control at once.
                  onChange={(ev) => answer(q.field, ev.target.value)}
                  className="ob-inp mt-2 w-full rounded-[12px] border border-white/10 bg-ink px-4 py-3 text-[16px] text-cream outline-none placeholder:text-label md:text-[15px]"
                  placeholder="Your answer"
                />
                )}
                </>)}
                </>
              )}
              {q.field === 'claims' && objectiveInline && !noDetail && answerConcreteness !== 'concrete' && (
                <span className="mt-1.5 block text-[12px] leading-snug text-stone" data-testid="concrete-hint">
                  {CONCRETE_HINT}{' '}
                  <button type="button" className="underline underline-offset-2 hover:text-cream"
                    onClick={() => { setNoDetail(true); answer('claims', '') }}>I don’t have one</button>
                </span>
              )}
              {q.field === 'claims' && objectiveInline && noDetail && (
                <span className="mt-1.5 block text-[12px] leading-snug text-stone">
                  Fine — Twin will leave that part out rather than make something up.{' '}
                  <button type="button" className="underline underline-offset-2 hover:text-cream" onClick={() => setNoDetail(false)}>Add one after all</button>
                </span>
              )}
            </div>
  )
  // ⚖️ NAME THE REFERENCE BACK (owner's redesign). The read starts the moment
  // the questions are on screen instead of after them, so by the time she
  // answers Twin can say what it watched — and the build then reuses this same
  // read rather than starting a second one.
  const [earlyIngest, setEarlyIngest] = useState<Promise<{ jobId: string; transcriptId?: string }> | null>(null)
  // Read by the build through a ref, so the build effect's dependencies stay as they were.
  const earlyIngestRef = useRef(earlyIngest)
  earlyIngestRef.current = earlyIngest
  useEffect(() => {
    const url = (state.reference_url || '').trim()
    if (!askQuestions || earlyIngest || !url) return
    if (platformIsUnreadable(platformFromUrl(url)) || !isSingleVideoUrl(url)) return
    const p = ingestReference(url, platformFromUrl(url) ?? undefined)
    // A failed early read is forgotten, so the build's own read tries again.
    p.catch(() => setEarlyIngest(null))
    setEarlyIngest(p)
  }, [askQuestions, earlyIngest, state.reference_url])

  return (
    // Brand canvas, vertically centered in the space BETWEEN the app chrome (top
    // bar + tab bar, ~8rem on phone) so the card sits clean and the nav/tab bar stay
    // reachable — the creator can leave to any tab while it builds. Desktop centers
    // full-height beside the sidebar.
    <div className="page-glow relative min-h-[100dvh] w-full overflow-clip px-5 pb-16 pt-6 leading-[normal] text-cream md:px-8 md:pt-12">

      {/* ⚖️ THE CARD WIDENS ONLY WHEN THERE ARE TWO COLUMNS TO PUT IN IT. Every
          other state here — building, refused, errored — is a single narrow
          column, and stretching it to three inches of whitespace on a desktop
          to keep one class name simple would make every one of them worse. */}
      <div className="relative mx-auto w-full max-w-[900px]">
        {/* ⚠️ THE PLAN SITS AHEAD OF THE QUESTION CARD IN THIS CHAIN AND CAN
            NEVER COLLIDE WITH IT: it is only ever set once `askQuestions` came
            back empty, which is the one path that reaches it. Ordered this way
            so the reader can see there is no state where both are open — ONE
            screen, never two, is a promise about the flow and not only a
            promise about this card. */}
        {plan ? (
          <VideoPlanCard
            input={plan}
            about={state.reference_note || ''}
            needsProduct={asOneOf(VIDEO_GOALS, answersRef.current.video_goal) === 'sell' && !productPicked}
            onAddProduct={openAddProduct}
            excluded={excludedKnowledge}
            onToggle={toggleLeftOut}
            goal={askAnswers.video_goal ?? answersRef.current.video_goal ?? null}
            busy={false}
            onWrite={() => {
              // ⚠️ STUCK AT 12% (owner, 2026-09-28): the build effect returns
              // early while `started` is set, and only the question card reset
              // it — so "Write it" re-ran an effect that did nothing, and the
              // script request was never sent. Reset it here too.
              started.current = false
              idsAtWrite.current = usedKnowledgeIds
              herExclusionsAtWrite.current = excludedByHer
              setPlan(null)
              setRetryNonce((n) => n + 1)
            }}
          />
        ) : directionOpen && ideaAngles.length > 0 ? (
          renderDirection()
        ) : askQuestions ? (
          // ── QUESTIONS, ITS OWN SCREEN (create-flow v5) ─────────────────────
          // NOT an error, and nothing was charged. Only the server's questions
          // reach this card now (QE v2, or a READINESS_INCOMPLETE it can still
          // send): the client pre-check asks nothing.
          <div className="rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[30px]" data-testid="qe-questions">
            <h2 className="m-0 text-[28px] font-bold tracking-[-0.03em] md:text-[34px]">Before I write this</h2>
            {pickedSubjectName && (
              <p className="mt-2 text-[14px] text-label" data-testid="subject-line">
                About: <span className="text-cream">{pickedSubjectName}</span>
              </p>
            )}
            <p className="mt-2 text-[15px] leading-[1.5] text-sand-muted" data-testid="qe-lead">
              {/* ⚖️ THE INTRO COUNTS WHAT IS ON SCREEN (one, two or three); the
                  rest of the server's own lead is kept. */}
              {questionCountLead(visibleAsk.length, canSkipAsk && qeLead
                ? qeLead
                : qeLead || 'No remix has been used. Twin would rather ask than guess — a guess here ends up as a claim in your voice.')}
            </p>
            <div className="mt-6 space-y-5">
              <NameTheReference early={earlyIngest} />
              {decisions.map(renderAsk)}
              {ideaAsk.map((q) => (
                <label key={q.field} className="block" data-testid={`idea-question-${q.field}`}>
                  <span className="text-[15px] font-semibold leading-[1.4] text-cream">{q.question}</span>
                  <textarea
                    value={askAnswers[q.field] ?? ''}
                    onChange={(e) => answer(q.field, e.target.value.slice(0, 600))}
                    rows={2}
                    placeholder="In your own words — optional"
                    className="ob-inp mt-2 w-full rounded-[12px] border border-white/10 bg-ink px-4 py-3 text-[16px] text-cream outline-none placeholder:text-label md:text-[15px]"
                  />
                </label>
              ))}
              {objectiveInline && (askAnswers.video_goal ?? '').trim() && visibleAsk.filter((q) => q.field === 'claims').map(renderAsk)}
              {commercial.map(renderAsk)}
            </div>
            {/* ⚠️ THE STRAY LINE UNDER THE QUESTIONS WAS A DIVIDER AROUND AN EMPTY
                PLAN CARD. The plan no longer rides this screen, and VideoPlanCard
                draws nothing when it has nothing (videoPlanHasContent). */}
            {/* ⚖️ ONE COLUMN OF EQUAL BUTTONS, phone and laptop alike. */}
            <div className="mt-6 flex flex-col gap-3 md:mx-auto md:max-w-[420px]" data-testid="qe-actions">
              <button
                type="button"
                data-testid="qe-write"
                // ⚖️ ONLY A CHIP LEFT EMPTY BLOCKS, so the card can never be a
                // dead end: a text box left blank is a thinner script, and
                // "Start over" is always there.
                disabled={visibleAsk.some(
                  (q) => isChip(q) && !(askAnswers[q.field] ?? '').trim()) || answerBlocked || followUpBlocked}
                onClick={() => {
                  answersRef.current = { ...answersRef.current, ...askAnswers }
                  attachObjectiveAnswer()
                  dropHiddenPick()
                  // ⚖️ THE ANSWERS OUTLIVE THE CARD, THE CARD DOES NOT.
                  rememberAnswers(buildKey(state), answersRef.current)
                  rememberAsk(buildKey(state), null)
                  markPlanShown(buildKey(state))
                  setAskQuestions(null)
                  started.current = false
                  setError(null)
                  setActive(0)
                  setPct(6)
                  setRetryNonce((n) => n + 1)
                }}
                className="ob-cta ob-gbtn min-h-11 w-full rounded-[12px] border-0 py-[14px] font-[inherit] text-[15.5px] font-bold text-ink disabled:opacity-40"
              >
                Write it
              </button>
              {canSkipAsk && (
                // The server may send its own skip label; the button says "Skip".
                <button type="button" data-testid="skip-and-write" data-server-label={skipLabel} onClick={skipAndWrite} className="btn-board-ghost min-h-11 w-full">{SKIP_BUTTON_LABEL}</button>
              )}
              <button type="button" onClick={() => nav('/v2', { replace: true })} className="btn-board-ghost min-h-11 w-full">Start over</button>
            </div>
          </div>
        ) : thinStop ? (
          <div className="rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[30px] text-center" data-testid="thin-next-steps">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-[rgba(255,179,71,0.12)]"><LogoMark size={22} /></span>
            <h2 className="mt-4 text-[26px] font-bold tracking-[-0.03em] md:text-[30px]">One more thing from you</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone">{thinStop.message}</p>
            {(thinStop.missing ?? []).length > 0 && (
              <div className="mt-4 text-left" data-testid="qe-missing">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone">What was missing</p>
                <ul className="mt-1.5 space-y-1 text-sm text-sand">
                  {(thinStop.missing ?? []).map((m) => <li key={m}>· {m}</li>)}
                </ul>
              </div>
            )}
            {thinStop.steps.length > 0 && (
              <p className="mt-4 text-left text-xs font-semibold uppercase tracking-wide text-stone" data-testid="qe-next-steps">What to do next</p>
            )}
            <ul className="mt-1.5 space-y-2 text-left text-sm text-sand">
              {thinStop.steps.map((x) => (
                <li key={x.kind + x.suggestion}>
                  · {x.suggestion}{' '}
                  <button type="button" onClick={() => nav(x.where.path)} className="inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-0">Open {x.where.label}</button>
                </li>
              ))}
            </ul>
            {/* CARD STOP (3.L): with retry_asks, the questions v2 would have asked
                are answered here and sent under their question keys. */}
            {thinStop.retryAsks && (thinStop.retryQuestions ?? []).length > 0 && (
              <div className="mt-5 space-y-4 text-left" data-testid="qe-retry-questions">
                {(thinStop.retryQuestions ?? []).map((q) => (
                  <label key={q.field} className="block">
                    <span className="text-[15px] font-semibold leading-[1.4] text-cream">{q.question}</span>
                    {(q.quick ?? []).length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(q.quick ?? []).map((c) => {
                          const on = (stopAnswers[q.field] ?? '') === c
                          return (
                            <button key={c} type="button" aria-pressed={on}
                              onClick={() => setStopAnswers((a) => ({ ...a, [q.field]: on ? '' : c }))}
                              className={cn('min-h-11 rounded-full border px-[14px] py-2 text-[14px] font-medium transition-colors md:min-h-0',
                                on ? 'border-coral/50 bg-coral/[0.1] text-cream' : 'border-white/12 text-sand hover:border-white/25')}
                            >{c}</button>
                          )
                        })}
                      </div>
                    )}
                    <textarea rows={3} autoComplete="off" value={stopAnswers[q.field] ?? ''}
                      onChange={(ev) => setStopAnswers((a) => ({ ...a, [q.field]: ev.target.value }))}
                      className="ob-inp mt-2 w-full resize-none rounded-[12px] border border-white/10 bg-ink px-4 py-3 text-[16px] leading-[1.5] text-cream outline-none placeholder:text-label md:text-[15px]"
                      placeholder="Type your answer… long answers are fine" />
                  </label>
                ))}
              </div>
            )}
            {thinStop.retryAsks && (
              <button type="button" data-testid="qe-try-again" onClick={() => {
                // Her answers ride readiness_answers under each question's key.
                const given = Object.fromEntries(Object.entries(stopAnswers).filter(([, v]) => v.trim()))
                answersRef.current = { ...answersRef.current, ...given }
                rememberAnswers(buildKey(state), answersRef.current)
                setThinStop(null)
                started.current = false
                setError(null)
                setActive(0)
                setPct(6)
                setRetryNonce((n) => n + 1)
              }} className="btn-gradient mt-4 w-full">Try again</button>
            )}
            <p className="mt-3 text-xs leading-relaxed text-stone/80">No remix was used.</p>
            <button onClick={() => nav('/v2', { replace: true })} className="btn-ghost mt-6 w-full">Start over</button>
          </div>
        ) : contradiction ? (
          // ⚠️ THE SELL/NO-OFFER CONTRADICTION, SHOWN AS WHAT IT IS. Before this
          // it reached the writer as two opposing instructions in one prompt and
          // the model picked one, so the creator paid for a script that either
          // pitched nothing or sold something they had never told us about.
          <div className="rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[30px] text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-[rgba(255,179,71,0.12)]"><LogoMark size={22} /></span>
            <h2 className="mt-4 text-[26px] font-bold tracking-[-0.03em] md:text-[30px]">Nothing to sell yet</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone">{contradiction.message}</p>
            {contradiction.remedies.length > 0 && (
              <ul className="mt-4 space-y-1.5 text-left text-sm text-sand">
                {contradiction.remedies.map((r) => <li key={r}>· {r}</li>)}
              </ul>
            )}
            <p className="mt-3 text-xs leading-relaxed text-stone/80">No remix was used.</p>
            <button onClick={() => nav('/products')} className="btn-gradient mt-6 w-full">Open my Product Library</button>
            <button onClick={() => nav('/v2', { replace: true })} className="btn-board-ghost mt-3 w-full">Start over</button>
          </div>
        ) : gateWarn ? (
          // ⚠️ IT REPLACES THE PROGRESS BAR RATHER THAN SITTING BESIDE IT. The
          // requirement was that this "very apparently" limits bad results; a
          // note next to a spinner is read by nobody.
          <TalkingHeadWarning
            warning={gateWarn}
            busy={gateBusy}
            onPickAnother={() => { void answerGate('picked_another') }}
            onUseAnyway={() => { void answerGate('used_anyway') }}
          />
        ) : unusableRef ? (
          // NOT "We hit a snag" — nothing went wrong and nothing was charged. The
          // reference was read, measured, and judged the wrong shape to copy.
          // Saying so plainly is what stops a creator paying to find out.
          <div className="rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[30px] text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-[rgba(255,179,71,0.12)]"><LogoMark size={22} /></span>
            <h2 className="mt-4 text-[26px] font-bold tracking-[-0.03em] md:text-[30px]">We can’t follow that reference</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone">{unusableRef}</p>
            {/* The two ways out are the same whichever check refused, so they
                live here rather than in the per-cause sentence above. "Shorter"
                used to be here and is advice about only one of them. */}
            {/* ⚖️ THE WAY OUT DEPENDS ON THE CAUSE, AND ONLY HERE. For every
                other refusal another video really is the answer. When Twin's
                own reading budget is spent it is not: the next reference hits
                the identical wall, so sending someone off to re-pick videos
                would cost them an afternoon to learn what we already know. */}
            {lowSpeechAsk ? (
              // ⚖️ ITEM 24: THE SAME TWO WAYS OUT AS THE EARLY CHECK, for the
              // one class whose override rule is "always offered".
              <>
                <p className="mt-3 text-xs leading-relaxed text-stone/80">No remix has been used yet.</p>
                <button onClick={() => lowSpeechResolve.current?.('used_anyway')} className="btn-gradient mt-6 w-full">Use it anyway</button>
                <button onClick={() => lowSpeechResolve.current?.('picked_another')} className="btn-board-ghost mt-3 w-full">Pick another video</button>
              </>
            ) : unreadCause === 'read_unavailable' ? (
              <>
                <p className="mt-3 text-xs leading-relaxed text-stone/80">
                  No remix was used, and another link will not help — this is on
                  our side, not yours. You can build from your own idea now, or
                  come back later and use the link.
                </p>
                <button onClick={() => nav('/v2', { replace: true })} className="btn-gradient mt-6 w-full">Build from my own idea</button>
              </>
            ) : (
              <>
                <p className="mt-3 text-xs leading-relaxed text-stone/80">
                  No remix was used. Try another short-form video from TikTok,
                  Instagram or YouTube — or build from your own idea, with no
                  reference at all.
                </p>
                <button onClick={() => nav('/v2', { replace: true })} className="btn-gradient mt-6 w-full">Try a different reference</button>
              </>
            )}
          </div>
        ) : outOfRemixes ? (
          /* ⚠️⚠️ THE TRUE SENTENCE, AND THE ONE THING SHE CAN DO. This case used
             to fall through to the rescue poll and tell her the connection had
             dropped — a false statement that also hid the only actionable fact
             on the screen. Nothing was charged and no script is coming.
             ⚖️ THE SERVER'S WORDS, NOT OURS. `generate-blueprint` owns the copy
             because it is the only place that knows which earning routes are
             live; a second sentence written here would drift from it silently.
             ⚠️ AND THE BUTTON GOES TO THE PLAN, WHICH IS WHERE `startCheckout`
             LIVES. It does not promise a purchase completes: measured
             2026-09-13, zero profiles are on a paid plan and no billing webhook
             has ever fired, so "buy now" would be a claim this screen cannot
             support. It takes her to the page that can. */
          <div className="rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[30px] text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-coral/15"><LogoMark size={22} /></span>
            <h2 className="mt-4 text-[26px] font-bold tracking-[-0.03em] md:text-[30px]">You are out of remixes</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone">{outOfRemixes}</p>
            <p className="mt-3 text-xs leading-relaxed text-stone/80">
              No remix was used for this one, and nothing is still building.
            </p>
            <button
              onClick={() => nav('/settings?tab=plan')}
              className="btn-gradient mt-6 w-full"
            >See your plan</button>
            <button
              onClick={() => nav('/dashboard')}
              className="btn-ghost mt-2 w-full text-sm"
            >Back to dashboard</button>
          </div>
        ) : error ? (
          <div className="rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[30px] text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-coral/15"><LogoMark size={22} /></span>
            <h2 className="mt-4 text-[26px] font-bold tracking-[-0.03em] md:text-[30px]">We hit a snag</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone">{error}</p>
            {isVoiceIssue ? (
              <>
                <button onClick={() => nav('/brands')} className="btn-gradient mt-6 w-full">Set up your brand voice</button>
                <button onClick={() => nav('/v2', { replace: true })} className="btn-board-ghost mt-3 w-full">Try a different reference</button>
              </>
            ) : (
              <>
                {/* ⚖️ SAME BUILD KEY, SO A RETRY CANNOT CHARGE TWICE: the server
                    returns the build it already made for this key (0119). */}
                <button
                  onClick={() => { started.current = false; setError(null); setActive(0); setPct(6); setRetryNonce((n) => n + 1) }}
                  className="btn-gradient mt-6 w-full"
                >Try again</button>
                <button onClick={() => nav('/v2', { replace: true })} className="btn-board-ghost mt-3 w-full">Start over</button>
              </>
            )}
          </div>
        ) : (
          // Wait 2 · Making (Create board): ring with the real percent, the step
          // in progress, and the step list. Progress is local and honest: it
          // eases toward the next step and stops when the request is gone.
          <div className="flex flex-col gap-5">
            <div className="flex flex-col items-center gap-5 rounded-[20px] border border-white/[0.08] bg-[#131318] p-6 text-center md:flex-row md:p-[30px] md:text-left">
              <div className={`relative h-[130px] w-[130px] shrink-0 ${rescuing ? 'hidden' : ''}`} aria-hidden="true">
                <svg viewBox="0 0 130 130" className="h-full w-full -rotate-90">
                  <defs><linearGradient id="bld-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#65E5D8" /><stop offset="0.5" stopColor="#FF5B7B" /><stop offset="1" stopColor="#FFB347" /></linearGradient></defs>
                  <circle cx="65" cy="65" r="60" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
                  <circle cx="65" cy="65" r="60" fill="none" stroke="url(#bld-ring)" strokeWidth="3" strokeLinecap="round"
                    strokeDasharray={`${(shownPct / 100) * 377} 377`} className="transition-[stroke-dasharray] duration-200 ease-out" />
                </svg>
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1">
                  <LogoMark size={22} />
                  <span className="font-mono text-[26px] font-bold tabular-nums text-cream">{shownPct}%</span>
                </span>
              </div>
              <div className="flex min-w-0 flex-grow flex-col gap-2">
                <h1 className="m-0 flex items-center justify-center gap-2 text-[17px] font-semibold text-cream md:justify-start">
                  {!rescuing && <span className="ob-dots" aria-hidden="true"><span /> <span /> <span /></span>}
                  {rescuing ? 'Checking whether your script finished' : 'Building your video plan'}
                </h1>
                {/* ⚖️ THE LENGTH IS A DECISION, SO IT IS STATED — but not during
                    the rescue loop, where the only honest claim is that we are
                    asking the server what happened. */}
                {!rescuing && (
                  <p className="m-0 text-[13px] text-label">
                    Aiming for about {spokenTime(targetSec)}.
                  </p>
                )}
                <p className="m-0 text-[14px] text-sand-muted">
                  {/* ⚠️ During the rescue loop the honest sentence is that we are
                      looking, not that it failed and not that it is still writing. */}
                  {rescuing
                    ? 'We lost touch with the server. Checking whether your script finished — one moment.'
                    : echo}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
              <div className="flex min-w-0 flex-grow flex-col gap-4 rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[22px]">
                {/* Steps — done / active / pending */}
                <ul className={`m-0 flex list-none flex-col gap-[18px] p-0 ${rescuing ? 'hidden' : ''}`}>
                  {STEPS.map((s, i) => {
                    const done = i < active
                    const isActive = i === active
                    return (
                      <li key={i} className="flex items-start gap-3">
                        {done ? (
                          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-teal"><Check className="h-[14px] w-[14px] text-ink" /></span>
                        ) : isActive ? (
                          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-[rgba(255,91,123,0.15)]"><Loader2 className="h-[18px] w-[18px] animate-spin text-coral" /></span>
                        ) : (
                          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-white/[0.05] text-[12px] text-label">·</span>
                        )}
                        <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
                          <span className={cn('text-[15px]', done ? 'text-sand' : isActive ? 'font-semibold text-cream' : 'font-semibold text-label')}>{stepLabel(i, s.label)}</span>
                          {isActive && <span className="text-[13px] text-label">Working…</span>}
                          {done && <span className="text-[13px] text-teal-soft">Done</span>}
                        </span>
                      </li>
                    )
                  })}
                </ul>
                <p className="m-0 text-[13px] leading-[1.5] text-label">
                  {/* ROUND 4, 3.8: the wait is about WRITING, never the video's length,
                      and past 90 seconds she gets the honest state and a place to look. */}
                  {slow
                    ? <>Writing is taking longer than usual (over 90 seconds). Keep this page open; if it has not finished in a few minutes, check your <a href="/history" className="text-coral-soft underline underline-offset-2">Library</a> before trying again.</>
                    : 'Writing your script usually takes 30–60 seconds. Please keep this page open.'}
                </p>
                <button type="button" onClick={() => { cancelled.current = true; try { sessionStorage.removeItem(LAST_BUILD_SLOT) } catch { /* fine */ } nav('/v2', { replace: true }) }} className="btn-board-ghost self-start">
                  Cancel
                </button>
              </div>

              {/* ⚖️ RECOGNITION BEFORE THE SCRIPT — and only ever things they
                  actually said. Hidden during the rescue loop. */}
              {!rescuing && statedLines.length > 0 && (
                <div className="flex shrink-0 flex-col gap-3 rounded-[20px] border border-white/[0.08] bg-[#131318] p-5 md:p-[22px] lg:w-[420px]">
                  <p className="m-0 text-[12px] font-bold tracking-[.12em] text-amber">
                    {RECOGNITION_CITATION}
                  </p>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {statedLines.map((l) => (
                      <li key={l.text} className="text-[14px] leading-[1.5] text-cream">{l.text}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
