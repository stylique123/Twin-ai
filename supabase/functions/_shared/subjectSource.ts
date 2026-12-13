// GENERATED FROM packages/shared/src/script/subjectSource.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck


/** Focus values whose whole premise is something only the creator can
 *  supply — "I did this", not "I know about this" or "I believe this". */
const REQUIRES_OWN_EXPERIENCE: ReadonlySet<string> = new Set(['experience', 'story'])

export interface SubjectSourceVerdict {
  focus: string | null
  requires_own_source: boolean
  source_available: boolean
  needs_user: boolean
}

/** The question worth putting in front of the creator when this fires. Kept
 *  here, not in a screen component, for the same reason `ASK` lives in
 *  `generationReadiness.ts`: which fields ask and what they ask is a fact
 *  about the contract, not about where it renders. */
export const SUBJECT_SOURCE_ASK =
  "What's something you personally did, learned, tried or went through that this video could be about? One sentence is enough."

/**
 * Decide whether the chosen subject/content-focus points at a source that is
 * genuinely there.
 *
 * ⚖️ NEVER THROWS: it runs inside a paid generation, same discipline as every
 * other inline check in `generate-blueprint`.
 */
export function resolveSubjectSource(
  focus: string | null | undefined, hasExperience: boolean,
): { verdict: SubjectSourceVerdict; instruction: string } {
  const f = typeof focus === 'string' && focus.trim() !== '' ? focus : null
  if (f === null || !REQUIRES_OWN_EXPERIENCE.has(f)) {
    return { verdict: { focus: f, requires_own_source: false, source_available: true, needs_user: false }, instruction: '' }
  }
  if (hasExperience) {
    return {
      verdict: { focus: f, requires_own_source: true, source_available: true, needs_user: false },
      instruction:
        'THE CREATOR CHOSE "SOMETHING I\'VE EXPERIENCED" AS THE SUBJECT OF THIS VIDEO. '
        + 'Ground it in a supplied experience item — ground the premise in what they '
        + 'actually told us, not in a generic explainer wearing a first-person voice.',
    }
  }
  return {
    verdict: { focus: f, requires_own_source: true, source_available: false, needs_user: true },
    instruction:
      'THE CREATOR CHOSE "SOMETHING I\'VE EXPERIENCED" AS THE SUBJECT OF THIS VIDEO, AND '
      + 'NOTHING ON RECORD IS A STATED EXPERIENCE.\n'
      + 'Do NOT invent one, and do NOT silently write it as generic second-person advice '
      + 'instead — that answers a question the creator asked with an answer they did not '
      + 'give. Where a beat needs the missing experience, mark it `needs_user` with a '
      + `specific question ("${SUBJECT_SOURCE_ASK}") rather than writing a line that `
      + 'reads as if the subject question had never been asked.',
  }
}
