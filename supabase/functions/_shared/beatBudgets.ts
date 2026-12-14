// GENERATED FROM packages/shared/src/script/beatBudgets.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// THE BEAT WORD BUDGETS: ONE CONSTANT, TWO READERS.
//
// Plan §33 gives the same numbers to two components: the beat-based writer
// (which writes each beat TO its budget) and the Quality Controller (which
// checks a finished script AGAINST it). If each kept its own copy, the writer
// could aim at one range while the QC graded against another and nobody would
// see it. Both import this file instead. Change a number here and both move.

export const BEAT_IDS = ['hook', 'problem', 'proof', 'method', 'cta'] as const
export type BeatId = (typeof BEAT_IDS)[number]

export interface BeatBudget {
  readonly min: number
  readonly max: number
  /** Plain-words name for reports and prompts. */
  readonly label: string
}

/** Words per beat, inclusive. hook 12-20, problem/reality 15-30, her proof 30-50, method/product facts 20-40, CTA 8-15. */
export const BEAT_WORD_BUDGETS: Readonly<Record<BeatId, BeatBudget>> = Object.freeze({
  hook: Object.freeze({ min: 12, max: 20, label: 'hook' }),
  problem: Object.freeze({ min: 15, max: 30, label: 'problem or reality' }),
  proof: Object.freeze({ min: 30, max: 50, label: 'her proof' }),
  method: Object.freeze({ min: 20, max: 40, label: 'method or product facts' }),
  cta: Object.freeze({ min: 8, max: 15, label: 'call to action' }),
})

export function wordsInBudget(beat: BeatId, words: number): boolean {
  const b = BEAT_WORD_BUDGETS[beat]
  return words >= b.min && words <= b.max
}

// ── THE SCRIPT WORD BAND: ONE SOURCE FOR EVERY LENGTH RULE (owner, 14 Dec) ──
// Before, one 60 s script had five word ranges: the writer's band (140, 119-154),
// the quality controller's (90-145, stops at 110), the fallback brief's
// (150 wpm, 120-180), the after-check floor (2 words a second, 120) and the
// pacing check (50-160 for any length). The writer's band won: it is what the
// live final writer is told. Every other rule derives from these three numbers.
/** Spoken words per minute a script is written to (30 s = 70, 60 s = 140, 90 s = 210 words). */
export const SCRIPT_WORDS_PER_MINUTE = 140
/** Under this share of the target, a script is short. */
export const WORD_BAND_FLOOR = 0.85
/** Over this share of the target, a script is long (trimmed, never extended past it). */
export const WORD_BAND_CEIL = 1.1
export interface WordBandRange { words: number; min: number; max: number }
/** The word band for a length in seconds. */
export function wordBand(targetSec: number): WordBandRange {
  const words = Math.round((targetSec / 60) * SCRIPT_WORDS_PER_MINUTE)
  return { words, min: Math.round(words * WORD_BAND_FLOOR), max: Math.round(words * WORD_BAND_CEIL) }
}
/** The one seconds → length picker (owner, 14 Dec): which pickable length (30, 60 or 90 s) a requested length counts as.
 *  Software demos run shorter, so up to 35 s is the short one for them (40 s otherwise); 75 s and over is the long one. */
export function bandSeconds(targetSeconds: unknown, software = false): 30 | 60 | 90 {
  const sec = Number(targetSeconds)
  if (!Number.isFinite(sec) || sec <= 0) return 60
  if (sec <= (software ? 35 : 40)) return 30
  if (sec >= 75) return 90
  return 60
}
