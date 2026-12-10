// THE PLAN SCREEN'S PROMISES, PINNED TO THE SOURCE THAT MAKES THEM.
//
// ⚠️ "ONE SCREEN, NEVER TWO" IS A CLAIM ABOUT THE FLOW, not about a component.
// A card that renders correctly in isolation while the questions render beside
// it has broken the promise anyway. So this reads the shipped file.
//
// ⚠️ AND IT COUNTS CODE, NEVER COMMENTS. This file's own subject is heavily
// commented, and the guard that greps for `plan` would match the paragraphs
// explaining it — the failure this repo has recorded twice, where a comment
// naming a field was counted as a reader of it. Whole-line comments are dropped
// before anything is matched.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const raw = (p: string) => readFileSync(join(REPO, p), 'utf8')

/** ⚖️ WHOLE-LINE COMMENTS ONLY — never everything after `//`, or a real call
 *  sitting after a string containing a URL would vanish and the guard would
 *  stop catching the thing it exists for. */
function codeOnly(src: string): string {
  return src.split('\n')
    .filter((l) => {
      const t = l.trim()
      return t !== '' && !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*')
    })
    .join('\n')
}
const ANSWERS = codeOnly(raw('apps/web/src/lib/creatorAnswers.ts'))
const CARD = codeOnly(raw('apps/web/src/components/VideoPlanCard.tsx'))
const EDGE = codeOnly(raw('supabase/functions/generate-blueprint/index.ts'))

describe('it never blocks, and it never asks twice', () => {

  // ⚠️ OWNER, 2026-09-28: the opt-out hid the only place she learns something
  // is missing. It is gone, and an old stored preference no longer skips it.
  it('has no permanent opt-out', () => {
    expect(CARD).not.toMatch(/Don't show this again/)
  })
})

describe('the third line cannot be a guess', () => {
  // ⚠️ THE CONSTRAINT PART 1 UNCOVERED. `loadKnowledgeCounts` selects `kind`
  // alone, which cannot answer "no numbers" because `carriesFigure` tests the
  // TEXT. The plan's own reader must select all three.
  // ⚠️ BOTH QUERIES, NOT ONE OF THEM — AND A MUTATION FOUND THIS. The first
  // version of this assertion was a single `toMatch`, which passes while only
  // one of the union's two reads selects the full shape. Rewriting the
  // `times_seen` read to `select('kind')` left the guard green, and the plan
  // would then have judged "no numbers" over 40 rows whose text it never
  // loaded — stating as fact the very guess `videoPlan.ts` warns against.
  it('reads kind, text AND source in BOTH queries — not kind alone', () => {
    expect(ANSWERS).toMatch(/loadKnowledgeForPlan/)
    const full = ANSWERS.match(/\.select\('id, kind, text, source, creator_excluded_at(, serves)?'\)/g) ?? []
    expect(full.length, 'the plan read is a union of TWO queries; both must select text').toBe(2)
    // And neither of them may be the counts-shaped read.
    const planBody = ANSWERS.slice(ANSWERS.indexOf('loadKnowledgeForPlan'))
    expect(planBody.slice(0, 1400)).not.toMatch(/\.select\('kind'\)/)
  })

  // ⚠️⚠️ THE SECOND-AUTHORITY GUARD, AND THE REASON IT EXISTS. The first draft
  // of `loadKnowledgeForPlan` filtered by `voice_id`, took 500 rows and imposed
  // no ordering. The server does NONE of those, so the panel would have
  // reported on rows the writer never sees — predicting rather than reporting.
  // These pin the reads to each other rather than trusting they agree.
  it('mirrors the edge function\'s ordering and limits, both queries', () => {
    // The writer's input is a UNION of two reads; the plan must take both.
    expect(EDGE).toMatch(/\.order\('times_seen', \{ ascending: false \}\)\s*\n\s*\.limit\(40\)/)
    expect(ANSWERS).toMatch(/\.order\('times_seen', \{ ascending: false \}\)\s*\n\s*\.limit\(40\)/)

    expect(EDGE).toMatch(/\.eq\('source', 'asked'\)/)
    expect(ANSWERS).toMatch(/\.eq\('source', 'asked'\)/)
    expect(EDGE).toMatch(/\.order\('created_at', \{ ascending: false \}\)\s*\n\s*\.limit\(20\)/)
    expect(ANSWERS).toMatch(/\.order\('created_at', \{ ascending: false \}\)\s*\n\s*\.limit\(20\)/)
  })

  // ⚖️ THE SERVER READS ACROSS THE OWNER. Narrowing by voice here looks like an
  // improvement and would hide rows the writer still uses.
  it('does not filter the plan read by voice_id', () => {
    expect(ANSWERS).not.toMatch(/loadKnowledgeForPlan[\s\S]{0,1400}?\.eq\('voice_id'/)
  })

  // ⚠️ HALF AN ANSWER IS A WRONG ANSWER. If either query fails, the set is
  // unknown, and rendering the half that arrived shows a gap that exists only
  // because a query failed.
  it('returns null when either of the two reads fails', () => {
    expect(ANSWERS).toMatch(/if \(top\.error \|\| asked\.error\)/)
  })

  it('shows no plan at all when the knowledge read fails', () => {
    expect(ANSWERS).toMatch(/console\.warn\('\[plan\] knowledge not read'/)
  })

  it('derives the gaps in shared, never in the component', () => {
    // The card renders `buildVideoPlan`'s output; it does not decide anything.
    expect(CARD).toMatch(/buildVideoPlan/)
    expect(CARD).not.toMatch(/carriesFigure|isFirstPerson|SUBSTANCE_KINDS/)
  })
})
