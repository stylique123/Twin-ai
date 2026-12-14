// Pure helper for the directing stage's no-speech stop (11 Dec 2026). Kept out
// of editorDirector.ts so it can be tested without a database.

/** Fewer real words than this is not a talking-head take we can edit. */
export const MIN_SPOKEN_WORDS = 5

/**
 * Words the transcriber actually heard: text with a letter or digit that is not a
 * bracketed placeholder like "[silence]" or "(music)". Pure, so it is testable.
 */
export function countSpokenWords(speech: Record<string, unknown> | null): number {
  const words = (speech as { words?: unknown } | null)?.words
  if (!Array.isArray(words)) return 0
  let n = 0
  for (const w of words as Array<{ text?: unknown }>) {
    const t = typeof w?.text === 'string' ? w.text.trim() : ''
    if (!t || /^[\[(].*[\])]$/.test(t)) continue
    if (/[\p{L}\p{N}]/u.test(t)) n++
  }
  return n
}
