// GENERATED FROM packages/shared/src/cta.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// CTA vocabulary: what KIND of ask a line is (the mechanism), never the words.
//
// Her own endings are scanned from her videos (brand_voices.profile.recurring_ctas),
// confirmed on "This is you", picked per video in Create, and placed by
// script/ctaAllocation.ts (pickHerCta). The old typed `defaultCta`, the
// goal-generated "Follow for more" lines and the Settings CTA area were removed
// (13 Dec 2026): nothing may write a sentence into her mouth here.
//
// Live: `CTA_MECHANISMS` (referenceExtraction, shapeLibrary), the two mechanism
// maps (goalFromCta, profileAssembler) and `ctaMechanismIn` / `isTemplateCta`
// (recordingScriptAdapter).

import type { VideoGoal } from './videoIntent.js'
import type { BriefGoal } from './preScriptBrief.js'

/** What the viewer is asked to do. Twin may decide this. */
export const CTA_MECHANISMS = [
  'follow', 'comment', 'share', 'save', 'link', 'book', 'buy',
] as const
import { blockingSlots } from './containerResolution.js'

export type CtaMechanism = (typeof CTA_MECHANISMS)[number]

/** ⚠️ A STRATEGY, NOT A SENTENCE. The goal decides what KIND of ask fits; it
 *  never decides the words, which is the boundary the whole module defends. */
// ⚠️ `Record<VideoGoal, …>` IS DELIBERATE AND IT ALREADY EARNED ITS KEEP. I first
// wrote this against a goal list I had assumed — awareness, community — and the
// real enum has neither. An index signature would have compiled and returned
// undefined for every real goal, so every video would have fallen through to the
// no-mechanism branch and silently lost its CTA. The exhaustive record makes a
// wrong guess a type error instead of a quiet blank.
export const MECHANISM_FROM_GOAL: Record<VideoGoal, CtaMechanism> = {
  followers: 'follow',
  authority: 'follow',
  educate: 'save',
  conversations: 'comment',
  leads: 'book',
  sell: 'link',
  entertain: 'share',
  personal_brand: 'follow',
}

// ── DOES THIS SENTENCE ALREADY ASK THE VIEWER FOR SOMETHING? ──────────────
//
// ⚠️ TWO PRODUCTION RUNS, BOTH ON @theofferingmicrobakery. The recorder showed
// "Scene 6 · about 1.5s · no beat length planned" carrying the words "Follow for
// more" — on scripts that contain no such line anywhere. Neither blueprint had
// a beat named CTA: both ended on a beat named `Payoff` that already asked
// ("Tell me in the comments, what is the one scent note…" / "…I will see you in
// the next video"), each with a planned target of 9 and 12 seconds.
//
// `recordingScriptAdapter` looked for a CTA by SECTION NAME only, found none,
// and appended a generic ending of its own — unplanned, so no beat length, and
// 1.5 seconds long by estimate. Every word on that card was true and the scene
// should not have existed.
//
// ⚖️ SO THE ASK IS RECOGNISED BY WHAT IT ASKS, not by what the writer labelled
// it. The vocabulary is `CTA_MECHANISMS`, which already exists and is already
// what the rest of this module reasons in — a second private list of "ending
// phrases" is how two parts of one system come to disagree about whether a
// script has an ending.
//
// ⚠️ ORDER IS COMMERCE-FIRST AND NOT ALPHABETICAL. "Comment SAUCE and I'll send
// the link" is two mechanisms in one line, and reading it as a comment prompt
// loses the fact that it is a sale — which is the reading that carries a
// disclosure obligation.
// ⚠️ WIDENED AGAINST THE REAL CORPUS, AND THE FIRST VERSION MISSED 71% OF IT.
// Measured over all 47 stored `recurring_ctas` sets: the original patterns
// recognised an ask on 12 of 42 non-empty accounts. The candle maker's own
// ending — "I'll put the link for it right down here" — was a miss, so was
// "link in the description", "Book a demo", "Join our newsletter" and
// "smash that subscribe button". A rule that fires on a third of accounts is
// not a rule, it is a coincidence, and I shipped it as one.
//
// ⚖️ THE MISSES THAT REMAIN ARE CORRECT MISSES. "Do the work", "Take a deep
// breath", "Lock it in", "Let's get into them" are sign-offs, not asks. Widening
// until everything matches would make the detector meaningless — the point is to
// tell an ask from an ending, and some endings ask for nothing.
const MECHANISM_PATTERNS: ReadonlyArray<{ mechanism: CtaMechanism; test: RegExp }> = [
  { mechanism: 'buy', test: /\b(use (my|the) code|discount code|promo code|shop (now|here|the|smarter)|order (now|yours|here)|buy (it|now|yours|here|your first)|grab (yours|one|this)|pre-?order|try it (now|free|for free|before you buy)|sign up now)\b/i },
  { mechanism: 'link', test: /\b(link ?s? (in|down|below|is in)|in bio|linkinbio|swipe up|check the link|the link i (left|dropped)|put the link|tap the (product )?link|link in the description)\b/i },
  { mechanism: 'book', test: /\b(book (a|your|the) (call|slot|appointment|consult|demo)|dm me|message me|message the number|get in touch|work with me|apply (now|here|to)|to apply|enquire|contact us|connect with us|schedule a (live )?demo|join our newsletter)\b/i },
  { mechanism: 'save', test: /\b(save (this|it|for later|karlo)|bookmark|keep this|come back to this)\b/i },
  { mechanism: 'share', test: /\b(send this to|share (this|it) with|share to your story|tag (someone|a friend|that friend|a woman)|show this to|share this)\b/i },
  { mechanism: 'comment', test: /\b(comment|drop (a|an|your)|tell me|let me know|what do you think)\b/i },
  // ⚠️ A DIRECT QUESTION TO THE VIEWER IS AN ASK, and it took a real creator's
  // CTA to show it. The bakery's own recurring ending is "have you ever thought
  // about starting a small business?" — no imperative, no keyword, and the
  // whole point of the sentence is to get an answer. A detector that missed it
  // would have refused her own line and ended her script on nothing.
  //
  // ⚖️ IT MUST ADDRESS THE VIEWER AND END IN A QUESTION MARK. A rhetorical
  // question about a third party ("why does bread collapse?") asks the audience
  // for nothing, and treating it as an ending is the defect one row up.
  { mechanism: 'comment', test: /\byou(r|rs)?\b[^?]*\?\s*$/i },
  { mechanism: 'follow', test: /\b(follow (for|me|my|him|her|the)|give me a follow|hit follow|subscribe|see you in the next|part \d)\b/i },
]

/**
 * The thing this line asks the viewer to do, or null if it asks nothing.
 *
 * ⚠️ NULL IS A REAL ANSWER AND MUST STAY CHEAP. Most sentences in a script ask
 * for nothing, and a detector that finds an ask everywhere would suppress the
 * generated ending on scripts that genuinely have none.
 */
export function ctaMechanismIn(text: string | null | undefined): CtaMechanism | null {
  const t = String(text ?? '').trim()
  if (t === '') return null
  return MECHANISM_PATTERNS.find((m) => m.test.test(t))?.mechanism ?? null
}

/**
 * Is this stored ending a TEMPLATE rather than a sentence she can read aloud?
 *
 * ⚖️ MEASURED: 2 of the 47 stored `recurring_ctas` sets carry one, and both are
 * the same shape — "Comment [KEYWORD] and I will send you a short, simple
 * routine to get started." The extraction is CORRECT: she really does end that
 * way, with a different word in the slot each time. What is wrong is handing the
 * template to her as the line itself, which is how "[KEYWORD]" reached a
 * teleprompter as a filmable line with an Edit button beside it.
 *
 * ⚖️ SO THIS IS NOT A REASON TO DROP THE STORED VALUE. `goalFromCtas` reads the
 * same field to infer what she is mostly doing, and a template answers that
 * question perfectly well — the mechanism is right there in "Comment". Only the
 * two surfaces that put the WORDS in front of her are wrong, and only those two
 * call this.
 *
 * ⚠️ ONE AUTHORITY FOR WHAT A SLOT IS, AND IT IS `containerResolution`. A second
 * bracket regex living here would be the same rule with two owners, and the next
 * person to widen one would not know to widen the other. A declared clip
 * (`[SHOW: …]`) is deliberately NOT a slot there, and that is right here too: it
 * is a shooting instruction, not an unfilled blank.
 */
export function isTemplateCta(text: string | null | undefined): boolean {
  const t = String(text ?? '').trim()
  if (t === '') return false
  return blockingSlots(t, null).length > 0
}

/** What a creator whose endings use this mechanism is mostly doing.
 *
 *  ⚠️ NOT THE INVERSE OF `MECHANISM_FROM_GOAL`, and it cannot be: three goals
 *  map to `follow` there, so inverting would have to pick one and would state a
 *  priority nobody expressed. This is its own judgement, in the safe direction —
 *  the broadest goal each mechanism is evidence for. */
export const GOAL_FROM_MECHANISM: Record<CtaMechanism, BriefGoal> = {
  buy: 'sell',
  link: 'sell',
  book: 'leads',
  save: 'educate',
  share: 'followers',
  comment: 'followers',
  follow: 'followers',
}

