// GENERATED FROM packages/shared/src/script/promptRules.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// ONE RULE SET FOR EVERY MODEL CALL THAT WRITES SCRIPT LINES (Tune, 11 Dec 2026).
// The writer (renderWidePlan), the hook and ending writer (hookCraft) and the viewer-notes rewrite (worker crowd) each
// stated the same rules in their own words, and some drifted apart: the CTA was "word for word" in one place and
// "said like to a friend" in another; "the ending answers line 1" lived in the hook writer and the viewers but not in
// the writer; hook length was 6-14 words in one renderer and 12 or fewer in the other. Every prompt now takes its rule
// text from here, and the checks that run after the writer (checkAgainstPlan, craftLineWhy, craftBudget) enforce the
// same numbers. Change a rule HERE, and change the check with it in the same PR (lessons P2, P5, P9).
// Full map of where each rule was and what clashed: /mnt/project-files/quality/prompt-conflicts.md.

/** Hook (line 1 and every hook option): one full spoken sentence of this many words. */
export const HOOK_WORDS = { min: 6, max: 14 } as const

/** The one hard rule. */
export const FACT_RULE = 'Never invent a fact. Every event, number, time, name, place, person, result, feeling, claim about her, her customers or her product comes from ONE item of hers, with the same meaning, numbers exact. Never merge two different events. Never turn her story into a promise to the viewer.'

/** What a line of your own may be. checkAgainstPlan keeps at most one craft line for every two of hers (craftBudget). */
export const CRAFT_RULE = 'A craft line carries no fact at all: no number, name, event, result, claim or feeling, never about other people ("most", "many", "people", "customers"), never says I, my, we or our, and gives no advice she did not give. At most one craft line for every two lines of hers.'

/** Line 1 is said once. */
export const HOOK_ONCE = 'Line 1 is the hook; line 2 never retells it. Say each moment once.'

/** The ending closes the loop line 1 opened (reel psychology, change 1). */
export const ENDING_ANSWERS_HOOK = 'The ending answers what line 1 opened, with one point the script already set up: never a new topic, story or detail.'

/** Talk, don't list. */
export const TALK_DONT_LIST = 'Talk, don\'t list: say it the way she would tell one person, in connected sentences with plain links (so, because, then, that is why). Never three short lines in a row.'

/** The call to action, exactly as it ships (spokenCta form), or none. Nothing comes after it. */
export function ctaRule(spoken: string | null | undefined): string {
  const s = String(spoken ?? '').trim()
  return s
    ? `The last line is her call to action, this sentence word for word: "${s}" It may follow a few fact-free words ("If you want one, ..."). Never a price, a URL or a product fact inside it, and nothing after it.`
    : 'There is no call to action on file: never invent an offer, a link, a DM or a sign-up.'
}

/** Length is a range reached only with more of the same thread; the max is a ceiling the checks keep. */
export function lengthRule(min: number, max: number): string {
  return `LENGTH: about ${min}-${max} spoken words, never more than ${max}, reached only with more of the SAME thread (her details, her rule, her lesson), never with craft lines and never with a second unrelated story. If her thread is short, the script is short.`
}
