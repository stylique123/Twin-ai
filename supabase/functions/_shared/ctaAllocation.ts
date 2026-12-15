// GENERATED FROM packages/shared/src/script/ctaAllocation.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// HER CTAs, EACH IN ITS PLACE (owner 2026-10-04: "extract two, three of their
// CTAs, which they normally use — which one for product, which one for this —
// and allocate them in the right places").
//
// The voice scan already keeps 2-3 CTAs she actually says (`recurring_ctas`),
// but the writer saw them as one flat list and the close-fixer read only the
// typed `defaultCta` — which on the test account held a price list. Here each
// of her CTAs gets a JOB (shop, lead, follow, comment, save), and each video
// goal takes the CTA whose job fits it. Her words, never Twin's: nothing is
// generated, a goal with no fitting CTA of hers gets none.

export type CtaJob = 'shop' | 'lead' | 'follow' | 'comment' | 'save' | 'other'

const JOB_PATTERNS: Array<[CtaJob, RegExp]> = [
  ['lead', /\b(book|call|dm|message me|send me|email|apply|consult|work with me|sign up|join (?:my|the) (?:list|waitlist|newsletter|community)|free (?:guide|checklist|download)|download|text (?:me|join|the word|[a-z]+ to))\b/i],
  // Real creators, 13 Dec: "Check out the kit at compassrosetools.com" was 'other'; SaaStr's advice "buy it" was 'shop'.
  ['shop', /\b(shop|buy (?:mine|my|from me|it here|one here|now|yours)|order|grab (?:a|your|one)|links? (?:in|to|below)|in my bio|my (?:site|website|store|shop|app)|check(?:ed)? out (?:my|the \w+ at)|use code|discount|free shipping|restock|[a-z0-9-]+\.(?:com|co|io|net|org|shop|store))\b/i],
  ['comment', /\b(comment|tell me|let me know|drop (?:a|your)|in the comments)\b|\?\s*$/i],
  ['follow', /\b(follow|subscribe|stick around|stay tuned|part (?:two|2)|next (?:one|video)|more of this|find my|my (?:channel|series|playlist)|down below|over (?:there|on my)|watch (?:the full|my|on my))\b/i],
  ['save', /\b(save (?:this|it)|bookmark|share (?:this|it)|send this)\b/i],
]

/** The job a CTA of hers does. */
export function ctaJob(text: string): CtaJob {
  for (const [job, re] of JOB_PATTERNS) if (re.test(text)) return job
  return 'other'
}

/**
 * Could this be read out as her ask? Not a price list or a product spec (the
 * test account's CTA field held "12oz bag — $18 / 5lb bulk bag — $65 …").
 * Typed wording is trusted otherwise ("Try Twin free" is a real ask).
 */
export function looksLikeCta(text: unknown): boolean {
  const t = String(text ?? '').trim()
  if (t.length < 4 || t.length > 240) return false
  if ((t.match(/[$£€]\s?\d/g) ?? []).length >= 2 || t.split('\n').length > 2) return false
  return /[a-z]{3}/i.test(t)
}

/** A recurring CTA counts only when it names an action (the scan can mis-file a sentence). Real creators, 13 Dec: the
 *  scan also files her advice to viewers ("Get in a bigger room.", "Check your pump before you drive off") and template
 *  lines with a blank ("Comment [KEYWORD] and I'll send it to you."): neither is an ask she can end a video on. */
export function isHerAsk(text: unknown): boolean {
  return looksLikeCta(text) && !/\[[^\]]{1,30}\]|\{[^}]{1,30}\}|<[^>]{1,30}>/.test(String(text)) && ctaJob(String(text)) !== 'other' && !isHedgedCta(text)
}
const isAsk = isHerAsk

/** Owner 2026-10-05 (blind set 2 #2): "if you're just here for the beans"
 *  reads as an apology for the video. A recurring CTA hedged this way is not
 *  reused as the close. */
export function isHedgedCta(text: unknown): boolean {
  return /\bif you(?:'re| are)\s+(?:just|only)\s+here for\b/i.test(String(text ?? ''))
}

const OFFER_STOP = new Set(['with', 'your', 'that', 'this', 'from', 'call', 'will', 'help', 'plan', 'what', 'into'])
function offerWords(t: unknown): string[] {
  return [...new Set((String(t ?? '').toLowerCase().match(/[a-z0-9$][a-z0-9$-]{2,}/g) ?? []).filter((w) => !OFFER_STOP.has(w)))]
}

/**
 * Owner 2026-10-05 (blind set 2 #13, #15): a call's CTA said "let us build
 * your setup" and "pick the right brew bar setup call" — neither is what
 * the call is. A selling close describes the offer: it names the offer AND
 * carries at least two of its own words (price, length, what is covered).
 */
export function closeDescribesOffer(line: unknown, name: unknown, offer: unknown): boolean {
  const l = String(line ?? '').toLowerCase()
  const n = String(name ?? '').trim().toLowerCase()
  if (!n || !l.includes(n)) return false
  const own = offerWords(offer).filter((w) => !n.includes(w))
  if (own.length < 2) return true
  return own.filter((w) => l.includes(w)).length >= 2
}

/** An offer written as one spoken sentence, not a price list (blind set 3 #1, #3). */
export function offerIsSpeakable(offer: unknown): boolean {
  const o = String(offer ?? '').trim()
  return o.length > 0 && o.length <= 220 && !/\n/.test(o) && !/\s[—–-]\s*\$\d/.test(o) && !/\bIncludes:/i.test(o)
}

/** The close rewritten from her offer, in her ask's place. */
export function offerClose(name: string, offer: string, how: string): string {
  const o = offerBody(name, offer)
  const ask = offerHasPointer(offer) ? '' : how.trim()
  return `${name}: ${o}.${ask ? ` ${ask}` : ''}`
}

/** Where to get it, already said ("link in bio", "DM me", "on my site"). */
const POINTER = /\b(?:link (?:is )?in (?:my |the )?bio|in my bio|bio link|dm me|message me|send me a (?:message|dm)|on my (?:site|website|store|shop)|in my (?:store|shop)|at [a-z0-9-]+\.[a-z]{2,})\b/i
export function offerHasPointer(text: unknown): boolean {
  return POINTER.test(String(text ?? ''))
}

/** The ask to put after an offer: none when the offer or the script already points somewhere. */
export function closeAsk(offer: unknown, how: string, otherLines: readonly unknown[] = []): string {
  if (offerHasPointer(offer) || otherLines.some((l) => offerHasPointer(l))) return ''
  return how.trim()
}

// Words that start a sentence and are lowercased after "Name:"; anything else
// (a brand like "FlowDesk", a name like "Maya's") keeps its own casing.
const LOWER_OK = new Set('a an the free our my one two three every each get try save book join start your this these'.split(' '))

/** panel-current-3 (2026-10-13): "FlowDesk: flowDesk free 14-day trial". The
 *  offer's leading product name is dropped (the close already names it), and a
 *  first word is lowercased only when it is a common word. */
export function offerBody(name: string, offer: string): string {
  let o = offer.trim().replace(/[.\s]+$/, '')
  const n = name.trim()
  if (n && o.toLowerCase().startsWith(n.toLowerCase())) {
    const rest = o.slice(n.length).replace(/^(?:'s)?\s*[:,—–-]?\s*/, '')
    if (rest.split(/\s+/).filter(Boolean).length >= 2) o = rest
  }
  const first = o.split(/\s+/)[0] ?? ''
  return LOWER_OK.has(first.toLowerCase()) ? `${o.charAt(0).toLowerCase()}${o.slice(1)}` : o
}

/** Which jobs each goal wants, best first. */
const WANTS: Record<string, CtaJob[]> = {
  sell: ['shop', 'lead'],
  convert: ['shop', 'lead'],
  check_out_offer: ['shop', 'lead'],
  launch: ['shop', 'lead'],
  leads: ['lead', 'shop'],
  conversations: ['comment'],
  comment: ['comment'],
  followers: ['follow', 'save'],
  follow: ['follow', 'save'],
  personal_brand: ['follow', 'comment'],
  entertain: ['follow', 'comment', 'save'],
  share: ['save', 'follow'],
  educate: ['save', 'follow'],
  learn: ['save', 'follow'],
  authority: ['follow', 'save'],
}

export interface CtaPick { text: string; job: CtaJob }

/**
 * Her CTA for this video: the one she chose in Create, else the first of her
 * own CTAs (heard by the scan, confirmed by her) whose job the goal wants. Null
 * when she chose "No ask" or none of hers fits.
 */
const TOPIC_STOP = new Set('if your you are the and for with this that just here dream around stick follow more like love would absolutely link bio site website check out find'.split(' '))
const topicWords = (t: string) => (t.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !TOPIC_STOP.has(w))

/**
 * ⚠️ BATCH PART-14 (2026-10-04): "If starting a coffee cart is your dream,
 * stick around" closed a video about roasting. A CTA that names its own
 * subject ("if X is your dream") fits only a video about that subject.
 */
export function ctaFitsTopic(cta: string, topic: string): boolean {
  const m = cta.match(/\bif\s+(.{4,80}?)\s+(?:is|are)\s+your\b/i) ?? cta.match(/\bif you(?:'re| are)?\s+(?:into|planning|thinking about|starting)\s+(.{4,60})/i)
  if (!m || !topic.trim()) return true
  const want = new Set(topicWords(topic))
  return topicWords(m[1]!).some((w) => want.has(w) || [...want].some((t) => t.startsWith(w.slice(0, 5)) || w.startsWith(t.slice(0, 5))))
}

const SIGN_OFF_FILLER = new Set('okay alright gonna going really make keep today time thing things want need know good great them they then what when there their from have will some'.split(' '))

/**
 * Test account, 6 Dec 2026: her typed "Go clean your machine, okay?" asks for
 * nothing and closed a craft-fair video. A typed line with no ask words fits
 * only a video that shares one of its words; with no topic known it is trusted.
 */
function signOffFitsTopic(cta: string, topic: string): boolean {
  const own = topicWords(cta).filter((w) => !SIGN_OFF_FILLER.has(w))
  if (!own.length || !topic.trim()) return true
  const want = topicWords(topic)
  return own.some((w) => want.some((t) => t.startsWith(w.slice(0, 5)) || w.startsWith(t.slice(0, 5))))
}

/** A line with no ask word (a bare "?" is not one: "…, okay?") must fit the topic. */
export function ctaFitsVideo(cta: string, topic: string): boolean {
  return ctaJob(cta.replace(/\?\s*$/, '')) !== 'other' || signOffFitsTopic(cta, topic)
}

export function pickHerCta(
  goal: unknown,
  opts: { chosen?: string | null; recurring?: readonly unknown[] | null; topic?: string },
): CtaPick | null {
  // HER PICK IN CREATE (owner, 13 Dec): the CTA she chose for this video ends it, whatever the goal; null = "No ask".
  if (opts.chosen === null) return null
  const chosen = typeof opts.chosen === 'string' ? opts.chosen.replace(/\s+/g, ' ').trim() : ''
  if (chosen) return { text: chosen, job: ctaJob(chosen) === 'other' ? 'shop' : ctaJob(chosen) }
  const wants = WANTS[String(goal ?? '').toLowerCase()] ?? []
  if (!wants.length) return null
  const topic = opts.topic ?? ''
  // Her CTAs, as the scan heard them and she confirmed them: the first whose job the goal wants.
  const pool: CtaPick[] = (opts.recurring ?? []).filter(isAsk).filter((c) => ctaFitsTopic(String(c), topic) && ctaFitsVideo(String(c), topic)).map((c) => ({ text: String(c).trim(), job: ctaJob(String(c)) }))
  for (const job of wants) {
    const hit = pool.find((c) => c.job === job)
    if (hit) return { text: hit.text, job }
  }
  return null
}
