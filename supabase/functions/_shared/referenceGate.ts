// GENERATED FROM packages/shared/src/script/referenceGate.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// THE REFERENCE GATE (owner, 12 Dec): a video she pastes (or picks from the
// gallery) is used only when it is a short talking head in English. Everything
// else is refused with a screen that says why and what to paste instead.
//
// ONE SOURCE. The worker imports this file through @twinai/shared; the edge
// (ingest-reference) gets a generated copy in supabase/functions/_shared.
// The phone/laptop screens read REFERENCE_REFUSAL_TEXT. Designs: phone canvas
// 3.13–3.20, laptop/iPad canvas row "A video you liked that Twin cannot use".
//
// REPLACES the old partial checks: the "use it anyway" talking-head warning,
// the "use it anyway" low-speech warning, and the 180 s reference bound that
// let a too-long video through.

/** Twin's longest video (lengths are 30 / 60 / 90). A reference may not be longer. */
export const REFERENCE_MAX_SEC = 90

/** The visual pass's primaryMode values that count as a talking head (same rule as 0320's gallery). */
export const TALKING_HEAD_MODES: readonly string[] = ['talking_head']

/** Deep-read results that already say "not usable" (corpus_deep_reads.status, 0315/0320). */
const DEEP_READ_REFUSED: Readonly<Record<string, ReferenceRefusal>> = {
  not_talking_head: 'not_talking_head',
  no_speech: 'no_speech',
  not_english: 'not_english',
}

export type ReferenceRefusal =
  | 'too_long'
  | 'not_talking_head'
  | 'not_english'
  | 'no_speech'
  | 'private'
  | 'not_one_video'
  | 'unsupported_site'
  | 'read_failed'

export const REFERENCE_REFUSALS: readonly ReferenceRefusal[] = [
  'too_long', 'not_talking_head', 'not_english', 'no_speech',
  'private', 'not_one_video', 'unsupported_site', 'read_failed',
]

export function isReferenceRefusal(v: unknown): v is ReferenceRefusal {
  return typeof v === 'string' && (REFERENCE_REFUSALS as readonly string[]).includes(v)
}

/**
 * What we know about a reference. Every field is optional: an unknown fact
 * never refuses a video (a broken check must never block a good one).
 */
export interface ReferenceGateFacts {
  durationSec?: number | null
  /** Speech language code from the transcript (e.g. "en"). */
  language?: string | null
  /** Spoken words in the transcript. */
  words?: number | null
  /** The early look's verdict (judgeFit in gate/talkingHeadFit). Only 'does_not_fit' refuses. */
  earlyFit?: 'fits' | 'does_not_fit' | 'unsure' | null
  /** reference_content_profiles.visual_profile.primaryMode.value */
  primaryMode?: string | null
  /** The visual pass says the video needs a screen recording. */
  requiresScreenRecording?: boolean | null
  /** corpus_deep_reads.status for the same video, when it is a gallery video. */
  deepRead?: string | null
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

/** Under this many words, or this few per minute, nobody is really talking (same floor the reference check always used). */
export const REFERENCE_MIN_WORDS = 20
export const REFERENCE_MIN_WORDS_PER_MINUTE = 30

// ── THE EARLY LOOK (moved from gate/talkingHeadFit.ts) ─────────────────────
// Is this a video of someone talking to the camera? Answered from a few
// frames before transcription; `does_not_fit` refuses, `unsure` never does.

/** What one early look at a few frames can honestly answer.
 *
 *  ⚠️ EVERY FIELD IS NULLABLE AND null MEANS "WE DO NOT KNOW". It does NOT mean
 *  no and it does NOT mean zero. Absent is not zero — a missing answer that got
 *  read as `false` would turn Twin's silence into Twin's accusation. */
export interface EarlyLook {
  /** Is at least one person speaking towards the camera? */
  someoneTalkingToCamera: boolean | null
  /** How many real people are visible at all. */
  peopleOnCamera: 'none' | 'one' | 'multiple' | null
  /** Drawings, cartoons or animation rather than filmed people. */
  looksAnimated: boolean | null
  /** How many frames this answer was actually derived from.
   *
   *  ⚠️ ZERO IS NOT A LOOK. If nothing was sampled, every field above is an
   *  invention, and the verdict must be `unsure` no matter how confident the
   *  other fields read. */
  framesLookedAt: number
}

export type FitVerdict = 'fits' | 'does_not_fit' | 'unsure'

/** Why we said what we said. Stored with every override so a later reader can
 *  ask "which reason was Twin wrong about most often" rather than "how often was
 *  Twin wrong", which is a number nobody can act on. */
export type FitReason =
  | 'NOTHING_LOOKED_AT'
  | 'ANIMATED'
  | 'NOBODY_ON_CAMERA'
  | 'NOBODY_TALKING_TO_CAMERA'
  | 'TALKING_TO_CAMERA'
  | 'CANNOT_TELL'

export interface FitDecision {
  verdict: FitVerdict
  reason: FitReason
  /** How many frames the verdict was actually derived from.
   *
   *  Zero frames is never a verdict (see judgeFit). */
  framesLookedAt: number
}

/** ⚠️ ORDER IS THE RULE, NOT AN IMPLEMENTATION DETAIL. Each branch below is
 *  tried before the next, and the sequence is the definition:
 *
 *    1. nothing looked at   -> unsure. We have no evidence at all.
 *    2. animated            -> does not fit. There is no person to learn from,
 *                              however much talking the drawing appears to do.
 *    3. nobody on camera    -> does not fit. Text-on-screen, b-roll, a montage.
 *    4. talking to camera   -> decided by that answer alone, yes or no.
 *    5. anything still null -> unsure.
 *
 *  ⚖️ TWO PEOPLE TALKING TO CAMERA STILL FITS. An interview or a two-hander is
 *  people talking, which is the thing Twin learns from; it is a skit that is
 *  excluded, and what makes a skit a skit is that nobody addresses the camera.
 *  Excluding `multiple` outright would have refused podcasts to catch sketches. */
export function judgeFit(look: EarlyLook): FitDecision {
  // ⚠️ THE COUNT IS CHECKED BEFORE IT IS TRUSTED, and checked for FINITENESS,
  // not merely for truthiness: NaN < 1 is false, so a bare `< 1` test would let
  // a NaN through as a real look.
  const frames = look.framesLookedAt
  if (typeof frames !== 'number' || !Number.isFinite(frames) || frames < 1) {
    return { verdict: 'unsure', reason: 'NOTHING_LOOKED_AT', framesLookedAt: 0 }
  }
  if (look.looksAnimated === true) {
    return { verdict: 'does_not_fit', reason: 'ANIMATED', framesLookedAt: frames }
  }
  if (look.peopleOnCamera === 'none') {
    return { verdict: 'does_not_fit', reason: 'NOBODY_ON_CAMERA', framesLookedAt: frames }
  }
  if (look.someoneTalkingToCamera === true) {
    return { verdict: 'fits', reason: 'TALKING_TO_CAMERA', framesLookedAt: frames }
  }
  if (look.someoneTalkingToCamera === false) {
    return { verdict: 'does_not_fit', reason: 'NOBODY_TALKING_TO_CAMERA', framesLookedAt: frames }
  }
  return { verdict: 'unsure', reason: 'CANNOT_TELL', framesLookedAt: frames }
}

/** The first reason this reference cannot be used, or null when it can. */
export function refuseReference(f: ReferenceGateFacts): ReferenceRefusal | null {
  if (num(f.durationSec) && f.durationSec > REFERENCE_MAX_SEC) return 'too_long'
  const deep = f.deepRead ? DEEP_READ_REFUSED[f.deepRead] : undefined
  if (deep) return deep
  if (f.requiresScreenRecording === true) return 'not_talking_head'
  if (typeof f.primaryMode === 'string' && f.primaryMode && !TALKING_HEAD_MODES.includes(f.primaryMode)) return 'not_talking_head'
  if (f.earlyFit === 'does_not_fit') return 'not_talking_head'
  const lang = typeof f.language === 'string' ? f.language.trim().toLowerCase() : ''
  if (lang && !(lang === 'en' || lang === 'english' || /^en[-_]/.test(lang))) return 'not_english'
  if (num(f.words)) {
    if (f.words < REFERENCE_MIN_WORDS) return 'no_speech'
    if (num(f.durationSec) && f.durationSec > 0 && (f.words * 60) / f.durationSec < REFERENCE_MIN_WORDS_PER_MINUTE) return 'no_speech'
  }
  return null
}

export interface RefusalText {
  /** Short chip under the link. */
  chip: string
  title: string
  why: string
  /** "Paste this instead" lines. */
  instead: string[]
  /** The main button. */
  cta: string
}

/** Copy for each refusal screen (phone canvas 3.13–3.20). */
export const REFERENCE_REFUSAL_TEXT: Record<ReferenceRefusal, RefusalText> = {
  too_long: {
    chip: 'Over 90 seconds',
    title: 'This video is over 90 seconds.',
    why: 'Twin makes videos up to 90 seconds, so it learns best from one that is short too.',
    instead: ['A video that runs 90 seconds or less', 'Tip: most reels and TikToks are under a minute'],
    cta: 'Paste another link',
  },
  not_talking_head: {
    chip: 'Not a talking head',
    title: "This isn't a talking-head video.",
    why: 'Twin only makes videos where you talk straight to the camera. This one looks like a skit, product shots, a screen recording or b-roll.',
    instead: ['One person speaking straight to the camera', 'A story, an opinion or a how-to'],
    cta: 'Paste another link',
  },
  not_english: {
    chip: 'Not in English',
    title: "This video isn't in English.",
    why: 'Twin writes your scripts in English, so it learns from videos in English.',
    instead: ['A talking-head video in English'],
    cta: 'Paste another link',
  },
  no_speech: {
    chip: 'Almost no talking',
    title: "We couldn't hear anyone talking.",
    why: 'This one is mostly music or silence, so there is no talking for Twin to learn from.',
    instead: ['A video where someone talks to the camera for most of it'],
    cta: 'Paste another link',
  },
  private: {
    chip: "Can't open it",
    title: "We can't open this video.",
    why: "It is private, deleted, or the account blocks people it doesn't know.",
    instead: ['A public video', 'Or copy the link again from the app, then paste it'],
    cta: 'Paste another link',
  },
  not_one_video: {
    chip: 'Not one video',
    title: "That link isn't one video.",
    why: 'It opens a profile, hashtag or playlist page, so there is nothing for Twin to watch.',
    instead: ['Open the video itself, tap Share, then Copy link'],
    cta: 'Paste another link',
  },
  unsupported_site: {
    chip: 'Site not supported',
    title: "Twin can't read links from this site yet.",
    why: 'Twin reads TikTok, Instagram and YouTube videos.',
    instead: ['A TikTok, Instagram or YouTube link'],
    cta: 'Paste another link',
  },
  read_failed: {
    chip: "Couldn't read it",
    title: "We couldn't read this video.",
    why: 'Something went wrong on our side, not yours.',
    instead: ['Try again in a minute', 'Or paste a different video'],
    cta: 'Try again',
  },
}

/** "2:14" for a chip like "Over 90 seconds · 2:14". */
export function refusalChip(r: ReferenceRefusal, durationSec?: number | null): string {
  const base = REFERENCE_REFUSAL_TEXT[r].chip
  if (r !== 'too_long' || !num(durationSec)) return base
  const s = Math.round(durationSec)
  return `${base} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
