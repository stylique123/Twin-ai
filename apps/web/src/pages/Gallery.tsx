import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Wand2, Eye, Heart, X, ExternalLink } from 'lucide-react'
import { cardReasons, compareByFit, rankSignals, resolveCapabilities, type GalleryFacts, type NicheRelation, type ReferenceRequirements } from '../lib/api'
import '../styles/onboarding.css'
import '../styles/app.css'
import { useAuth } from '../context/AuthContext'
import {
  listGalleryItems, galleryForMe, listBrandVoices, logEvent, loadReferenceProfiles,
  projectShape, shapeSummary, shapeSummaryLine, shapeLabel,
  loadProductEntities, galleryCreatorView, emptyReferenceProfile,
  loadPreScriptBrief, assembleCreatorProfile, briefToProfileAnswers,
  DESIRED_FORMATS, remixOffer, mayPromiseRemix, type CreatorProfile, type DesiredFormat,
  type GalleryItem, type ReferenceProfile, type FillableEntity,
} from '../lib/api'
import { decideGallery } from '../lib/galleryDecisions'
import { creatorBucket } from '@twinai/shared'
import { cn } from '../lib/cn'

// Base niches we always seed the filter with. The live list GROWS beyond these
// as discovery brings in items tagged with new niches (see `knownNiches`).
const BASE_NICHES = ['Business', 'Fitness', 'Food', 'Education', 'Lifestyle', 'Beauty']

// Module-level thumbnail cache so navigating away and back to the gallery doesn't
// re-hit TikTok's oEmbed for every card again (survives component remounts).
const THUMB_CACHE = new Map<string, string>()

// Stale-while-revalidate caches: the gallery items + the creator's resolved niche
// survive remounts, so RE-OPENING the gallery paints instantly from cache (the
// "why does it take so long to open" fix) while a fresh fetch revalidates in the
// background. First-ever open still fetches; every subsequent open is immediate.
let COMMUNITY_CACHE: Card[] | null = null
let VOICE_CACHE: { niche: string; sub: string } | null = null

// A creator's real niche is almost never one of the bucket names ("Gen Z lifestyle
// and relatable comedy", "luxury resale", "virtual try-on for fashion brands"). We
// score their free-text niche against these keyword signals and pick the closest
// bucket, so the gallery opens on something RELEVANT instead of falling back to All.
const NICHE_SIGNALS: Record<string, string[]> = {
  Business: ['business', 'entrepreneur', 'founder', 'startup', 'marketing', 'sales', 'money', 'finance', 'ecommerce', 'e-commerce', 'commerce', 'agency', 'saas', 'b2b', 'resale', 'luxury', 'retail', 'shopify', 'returns', 'conversion', 'sell'],
  Fitness: ['fitness', 'gym', 'workout', 'health', 'wellness', 'nutrition', 'training', 'athlete', 'yoga', 'run', 'lifting', 'weight'],
  Food: ['food', 'recipe', 'cook', 'chef', 'baking', 'restaurant', 'meal', 'kitchen', 'snack', 'coffee', 'roast', 'espresso', 'cafe', 'barista', 'brew'],
  Education: ['education', 'learn', 'tutorial', 'explain', 'teach', 'science', 'history', 'study', 'how to', 'coding', 'developer', 'tech', 'software'],
  Lifestyle: ['lifestyle', 'vlog', 'travel', 'comedy', 'relatable', 'gen z', 'genz', 'funny', 'day in the life', 'routine', 'aesthetic', 'mom', 'dating', 'creator'],
  Beauty: ['beauty', 'makeup', 'skincare', 'skin', 'cosmetic', 'hair', 'nails', 'glow', 'try-on', 'try on', 'virtual try', 'fashion', 'style', 'outfit', 'wardrobe', 'grwm'],
}

// ── D7 OF THE CONSOLIDATION SPEC: "WHAT KINDS OF VIDEOS DO YOU WANT TO MAKE"
// MOVED HERE FROM ONBOARDING. ──────────────────────────────────────────────
//
// ⚠️ IT WAS ASKED AT THE WORST POSSIBLE MOMENT. Onboarding asked a creator to
// commit to a fixed answer about what they want to MAKE before they had seen
// a single example of what Twin can produce — the one moment they had the
// least basis to answer it. `desiredFormats` and `formatExploration` are
// still real, read fields (`compileCreatorProfile`, `DESIRED_FORMAT_PREMISE`
// in generate-blueprint) — nothing about the backend changed. This is a
// browsing filter, not a commitment: a creator can change their mind on
// every visit instead of being locked into a day-one guess.
//
// Same vocabulary as onboarding used to show (`DESIRED_FORMATS`), minus
// `recommend` — "let Twin suggest" is an abstention everywhere else and has
// nothing to filter FOR here. The labels are the Gallery's own words: they
// describe what a card LOOKS like ("a review", "a walk-and-talk") rather than
// what a creator wants to make, which is a different (if related) sentence.
// Derived from the shared union rather than retyped, so a new format added to
// `DESIRED_FORMATS` shows up here automatically (as "unlabelled" if nobody has
// filled in `FORMAT_LABEL` / `FORMAT_SIGNALS` yet) instead of silently
// vanishing from the Gallery filter.
const GALLERY_FORMATS: readonly DesiredFormat[] = DESIRED_FORMATS.filter(
  (f): f is DesiredFormat => f !== 'recommend',
)

// A total Record over `DesiredFormat` (including `recommend`, even though it
// is never offered as a chip) rather than a narrowed type — `DESIRED_FORMATS`
// is a plain string tuple with no per-member type to filter against, and a
// total map is what keeps this in sync with the shared union without a cast.
const FORMAT_LABEL: Record<DesiredFormat, string> = {
  talking_head: 'Talking to camera',
  educational: 'Explainers',
  founder: 'Behind the business',
  review: 'Reviews & comparisons',
  product: 'Product spotlights',
  story: 'Stories & experiences',
  opinion: 'Opinions & takes',
  pov: 'POV / skits',
  trend: 'Trends',
  walking: 'Walking & talking',
  recommend: '',
}

// ⚠️ BEST-EFFORT, NOT A TAXONOMY. Cards in this gallery (the curated FEATURED
// set and community submissions) carry no `format` column — retrofitting one
// onto every existing row is a migration this task does not need. The filter
// instead reads the same free text a creator already reads (`label`, `hook`,
// `why`), which is honest about what it can and cannot know: a card whose
// text does not mention any signal for the selected kind simply is not
// offered, rather than being guessed into a bucket it may not belong to.
const FORMAT_SIGNALS: Record<DesiredFormat, string[]> = {
  talking_head: ['talking', 'to camera', 'straight to camera', 'monologue'],
  educational: ['explain', 'teaches', 'how to', 'tutorial', 'breakdown', 'lesson'],
  founder: ['founder', 'business', 'behind the scenes', 'behind-the-scenes', 'factory', 'company'],
  review: ['review', 'comparison', 'verdict', 'unbox'],
  product: ['product', 'demo', 'showcase', 'spotlight'],
  story: ['story', 'day in', 'vlog', 'narrative', 'arc'],
  opinion: ['opinion', 'take', 'reacts', 'callout', 'stitch'],
  pov: ['pov', 'skit', 'bit', 'scene'],
  trend: ['trend', 'viral', 'current', 'right now'],
  walking: ['walk', 'walking', 'stroll'],
  recommend: [],
}

function cardMatchesFormat(c: { label: string; hook: string; why: string }, format: DesiredFormat): boolean {
  if (format === 'recommend') return true
  const blob = `${c.label} ${c.hook} ${c.why}`.toLowerCase()
  return (FORMAT_SIGNALS[format] ?? []).some((s) => blob.includes(s))
}

// Natural neighbors: when the creator's own niche is sparse, surface these next so
// the feed stays on-topic instead of going random. (The "related to my niche" ask.)
const RELATED_NICHE: Record<string, string[]> = {
  Business: ['Education', 'Lifestyle'],
  Fitness: ['Lifestyle', 'Beauty'],
  Food: ['Lifestyle', 'Education'],
  Education: ['Business', 'Lifestyle'],
  Lifestyle: ['Beauty', 'Business'],
  Beauty: ['Lifestyle', 'Fitness'],
}

// Niches "related" to mine for the for-you feed's middle tier. Curated neighbors for
// the base niches; for any FRESHLY DISCOVERED niche we derive neighbors by shared
// significant words, so a new niche still gets an on-topic related tier instead of
// none. e.g. "AI Virtual Try-On" relates to "Fashion Tech" / "Virtual Styling".
const RELATED_STOPWORDS = new Set(['and', 'the', 'for', 'of', 'a', 'to', 'in', 'on', 'with', 'your', 'my', 'ai'])
function relatedNiches(myNiche: string, known: string[]): string[] {
  if (RELATED_NICHE[myNiche]) return RELATED_NICHE[myNiche]
  const words = (s: string) =>
    new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !RELATED_STOPWORDS.has(w)))
  const mine = words(myNiche)
  if (!mine.size) return []
  return known
    .filter((n) => n !== myNiche)
    .map((n) => ({ n, overlap: [...words(n)].filter((w) => mine.has(w)).length }))
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 3)
    .map((x) => x.n)
}

// Resolve a creator's free-text niche to the closest KNOWN gallery niche: exact
// bucket name, else best keyword-signal score, else loose substring.
function resolveNiche(userNiche: string, known: string[]): string {
  const u = userNiche.trim().toLowerCase()
  if (!u) return ''
  const exact = known.find((n) => n.toLowerCase() === u)
  if (exact) return exact
  let best = ''
  let bestScore = 0
  for (const n of known) {
    const sig = NICHE_SIGNALS[n] ?? [n.toLowerCase()]
    // Longer keyword hits win, so a specific signal beats a generic one.
    const score = sig.reduce((s, k) => s + (u.includes(k) ? k.length : 0), 0)
    if (score > bestScore) { bestScore = score; best = n }
  }
  if (best) return best
  return known.find((n) => u.includes(n.toLowerCase()) || n.toLowerCase().includes(u)) ?? ''
}

interface Card {
  id: string; niche: string; platform: string; label: string; creator: string
  hook: string; why: string; reach: string; loves: string; accent: string; poster: string; url: string
  // 0106's assessment, when a card has one. Undefined for the curated FEATURED
  // set and null-valued for every scraped row nobody has looked at — the same
  // state, reached two ways, and neither is "requires nothing".
  requirements?: ReferenceRequirements | null
}

const FEATURED: Card[] = [
  { id: 'f1', niche: 'Business', platform: 'TikTok', label: 'Reply, reframe, reassure', creator: 'GaryVee', hook: 'Answers a follower’s “what about me?” with a calm age-reframe.', why: 'Uses a real comment as the cold open for instant relevance, flips anxiety into perspective. A loopable, share-because-it-helped structure.', reach: '32.2M', loves: '1.7M', accent: 'text-amber', poster: 'from-coral/35 via-ink2 to-ink', url: 'https://www.tiktok.com/@garyvee/video/7033061794172194053' },
  { id: 'f2', niche: 'Business', platform: 'TikTok', label: 'Aggressive motivational snippet', creator: 'GaryVee', hook: 'Provocative call-out: “if you’re 35, you’re a baby.”', why: 'A counter-intuitive jab stops the scroll fast. A humble anecdote earns trust, then the comforting payoff loops back to the hook line.', reach: '1.5M', loves: '111K', accent: 'text-teal', poster: 'from-teal/25 via-ink2 to-ink', url: 'https://www.tiktok.com/@garyvee/video/7528533857688243511' },
  { id: 'f3', niche: 'Fitness', platform: 'TikTok', label: 'Stitch callout to positivity', creator: 'Joey Swoll', hook: 'Reacts to a gym video, names the behavior, flips to a supportive lesson.', why: 'Borrowed footage gives instant context. The framing opens a loop, and the wholesome resolution drives comments and shares.', reach: '976K', loves: '157K', accent: 'text-coral', poster: 'from-coral/30 via-ink2 to-ink', url: 'https://www.tiktok.com/@thejoeyswoll/video/7649568372018941214' },
  { id: 'f4', niche: 'Food', platform: 'TikTok', label: 'Rapid pun gag', creator: 'Gordon Ramsay', hook: '“Boil ’em, mash ’em, stick ’em in a stew.” Instant, playful, fast.', why: 'A sub-12-second format with a familiar callback line. Brevity itself maximizes completion rate and re-watches.', reach: '1.3M', loves: '262K', accent: 'text-amber', poster: 'from-amber/30 via-ink2 to-ink', url: 'https://www.tiktok.com/@gordonramsayofficial/video/7647208311900671234' },
  { id: 'f5', niche: 'Food', platform: 'TikTok', label: 'Comedic cook and reaction', creator: 'Lynja', hook: 'Hyper-edited cooking bit with punchy text overlays and sound design.', why: 'Jump-cut comedy keeps a beat every 1-2 seconds so attention never resets. The personality makes a simple food clip endlessly re-watchable.', reach: '52M', loves: '1.8M', accent: 'text-teal', poster: 'from-amber/25 via-ink2 to-ink', url: 'https://www.tiktok.com/@cookingwithlynja/video/7322531619825257771' },
  { id: 'f6', niche: 'Education', platform: 'TikTok', label: 'Process reveal explainer', creator: 'Humphrey Yang', hook: 'Behind-the-scenes factory tour: how raw gold becomes products.', why: 'Curiosity-driven framing with a clear visual payoff each step. Satisfying, saveable, and easy to follow without sound.', reach: '4.3M', loves: '139K', accent: 'text-amber', poster: 'from-coral/25 via-ink2 to-ink', url: 'https://www.tiktok.com/@humphreytalks/video/7421658047539399967' },
  { id: 'f7', niche: 'Education', platform: 'TikTok', label: 'Authority insight clip', creator: 'Andrew Huberman', hook: '“What top performers do differently.” One specific takeaway.', why: 'Names a desirable outcome up front, delivers one concrete mechanism, keeps it short. The format that makes expert clips feel actionable.', reach: '116K', loves: '3.9K', accent: 'text-teal', poster: 'from-teal/30 via-ink2 to-ink', url: 'https://www.tiktok.com/@hubermanlab/video/7591981806514162974' },
  { id: 'f8', niche: 'Lifestyle', platform: 'TikTok', label: 'Travel vlog micro-story', creator: 'Lynja', hook: 'Fast, funny day-in-Italy vlog with tight cuts and a payoff bit.', why: 'A mini narrative arc in under 20 seconds: setup, escalation, punchline. Relentless pacing rewards a full watch and a re-watch.', reach: '32.8M', loves: '923K', accent: 'text-coral', poster: 'from-coral/25 via-ink2 to-ink', url: 'https://www.tiktok.com/@cookingwithlynja/video/7322137035152706858' },
]

const POSTER_BY_NICHE: Record<string, { accent: string; poster: string }> = {
  Business: { accent: 'text-amber', poster: 'from-coral/30 via-ink2 to-ink' },
  Fitness:  { accent: 'text-coral', poster: 'from-coral/25 via-ink2 to-ink' },
  Food:     { accent: 'text-amber', poster: 'from-amber/30 via-ink2 to-ink' },
  Education:{ accent: 'text-teal',  poster: 'from-teal/30 via-ink2 to-ink' },
  Lifestyle:{ accent: 'text-coral', poster: 'from-amber/25 via-ink2 to-ink' },
  Other:    { accent: 'text-teal',  poster: 'from-teal/25 via-ink2 to-ink' },
}

// Palette pool so EVERY niche gets a designed skin, not one shared default. Curated
// niches above keep their exact look; any freshly discovered niche is assigned a
// stable palette by hashing its name (same niche -> same skin every render).
const NICHE_PALETTES: { accent: string; poster: string }[] = [
  { accent: 'text-amber', poster: 'from-coral/30 via-ink2 to-ink' },
  { accent: 'text-coral', poster: 'from-coral/25 via-ink2 to-ink' },
  { accent: 'text-amber', poster: 'from-amber/30 via-ink2 to-ink' },
  { accent: 'text-teal',  poster: 'from-teal/30 via-ink2 to-ink' },
  { accent: 'text-coral', poster: 'from-amber/25 via-ink2 to-ink' },
  { accent: 'text-teal',  poster: 'from-teal/25 via-ink2 to-ink' },
  { accent: 'text-amber', poster: 'from-teal/20 via-ink2 to-ink' },
  { accent: 'text-coral', poster: 'from-coral/35 via-ink2 to-ink' },
]
function skinForNiche(niche: string): { accent: string; poster: string } {
  const curated = POSTER_BY_NICHE[niche]
  if (curated) return curated
  let h = 0
  for (let i = 0; i < niche.length; i++) h = (h * 31 + niche.charCodeAt(i)) >>> 0
  return NICHE_PALETTES[h % NICHE_PALETTES.length]
}

function fromDb(it: GalleryItem): Card {
  const skin = skinForNiche(it.niche)
  // A real "why it works" even when the community item shipped without one — so the
  // detail card always teaches the creator something, not just a view count.
  // ⚠️ THE BLURB PROMISES THE BUTTON, so where the button goes the promise goes.
  // On a card whose platform we have never been able to read, "Tap Remix and
  // TwinAI rebuilds its hook" describes something that will not happen.
  const fallbackWhy = mayPromiseRemix(it.platform)
    ? `A proven ${it.niche || 'niche'} format that earned real reach. Tap Remix and TwinAI rebuilds its hook, pacing and structure as an original in your voice — you keep the idea, not the footage.`
    : `A proven ${it.niche || 'niche'} format that earned real reach. Worth watching for the idea — Twin cannot rebuild this one yet.`
  return { id: it.id, niche: it.niche, platform: it.platform, label: it.title || 'Community pick', creator: it.creator || 'creator', hook: it.title || it.url, why: it.why || fallbackWhy, reach: it.reach || '·', loves: it.likes || '·', accent: skin.accent, poster: skin.poster, url: it.url,
    // Carried through as-is, INCLUDING the nulls. `?? null` rather than a
    // default: undefined and null both mean nobody has assessed this card, and
    // inventing `false` here would undo 0106's whole point one layer up.
    requirements: {
      requiresFilmingObjects: it.requires_filming_objects ?? null,
      requiresScreenRecording: it.requires_screen_recording ?? null,
    },
  }
}


// Diversity re-rank. The feed is still RELEVANCE-first (best `scoreOf` wins), but
// this stops it stacking the same creator or platform back-to-back — the "same three
// videos again and again / the same @handle twice" problem. Greedy: at each slot pick
// the highest-scored card that keeps variety; a creator's SECOND clip only appears
// after every other creator has had a turn, so handles never cluster.
function diversify(cards: Card[], scoreOf: (c: Card) => number): Card[] {
  const pool = [...cards].sort((a, b) => scoreOf(b) - scoreOf(a))
  const handle = (c: Card) => (c.creator || '').trim().toLowerCase()
  const totalCreators = new Set(pool.map(handle)).size
  const out: Card[] = []
  let usedCreators = new Set<string>()

  while (pool.length) {
    const prev = out[out.length - 1]
    // Try each rule in order of how much variety it preserves; take the first (=
    // highest-scored, since `pool` is score-sorted) card that satisfies it.
    const rules: Array<(c: Card) => boolean> = [
      (c) => !usedCreators.has(handle(c)) && !!prev && c.platform !== prev.platform,
      (c) => !usedCreators.has(handle(c)),
      (c) => !prev || handle(c) !== handle(prev),
      () => true,
    ]
    let idx = -1
    for (const ok of rules) { idx = pool.findIndex(ok); if (idx !== -1) break }
    const [picked] = pool.splice(idx, 1)
    out.push(picked)
    usedCreators.add(handle(picked))
    // Everyone's been shown once → open the next round so second clips can flow.
    if (usedCreators.size >= totalCreators) usedCreators = new Set()
  }
  return out
}

function ytId(url: string): string | null {
  const m = url.match(/[?&]v=([\w-]+)/) || url.match(/youtu\.be\/([\w-]+)/) || url.match(/shorts\/([\w-]+)/)
  return m ? m[1] : null
}

function reachNum(s: string): number {
  const m = s.trim().match(/^([\d.]+)\s*([KMB]?)/i)
  if (!m) return 0
  const n = parseFloat(m[1])
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] || '').toUpperCase() as 'K' | 'M' | 'B'] ?? 1
  return n * mult
}

// --- §7a's ranking ---------------------------------------------------------
// This replaced an "Opportunity Engine" that produced a personalized 0-100
// score from engagement rate, reach and niche fit, with a floor set so "even
// the floor reads as usable". It never reached the screen — it only ORDERED the
// feed, and its `tier` and `why` were computed and rendered nowhere — so it was
// not §1.2's "Attention Score 9.6" in front of a creator. It was still a
// confident weighted number nobody had measured, deciding what got seen first.
//
// `galleryRank.ts` replaces it with §7a's seven signals as checks, of which
// exactly ONE is computable from what a gallery card carries. That is a worse
// ranking by the standard of looking clever and a better one by the standard of
// being arguable — and the six it cannot compute now say what they need.
/** A card whose facts could not be derived. Not a mismatch — unknown, which the
 *  comparator sorts above a known cross-niche card. */
const UNKNOWN_FACTS: GalleryFacts = { nicheRelation: 'unknown', reach: null, likes: null }

/**
 * ⚠️ THE SAME VIDEO, UP TO 51 TIMES. `gallery_items` has no unique index on
 * `url` (only `gallery_items_pkey` on id and `gallery_pub_idx` on
 * visibility+created_at), and the ingest runs daily. Measured in production on
 * 2026-09-03: 13,765 rows over 5,318 distinct URLs — 8,447 duplicate rows
 * across 1,723 URLs, 1,602 of which repeat WITHIN one niche, worst offender 51
 * rows. Per-day the counts match exactly (280 rows / 280 URLs), so nothing
 * duplicates inside a run: it is the same URL re-discovered on a later day and
 * inserted again because nothing stops it.
 *
 * ⚖️ THIS IS THE READER-SIDE HALF ONLY, ON PURPOSE. Deduplicating the table
 * needs a migration that deletes 8,447 production rows, which is the owner's
 * call and not a thing to slip into a UI fix. Collapsing on read costs nothing
 * and stops a creator scrolling the same video 51 times today.
 *
 * The surviving row is the one carrying the most real content, because the
 * later re-ingest is often the thinner record. `fromDb` fills every display
 * field with a fallback, so richness has to be measured against those
 * fallbacks rather than against emptiness. Ties keep the FIRST row, so the
 * order the query returned is preserved wherever the rows say the same thing.
 */
export function dedupeByUrl<T extends {
  url: string; label: string; hook: string; creator: string; reach: string; loves: string
}>(cards: readonly T[]): T[] {
  const richness = (c: T) =>
    (c.label && c.label !== 'Community pick' ? 1 : 0) +
    (c.hook && c.hook !== c.url ? 1 : 0) +
    (c.creator && c.creator !== 'creator' ? 1 : 0) +
    (c.reach && c.reach !== '\u00b7' ? 1 : 0) +
    (c.loves && c.loves !== '\u00b7' ? 1 : 0)
  const best = new Map<string, T>()
  const order: string[] = []
  for (const c of cards) {
    const seen = best.get(c.url)
    if (seen === undefined) { best.set(c.url, c); order.push(c.url); continue }
    if (richness(c) > richness(seen)) best.set(c.url, c)
  }
  return order.map((u) => best.get(u)!)
}

/**
 * "For you" widens to the whole shelf when the creator's own niche tiers are too
 * thin to fill a page. That widening is CORRECT — an almost-empty page is worse
 * than a broad one — but it must not be silent: the tab still says "For you",
 * and a creator reading other people's niches deserves to know we widened.
 *
 * `widened` is only true when there was a narrower page to replace. Zero
 * relevant cards is not a widening, it is simply an unassessed shelf, and
 * saying "not enough in your niche" there would be a claim we cannot support.
 */
export function widenForYou<T>(
  relevant: readonly T[],
  all: readonly T[],
  min = 6,
): { cards: readonly T[]; widened: boolean } {
  if (relevant.length >= min) return { cards: relevant, widened: false }
  return { cards: all, widened: relevant.length > 0 }
}

export default function Gallery() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const [voiceNiche, setVoiceNiche] = useState(VOICE_CACHE?.niche ?? '')
  const [voiceSubNiche, setVoiceSubNiche] = useState(VOICE_CACHE?.sub ?? '')
  // The creator's real niche lives in their default BRAND VOICE (the handle scan),
  // not the onboarding quiz. Handle-based users have an empty profile.dna, which is
  // why the gallery was stuck on "All" and showed unrelated niches. Prefer the voice
  // niche; fall back to the quiz dna for older quiz-only users.
  // Multi-keyword matching: a brand is never one keyword. Resolve the niche from
  // the niche PLUS the audience + product/offer, so a vague niche still routes
  // correctly via its other signals (the "3-4 keywords, nearest if one misses" ask).
  const userNiche = [voiceNiche || profile?.dna?.niche, profile?.dna?.audience, profile?.dna?.product]
    .filter(Boolean).join(' ').trim()
  const userSubNiche = voiceSubNiche.trim()
  const [niche, setNiche] = useState<string>('All')
  // The board's tabs. Only tabs with real data behind them are offered: "Close
  // niches" needs a niche to be close TO and at least one card there; "Your own
  // videos" and "Saved" have no data source yet and are not shown.
  const [tab, setTab] = useState<'niche' | 'close'>('niche')
  // D7: the onboarding "what kinds of videos" question, now a browsing filter
  // instead of a signup commitment. `null` = no format filter (every card).
  // It sits where the board shows its sort line, in the same type.
  const [formatFilter, setFormatFilter] = useState<DesiredFormat | null>(null)
  const [q, setQ] = useState('')
  // Playbook format filter (no longer hijacks the search box — that left "hook"
  // stuck in search). null = no format filter.
  const [community, setCommunity] = useState<Card[]>(COMMUNITY_CACHE ?? [])
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({})
  const [showAll, setShowAll] = useState(false)
  const [detail, setDetail] = useState<Card | null>(null)
  // The account's capability defaults, or null while we have not read a voice.
  // NULL HERE MEANS "NOT LOADED", which `rankSignals` reports as not_checked —
  // distinct from a loaded voice that answered nothing, which it also reports as
  // not_checked but for a stated reason. Neither ever reads as "cannot".
  const [voiceFlags, setVoiceFlags] = useState<Record<string, boolean | null> | null>(null)
  // ⚠️ WHAT THEY SAID THEY WANT TO MAKE, WHICH THIS PAGE HAS NEVER READ.
  // `desiredFormats` has been collected since onboarding existed, assembled into
  // `preferredFormats` by profileAssembler, and consumed by galleryCreatorView --
  // and the call below passed `profile: null`, so the whole chain terminated in a
  // hardcoded literal. The format group has been dark in production the entire
  // time, which reads as a decision somebody made rather than a wire nobody
  // connected.
  //
  // ⚖️ `null` UNTIL IT LOADS, AND NEVER `{}`. A creator whose brief has not
  // arrived has not answered nothing -- we have not asked yet, and every rule
  // downstream treats those two differently.
  const [myProfile, setMyProfile] = useState<CreatorProfile | null>(null)
  // ⚠️ WHAT THE TRANSCRIPT PASS LEARNED, FOR THE CARDS ACTUALLY ON THIS PAGE.
  // Empty until it loads and empty forever for an unassessed library — which is
  // still most of it — and `decideGallery` treats a missing profile as "decide
  // nothing" rather than as a bad score.
  const [profiles, setProfiles] = useState<ReadonlyMap<string, ReferenceProfile>>(new Map())
  // ⚖️ THE CREATOR'S OWN LIBRARY, because "your products cover all 3" is a
  // statement about THEM. `null` while loading is not `[]`: an empty library is
  // an answer, and a loading one is not.
  const [entities, setEntities] = useState<FillableEntity[] | null>(null)

  useEffect(() => {
    listGalleryItems()
      .then((items) => {
        const cards = dedupeByUrl(items.filter((i) => i.visibility === 'public').map(fromDb))
        COMMUNITY_CACHE = cards
        setCommunity(cards)
        // ⚖️ ONE QUERY FOR THE WHOLE PAGE, AFTER the cards are on screen. The
        // assessment colours the ordering; it must never delay the gallery
        // appearing, and a page that waited for it would be slower than the one
        // it replaces for every card with no assessment yet.
        //
        // ⚠️ THAT USED TO SAY "the 97% of cards that have no assessment" AND
        // THAT NUMBER IS NOW WRONG. Measured 2026-09-09: 5,579 distinct public
        // gallery URLs, 1,772 with a profile (32%), 1,035 carrying a container
        // (18.6%). The unassessed share is 68%, not 97% — the corpus grew and
        // the comment did not. Left as a share rather than a figure, because a
        // number in a comment is a number that goes stale between releases.
        void loadReferenceProfiles(cards.map((c) => c.url))
          .then(setProfiles)
          .catch(() => { /* unassessed is the normal case; keep today's order */ })
      })
      .catch(() => { if (!COMMUNITY_CACHE) setCommunity([]) })
    // ⚠️ THE CREATOR'S LIBRARY, LOADED ONCE. `slotFill` matches against these,
    // and a failure must leave the gallery exactly as it is rather than empty
    // it: an enrichment that can break the page is not an enrichment.
    loadProductEntities()
      .then((rows) => setEntities(rows.map((e) => ({
        id: e.id, type: e.type, relationship: e.relationship, archivedAt: e.archivedAt ?? null,
      }) as FillableEntity)))
      .catch(() => setEntities([]))
    // Pull the creator's real niche from their default brand voice.
    listBrandVoices()
      .then((vs) => {
        const def = vs.find((v) => v.is_default && v.status === 'ready') ?? vs.find((v) => v.status === 'ready')
        const niche = def?.profile?.niche ?? ''
        const sub = def?.profile?.sub_niche ?? ''
        // `?? {}` and not `?? null`: a voice that loaded and answered nothing is
        // a DIFFERENT state from no voice at all, and only the first is "we
        // asked and they have not said".
        if (def) setVoiceFlags(def.default_capability_flags ?? {})
        // ⚖️ BEST-EFFORT, AND A FAILURE LEAVES THE GALLERY EXACTLY AS IT IS.
        // Losing a preference must never cost somebody the page: on any error
        // `myProfile` stays null, `preferredFormats` stays empty, and every
        // format rule skips -- which is precisely today's behaviour.
        if (def) {
          loadPreScriptBrief(def.id)
            .then((brief) => setMyProfile(assembleCreatorProfile({
              // ⚠️ NARROWED, NEVER CAST. The brief stores these as loose strings
              // because §8a requires every "Other" to carry free text, so
              // `audience` genuinely holds values that are not segments. A cast
              // would hand that free text downstream wearing the type of an
              // answer nobody gave -- the exact shape of the 'DENIED' as
              // PersonalUse bug that compiled and then failed a CHECK
              // constraint in production.
              answers: briefToProfileAnswers(brief),
              defaultCta: brief.defaultCta ?? null,
              now: new Date().toISOString(),
            })))
            .catch(() => {})
        }
        VOICE_CACHE = { niche, sub }
        if (niche) setVoiceNiche(niche)
        if (sub) setVoiceSubNiche(sub)
      })
      .catch(() => {})
  }, [])

  // ⚠️ OWNER AUDIT 2026-10-01: "For you" used to rank on gallery_items.niche,
  // which records whoever's search found a video, from the newest 200 rows only.
  // The read corpus (0258) now ranks the whole library by how close each video's
  // own sub-niche and topic are to hers. `brainMatch` says which level matched.
  const [brainMatch, setBrainMatch] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    if (!voiceNiche && !voiceSubNiche) return
    let alive = true
    void galleryForMe(voiceSubNiche, voiceNiche, creatorBucket(voiceNiche, voiceSubNiche)).then((rows) => {
      if (!alive || rows.length === 0) return
      const cards = rows.filter((r) => r.item.visibility === 'public').map((r) => fromDb(r.item))
      setBrainMatch(new Map(rows.map((r) => [r.item.url, r.match])))
      setCommunity((prev) => dedupeByUrl([...cards, ...prev]))
    }, () => {})
    return () => { alive = false }
  }, [voiceNiche, voiceSubNiche])
  const closeCount = useMemo(() => [...brainMatch.values()].filter((m) => m === 'sub_niche' || m === 'niche').length, [brainMatch])

  const all: Card[] = useMemo(() => [...FEATURED, ...community], [community])

  // The live niche universe = base set ∪ whatever niches discovery has added.
  const knownNiches = useMemo(
    () => Array.from(new Set([...BASE_NICHES, ...community.map((c) => c.niche).filter(Boolean)])),
    [community],
  )
  // The creator's own niche, resolved to a canonical chip (front-loaded + default).
  const myNiche = useMemo(() => resolveNiche(userNiche, knownNiches), [userNiche, knownNiches])
  // The creator's SPECIFIC sub-niche, surfaced ABOVE the broad niche when it exists
  // and resolves to its own distinct chip.
  const mySubNiche = useMemo(() => {
    const s = resolveNiche(userSubNiche, knownNiches)
    return s && s !== myNiche ? s : ''
  }, [userSubNiche, knownNiches, myNiche])
  // Open on the creator's sub-niche (most specific), else their niche.
  useEffect(() => {
    const open = mySubNiche || myNiche
    if (!open) return
    setNiche(open)
  }, [mySubNiche, myNiche])

  // Build each card's lowercased searchable text ONCE per gallery change, not on
  // every keystroke.
  const searchBlobs = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of all) m.set(c.id, `${c.niche} ${c.label} ${c.hook} ${c.why} ${c.creator}`.toLowerCase())
    return m
  }, [all])

  // Related niches depend only on the creator's niche + the known set, so memoize
  // them out of `shown` (which otherwise re-derives them on every keystroke/sort).
  const related = useMemo(() => relatedNiches(myNiche, knownNiches), [myNiche, knownNiches])

  // §7a's facts per card. The niche comparison is DISCRETE — the alternative is
  // a similarity float nobody can argue with — and reach is kept as a fact about
  // the reference, never as a signal about the fit.
  // The CREATOR's half of production-mode match. Resolved from the account
  // default only: the gallery is choosing a reference BEFORE a video exists, so
  // there is no per-video answer to prefer. `resolveCapabilities` still reports
  // three states, and `unset` stays unset.
  const creatorCapability = useMemo(() => {
    if (voiceFlags === null) return null
    const r = resolveCapabilities(null, voiceFlags)
    return {
      canFilmObjects: r.can_film_objects.value,
      canRecordScreen: r.can_record_screen.value,
    }
  }, [voiceFlags])

  const factsById = useMemo(() => {
    const fromBrain: Record<string, NicheRelation> = { sub_niche: 'same_sub_niche', niche: 'same_niche', bucket: 'related' }
    const relationOf = (c: Card): NicheRelation =>
      brainMatch.size > 0 ? (fromBrain[brainMatch.get(c.url) ?? ''] ?? 'unrelated')
      : !myNiche && !mySubNiche ? 'unknown'
      : c.niche === mySubNiche ? 'same_sub_niche'
      : c.niche === myNiche ? 'same_niche'
      : related.includes(c.niche) ? 'related'
      : 'unrelated'
    const m = new Map<string, GalleryFacts>()
    for (const c of all) {
      const reach = reachNum(c.reach)
      const likes = reachNum(c.loves)
      // reachNum returns 0 for an unparseable figure. 0 views and "we could not
      // read this card's reach" are different facts, and the comparator treats
      // an absent number as absent rather than as the smallest one.
      m.set(c.id, {
        nicheRelation: relationOf(c),
        creator: creatorCapability,
        requirements: c.requirements ?? null,
        reach: reach > 0 ? reach : null,
        likes: likes > 0 ? likes : null,
      })
    }
    return m
  }, [all, myNiche, mySubNiche, related, creatorCapability, brainMatch])

  const signalsById = useMemo(() => {
    const m = new Map<string, ReturnType<typeof rankSignals>>()
    for (const [id, f] of factsById) m.set(id, rankSignals(f))
    return m
  }, [factsById])

  // ⚠️ THE PROJECTION THE POLICY TAKES, BUILT AT LAST. Every rule in
  // `galleryPolicy` reads a `GalleryCreatorView` and until now nothing outside a
  // test produced one — the refusals and the seven priority groups had never run
  // on a real person.
  //
  // ⚖️ AND EVERY UNKNOWN STAYS UNKNOWN. A creator whose voice has not loaded has
  // `null` capabilities and no relationship, which makes each refusal SKIP; the
  // gallery they see is exactly today's.
  const me = useMemo(() => galleryCreatorView({
    profile: myProfile,
    capabilities: voiceFlags === null ? null : resolveCapabilities(null, voiceFlags),
    entities: entities ?? [],
  }), [myProfile, voiceFlags, entities])

  // ── THE SHAPE LIBRARY'S FIRST READER ──────────────────────────────────
  //
  // ⚠️ NO SECOND QUERY. `profiles` is already loaded for every card on this
  // page — one request, after the cards are on screen — so the shapes cost a
  // projection over data in memory. A separate fetch for the same rows would be
  // the kind of enrichment that makes the page slower than the one it replaced.
  //
  // ⚖️ AND `projectShape` IS A WHITELIST, WHICH IS THE WHOLE SAFETY ARGUMENT.
  // Every stored field carries `evidence` — the creator's own sentence, verbatim
  // — and there is no code path from evidence into a `ShapeRow`. Structures
  // and topics cross; text does not, by construction rather than by care.
  const shapesByCardId = useMemo(() => {
    const m = new Map<string, ReturnType<typeof projectShape>>()
    for (const c of all) {
      const p = profiles.get(c.url)
      m.set(c.id, p ? projectShape(p) : null)
    }
    return m
  }, [all, profiles])

  // ⚠️ COMPUTED OVER WHAT IS ON SCREEN, AND IT REFUSES BELOW ITS THRESHOLD.
  // At 18.6% container coverage a page of fifty cards carries about nine
  // shapes, and nine rows across sixteen container types is noise with a
  // confident sentence around it. `shapeSummary` returns null under
  // `MIN_SHAPES_FOR_A_CLAIM` and states its own n when it speaks.
  const shapeLine = useMemo(() => shapeSummaryLine(
    shapeSummary([...shapesByCardId.values()].filter((r) => r !== null)),
  ), [shapesByCardId])

  const decisions = useMemo(() => decideGallery({
    cards: all.map((c) => ({ id: c.id, url: c.url })),
    profiles,
    facts: factsById,
    me,
    entities: entities ?? [],
    // ⚠️ THE CARD'S OWN NICHE TRAVELS INTO THE BLANK PROFILE, so an unassessed
    // reference is still a reference about something rather than a nameless one.
    blank: (card) => emptyReferenceProfile(card.id, all.find((c) => c.id === card.id)?.niche ?? null),
  }), [all, profiles, factsById, me, entities])

  // ⚠️ THE WIDENING MUST SAY SO. When "For you" has fewer than six cards in the
  // creator's own niche tiers we fall back to the whole shelf — which is the
  // right behaviour, but it used to happen SILENTLY: the tab still said "For
  // you" and the creator read a page of other people's niches as if we had
  // chosen it for them. `widened` is that fact, and it has a reader below.
  // "Close niches": cards the read corpus placed in her wider category, else
  // cards whose niche label is a neighbour of hers. Real labels only — with no
  // niche of her own there is nothing to be close to, and the tab is not shown.
  const isClose = useMemo(() => (c: Card) => {
    const m = brainMatch.get(c.url)
    if (m) return m === 'bucket'
    return related.includes(c.niche)
  }, [brainMatch, related])
  const closeAvailable = useMemo(
    () => (!!myNiche || !!mySubNiche) && all.some((c) => isClose(c)),
    [all, isClose, myNiche, mySubNiche],
  )
  useEffect(() => { if (!closeAvailable && tab === 'close') setTab('niche') }, [closeAvailable, tab])

  const { cards: shown, widened } = useMemo(() => {
    let out = all
    let widened = false
    if (q.trim()) {
      const needle = q.trim().toLowerCase().replace(/^@/, '')
      out = out.filter((c) => (searchBlobs.get(c.id) ?? '').includes(needle))
    }
    const isForYou = tab === 'niche' && ((!!mySubNiche && niche === mySubNiche) || (!!myNiche && niche === myNiche))
    if (tab === 'close') out = out.filter(isClose)
    if (formatFilter) out = out.filter((c) => cardMatchesFormat(c, formatFilter))
    const brainRank = (c: Card) => {
      const m = brainMatch.get(c.url)
      return m === 'sub_niche' ? 0 : m === 'niche' ? 1 : m === 'bucket' ? 2 : 3
    }
    // The read corpus when it answered; the old search label only as a fallback.
    const rank = (c: Card) => brainMatch.size > 0 ? brainRank(c)
      : c.niche === mySubNiche ? 0 : c.niche === myNiche ? 1 : related.includes(c.niche) ? 2 : 3
    if (isForYou && brainMatch.size > 0) {
      // ⚠️ OWNER 2026-10-02: a candle creator was shown kids' crafts and optical
      // illusions to "fill" the page. When the read corpus has answered, "For
      // you" is ONLY what matched her words (0269) — a short honest page beats a
      // long irrelevant one. "All" is one tap away.
      out = out.filter((c) => rank(c) < 2)
    } else if (isForYou) {
      const w = widenForYou(out.filter((c) => rank(c) < 3), out)
      out = [...w.cards]
      widened = w.widened
    }
    // Order: the "for you" niche tier first, then §7a's comparator. `diversify`
    // wants a number, so the comparator's position in the sorted list becomes
    // one — the ranking itself stays a comparison rather than a score, and no
    // number derived here is ever shown.
    // ⚠️ A CARD THE CREATOR COULD NOT HONESTLY MAKE IS NOT OFFERED. The refusal
    // is not a hidden filter: the drawer says which one it was and why, and an
    // unassessed reference refuses nobody — which is still almost every card.
    const refused = new Set(decisions.refused.map((c) => c.id))
    out = out.filter((c) => !refused.has(c.id))
    // ⚖️ THE ASSESSED ORDER WHERE THERE IS ONE, TODAY'S COMPARATOR WHERE THERE
    // IS NOT. `decideGallery` runs `compareForCreator`, which SKIPS every
    // unknown and falls through to `compareByFit` — so a page of unassessed
    // cards sorts exactly as it does now, and that is what makes this safe to
    // ship before the batch finishes.
    const assessedRank = new Map(decisions.order.map((c, i) => [c.id, i]))
    const byFit = [...out].sort((a, b) => {
      const ra = assessedRank.get(a.id), rb = assessedRank.get(b.id)
      if (ra !== undefined && rb !== undefined) return ra - rb
      return compareByFit(factsById.get(a.id) ?? UNKNOWN_FACTS, factsById.get(b.id) ?? UNKNOWN_FACTS)
    })
    const place = new Map(byFit.map((c, i) => [c.id, byFit.length - i]))
    const relevanceOf = (c: Card) =>
      (isForYou ? (3 - rank(c)) * 1_000_000 : 0) + (place.get(c.id) ?? 0)
    return { cards: diversify(out, relevanceOf), widened }
  }, [all, myNiche, mySubNiche, niche, tab, isClose, formatFilter, q, searchBlobs, related, factsById, decisions, brainMatch])

  // Only the cards actually on screen need a thumbnail. YouTube thumbnails derive
  // straight from the video id; TikTok needs an oembed round-trip; Instagram keeps
  // the gradient fallback. Fetching only the visible slice (+ a cross-mount cache)
  // avoids a network request per card for the whole gallery on every visit.
  const visible = useMemo(() => (showAll ? shown : shown.slice(0, 10)), [shown, showAll])
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function fetchThumb(card: Card) {
      if (thumbnails[card.id]) return
      const cached = THUMB_CACHE.get(card.id)
      if (cached) {
        setThumbnails((prev) => ({ ...prev, [card.id]: cached }))
        return
      }
      const yt = ytId(card.url)
      if (yt) {
        const u = `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`
        THUMB_CACHE.set(card.id, u)
        setThumbnails((prev) => ({ ...prev, [card.id]: u }))
        return
      }
      if (!card.url.includes('tiktok.com')) return
      try {
        const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(card.url)}`, { signal })
        if (!res.ok) return
        const data = await res.json()
        if (data?.thumbnail_url) {
          THUMB_CACHE.set(card.id, data.thumbnail_url)
          setThumbnails((prev) => ({ ...prev, [card.id]: data.thumbnail_url }))
        }
      } catch { /* keep gradient fallback */ }
    }
    visible.forEach(fetchThumb)
    return () => controller.abort()
  }, [visible]) // eslint-disable-line react-hooks/exhaustive-deps

  // Deep-link into the Studio with the reference prefilled. Studio reads `ref`
  // from the query string, so pass it there (a `state` payload was silently
  // dropped, which left Studio empty when you clicked Remix).
  // ⚠️ THE DENOMINATOR `gallery_remix` NEVER HAD. Remixes were counted from the
  // first day; opens were not, so a reference nobody remixed was indistinguishable
  // from one nobody was ever shown. That is the difference between "creators
  // reject this format" and "this card is on page three" — opposite conclusions
  // from the same silence, and the ranking read the first one.
  //
  // ⚖️ THE OPEN, NOT THE IMPRESSION. A card scrolled past is not consideration
  // and logging every visible tile would drown the signal it is meant to
  // sharpen. Opening the detail is the cheapest act that means "I am thinking
  // about this one", and it is the honest denominator for a remix.
  //
  // Same fields as the remix event, deliberately: a funnel whose two ends carry
  // different facts cannot be joined on the thing that varies.
  const openDetail = (c: Card) => {
    void logEvent('gallery_opened', {
      url: c.url, niche: c.niche, creator: c.creator,
      niche_relation: factsById.get(c.id)?.nicheRelation ?? 'unknown',
    })
    setDetail(c)
  }

  const remix = (c: Card) => {
    // The remix-click is the core interaction signal — logging it builds the data
    // set that lets discovery graduate from content-based to collaborative filtering.
    // The niche RELATION is logged rather than a score: it is the comparison
    // the ranking actually made, and it stays readable a year from now.
    void logEvent('gallery_remix', {
      url: c.url, niche: c.niche, creator: c.creator,
      niche_relation: factsById.get(c.id)?.nicheRelation ?? 'unknown',
    })
    navigate(`/app?ref=${encodeURIComponent(c.url)}&from=gallery`)
  }

  // The board's card shows a title and a handle. Only real values: the
  // fallbacks `fromDb` fills in ("Community pick", "creator", "·") are absence.
  const titleOf = (c: Card) => (c.label && c.label !== 'Community pick' ? c.label : c.hook && c.hook !== c.url ? c.hook : '')
  const handleOf = (c: Card) => (c.creator && c.creator !== 'creator' ? c.creator : '')
  const viewsOf = (c: Card) => (c.reach && c.reach !== '·' ? c.reach : '')
  const tabs: { id: 'niche' | 'close'; label: string }[] = [
    { id: 'niche', label: 'Your niche' },
    ...(closeAvailable ? [{ id: 'close' as const, label: 'Close niches' }] : []),
  ]
  const notice = 'rounded-[12px] border border-[rgba(255,179,71,0.2)] bg-[rgba(255,179,71,0.07)] px-[14px] py-[11px] text-[13.5px] text-amber-soft'

  return (
    <main className="page-glow relative min-h-[100dvh] overflow-clip leading-[normal] text-cream">
      <div aria-hidden="true" className="ob-aur hidden md:block" style={{ left: -120, top: -160, width: 560, height: 560, borderRadius: 999, background: 'radial-gradient(circle, rgba(255,91,123,0.15), rgba(255,91,123,0) 65%)', animation: 'ob-drift1 16s ease-in-out infinite' }} />
      <div aria-hidden="true" className="ob-aur hidden md:block" style={{ right: -140, top: 300, width: 620, height: 620, borderRadius: 999, background: 'radial-gradient(circle, rgba(101,229,216,0.09), rgba(101,229,216,0) 65%)', animation: 'ob-drift2 20s ease-in-out infinite' }} />
      <div className="relative z-[1] mx-auto flex max-w-[1192px] flex-col gap-[14px] pb-7 pt-3 md:gap-[22px] md:px-14 md:py-12">
        <div className="pin d1 flex flex-col gap-1 px-5 md:flex-row md:items-end md:justify-between md:gap-4 md:px-0">
          <div className="flex flex-col gap-1 md:gap-2">
            <h1 className="m-0 text-[28px] font-bold tracking-[-0.03em] md:text-[36px]">Gallery</h1>
            <p className="m-0 text-[14px] text-sand-muted md:hidden">Doing well in your niche.</p>
            <p className="m-0 hidden text-[15px] text-sand-muted md:block">Videos doing well in your niche. Pick one and Twin writes your own version.</p>
          </div>
          <input
            type="text"
            aria-label="Search a topic or @creator"
            placeholder="Search a topic or @creator"
            value={q}
            onChange={(e) => { setShowAll(false); setQ(e.target.value) }}
            className="ob-inp hidden w-[280px] shrink-0 rounded-[11px] border border-white/[0.09] bg-[#111115] px-[14px] py-[11px] text-[14px] text-cream outline-none placeholder:text-stone md:block"
          />
        </div>

        <div className="pin d2 flex items-center gap-[7px] overflow-x-auto px-5 [scrollbar-width:none] md:gap-2 md:overflow-visible md:px-0" role="tablist" aria-label="Which videos">
          {tabs.map((t) => {
            const on = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => { setShowAll(false); setTab(t.id) }}
                className={cn(
                  'app-chip app-hit shrink-0 rounded-full border px-[13px] py-2 text-[13px] font-semibold md:px-[15px] md:py-[9px] md:text-[14px]',
                  on ? 'border-transparent bg-cream text-ink' : 'border-white/[0.1] bg-transparent text-sand-muted',
                )}
              >
                {t.label}
              </button>
            )
          })}
          <span className="grow" />
          <label className="relative hidden shrink-0 items-center gap-1 text-[13px] text-label md:flex">
            Kind of video:
            <select
              value={formatFilter ?? ''}
              onChange={(e) => { setShowAll(false); setFormatFilter((e.target.value || null) as DesiredFormat | null) }}
              className="app-hit cursor-pointer appearance-none bg-transparent font-bold text-sand-soft outline-none [field-sizing:content]"
            >
              <option value="" className="bg-ink2 text-cream">Any</option>
              {GALLERY_FORMATS.map((f) => (
                <option key={f} value={f} className="bg-ink2 text-cream">{FORMAT_LABEL[f]}</option>
              ))}
            </select>
          </label>
        </div>

        {tab === 'close' && brainMatch.size === 0 && related.length > 0 && (
          <div className={cn(notice, 'ob-pop mx-5 md:mx-0')} data-testid="gallery-close-notice">
            Close niches are included too: {related.join(', ')}.
          </div>
        )}
        {tab === 'niche' && brainMatch.size > 0 && closeCount < 12 && (
          <div className={cn(notice, 'mx-5 md:mx-0')} data-testid="gallery-thin-niche-notice">
            Twin has found {closeCount === 0 ? 'no videos' : closeCount === 1 ? 'one video' : `${closeCount} videos`} close to your niche so far.
            More are added as Twin reads new videos.
          </div>
        )}
        {widened && (
          <div className={cn(notice, 'mx-5 md:mx-0')} data-testid="gallery-widened-notice">
            Not enough in your niche yet, so this is the whole shelf.
          </div>
        )}
        {/* ⚠️ THE AGGREGATE, AND IT IS USUALLY ABSENT. `shapeSummaryLine`
            returns null below MIN_SHAPES_FOR_A_CLAIM, so on most pages this
            renders nothing at all. When it does speak it states its own sample. */}
        {shapeLine && (
          <p className="m-0 px-5 text-[12px] text-sand/70 md:px-0" data-testid="gallery-shape-summary">{shapeLine}</p>
        )}

        {shown.length === 0 ? (
          <div className="mx-5 rounded-[16px] border border-white/[0.07] bg-[#111115] p-12 text-center text-[14px] text-sand-muted md:mx-0">
            {formatFilter
              ? <>Nothing tagged as {FORMAT_LABEL[formatFilter].toLowerCase()} yet. <button type="button" className="underline" onClick={() => setFormatFilter(null)}>Clear that filter</button>.</>
              : 'Nothing here for that yet. Paste a video you love in Create.'}
          </div>
        ) : (
          <div className="pin d3 mx-5 grid grid-cols-2 gap-[10px] md:mx-0 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {visible.map((c) => {
              const thumb = thumbnails[c.id]
              const title = titleOf(c)
              const handle = handleOf(c)
              const views = viewsOf(c)
              const canRemix = remixOffer(c.platform)
              const cover = (
                <>
                  {thumb
                    ? <img src={thumb} alt="" className="app-kb absolute inset-0 h-full w-full object-cover object-[center_28%]" loading="lazy" />
                    : <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-gradient-to-t from-white/[0.06] via-transparent to-white/[0.03]" />}
                  <div className="app-scene" aria-hidden="true" />
                </>
              )
              return (
                <div key={c.id}>
                  {/* Phone (MGallery): the whole tile is the pick. */}
                  <button
                    type="button"
                    onClick={() => (canRemix.kind === 'offer' ? remix(c) : openDetail(c))}
                    aria-label={canRemix.kind === 'offer' ? `Make mine: ${title || 'this video'}` : `About ${title || 'this video'}`}
                    className="relative block aspect-[9/14] w-full touch-manipulation overflow-hidden rounded-[14px] bg-[#121216] text-left text-cream md:hidden"
                  >
                    {cover}
                    {views && <span className="absolute left-2 top-2 rounded-full bg-black/55 px-[7px] py-[3px] text-[12px] font-bold">▶ {views}</span>}
                    <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-gradient-to-b from-black/0 to-black/75 px-[10px] pb-[10px] pt-[30px]">
                      {title && <span className="line-clamp-3 text-[13px] font-bold leading-[1.25]">{title}</span>}
                      <span className="flex items-center justify-between gap-1 text-[12px] text-sand">
                        <span className="truncate">{handle ? `@${handle}` : ''}</span>
                        {canRemix.kind === 'offer' && <span className="shrink-0 rounded-[7px] bg-cream px-2 py-[3px] font-bold text-ink">Make mine</span>}
                      </span>
                    </div>
                  </button>

                  {/* iPad and desktop (Gallery board). */}
                  <div className="ob-lift hidden h-full flex-col overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#111115] md:flex">
                    <button
                      type="button"
                      onClick={() => openDetail(c)}
                      aria-label={`About ${title || 'this video'}`}
                      className="relative block aspect-[9/13] w-full touch-manipulation overflow-hidden bg-[#121216] text-left text-cream"
                    >
                      {cover}
                      {views && <span className="absolute left-[10px] top-[10px] rounded-full bg-black/55 px-2 py-[3px] text-[12px] font-bold">▶ {views}</span>}
                      {title && <span className="absolute inset-x-[10px] bottom-[10px] line-clamp-4 text-[13.5px] font-bold leading-[1.25] [text-shadow:0_2px_10px_rgba(0,0,0,0.9)]">{title}</span>}
                    </button>
                    <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-[10px]">
                      <span className="truncate text-[12.5px] text-label">{handle ? `@${handle}` : ''}</span>
                      {canRemix.kind === 'offer' && (
                        <button
                          type="button"
                          title="Remix in my voice"
                          onClick={() => remix(c)}
                          className="app-hit shrink-0 rounded-[8px] bg-cream px-[11px] py-[6px] text-[12.5px] font-bold text-ink"
                        >
                          Make mine
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {!showAll && shown.length > 10 && (
          <div className="flex justify-center px-5 md:px-0">
            <button type="button" onClick={() => setShowAll(true)} className="btn-board-ghost min-h-11">
              View all {shown.length}
            </button>
          </div>
        )}
      </div>

      {/* Card detail: why it works, the facts we have, and the pick. */}
      {detail && (() => {
        const c = detail
        const canRemix = remixOffer(c.platform)
        const sh = shapesByCardId.get(c.id)
        const reason = cardReasons(signalsById.get(c.id) ?? [])[0]
        return (
          <div className="fixed inset-0 z-50 grid place-items-center bg-ink/85 p-4 backdrop-blur-sm" onClick={() => setDetail(null)}>
            <div role="dialog" aria-modal="true" aria-label={titleOf(c) || 'Video'} className="relative max-h-[88dvh] w-full max-w-[560px] overflow-y-auto rounded-[18px] border border-white/[0.07] bg-[#111115] p-6 sm:p-7" onClick={(e) => e.stopPropagation()}>
              <button type="button" aria-label="Close" onClick={() => setDetail(null)} className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-lg text-stone"><X className="h-4 w-4" /></button>
              <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-[12px] font-bold uppercase tracking-widest text-cream">{c.platform}</span>
              {titleOf(c) && <h3 className="mt-3 pr-8 text-[18px] font-bold leading-snug text-cream">{titleOf(c)}</h3>}
              {c.hook && c.hook !== titleOf(c) && c.hook !== c.url && <p className="mt-1 text-[14px] text-sand-muted">{c.hook}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px] text-stone">
                {viewsOf(c) && <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> {viewsOf(c)}</span>}
                {c.loves && c.loves !== '·' && <span className="inline-flex items-center gap-1"><Heart className="h-3.5 w-3.5" /> {c.loves}</span>}
                {handleOf(c) && <span className="font-semibold text-sand">@{handleOf(c)}</span>}
                {sh?.container && <span>{shapeLabel(sh.container)}{sh.beatCount > 0 ? ` · ${sh.beatCount} beats` : ''}</span>}
              </div>
              {reason && <p className="mt-2 text-[12px] leading-snug text-stone">{reason}</p>}
              {decisions.byId.get(c.id)?.readiness && (
                <p className="mt-2 text-[12px] font-semibold leading-snug text-teal">{decisions.byId.get(c.id)!.readiness}</p>
              )}
              <div className="mt-4 rounded-[14px] border border-white/[0.08] bg-white/[0.02] p-4">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-stone">Why it works</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-sand">{c.why}</p>
              </div>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                {canRemix.kind === 'offer' ? (
                  <button type="button" title="Remix in my voice" onClick={() => { remix(c); setDetail(null) }} className="btn-board-light min-h-11 flex-1"><Wand2 className="h-4 w-4" /> Make mine</button>
                ) : (
                  /* ⚖️ Same sentence as the studio. One limit explained two
                     ways reads as two different problems. */
                  <p className="flex-1 self-center text-[12px] leading-snug text-stone">{canRemix.because}</p>
                )}
                <button type="button" onClick={() => window.open(c.url, '_blank', 'noopener,noreferrer')} className="btn-board-ghost min-h-11 flex-1"><ExternalLink className="h-4 w-4" /> Open original</button>
              </div>
            </div>
          </div>
        )
      })()}
    </main>
  )
}
