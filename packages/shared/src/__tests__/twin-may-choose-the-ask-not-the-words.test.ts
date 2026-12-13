// TWIN MAY DECIDE WHAT THE VIEWER IS ASKED TO DO. IT MAY NOT DECIDE, AND THEN
// CLAIM, WHAT THE CREATOR WANTED TO SAY.
//
// ⚖️ TWO THINGS SHARE ONE WORD. The MECHANISM — follow, comment, book a call — is
// a creative decision, and the goal and the reference are legitimate inputs to
// it. The TEXT is the sentence said out loud, and the creator's own wording is
// theirs alone.
//
// ⚠️ THE FAILURE IS QUIET AND FLATTERING: derive "Follow for more" from the goal,
// store it as the default CTA, and every later screen reports a confirmed
// preference nobody expressed. It is the palette defect in a different column —
// a machine's reading promoted to a person's decision — and once stored, nothing
// distinguishes it from the real thing.
import { describe, expect, it } from 'vitest'
import { MECHANISM_FROM_GOAL, CTA_MECHANISMS } from '../cta'
import { VIDEO_GOALS } from '../videoIntent'
import { contentProfile } from '../profileCompletion'

describe('the mechanism is Twin’s to choose', () => {
  it('covers every goal, because a missed one silently loses the CTA', () => {
    // ⚠️ I WROTE THIS MAP AGAINST A GOAL LIST I HAD ASSUMED — it had `awareness`
    // and `community`, and the real enum has neither. With an index signature
    // every real goal would have returned undefined and fallen through to the
    // no-mechanism branch. The exhaustive Record turns that into a type error.
    for (const goal of VIDEO_GOALS) {
      expect(CTA_MECHANISMS, goal).toContain(MECHANISM_FROM_GOAL[goal])
    }
  })

})

describe('the profile meter has no CTA row', () => {
  const answers = {
    workKind: 'creator', audience: ['a'], contentGoals: ['teach'],
    desiredFormats: ['talking_head'], commercialTies: ['none'],
  } as never

  it('and a missing CTA no longer costs a point anywhere', () => {
    // ⚖️ THE DELETION ITSELF, asserted so a reintroduced scored row fails here.
    const p = contentProfile({ answers, dnaReady: true })
    expect(p.gaps.map((g) => g.id)).not.toContain('cta')
  })

})

// ── AND THE ANSWER REACHES THE SCRIPT ─────────────────────────────────────
//
// ⚠️ `answers.cta` UNBLOCKED THE READINESS GATE AND WAS THEN DROPPED. It was not
// merged into the brief, not persisted, and never interpolated into the prompt —
// so a creator answered "What should viewers do after watching?" and the script
// still ended on whatever the model chose. Same asked-and-discarded failure that
// `brief_consumers.json` exists to prevent, one layer above the brief.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const EDGE = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..',
    'supabase', 'functions', 'generate-blueprint', 'index.ts'), 'utf8')

describe('the writer is told the creator’s own CTA', () => {
  it('her own CTAs are the only CTA source on the server (owner, 13 Dec)', () => {
    expect(EDGE).not.toMatch(/brief\.defaultCta|stable\.defaultCta/)
    expect(EDGE).toMatch(/const herCtas = herCtasOf\(/)
  })

  it('puts their wording in the prompt and tells the model not to smooth it', () => {
    expect(EDGE).toMatch(/\$\{ctaWordingLine\}/)
  })


  it('only her own words join her CTAs: the next-step answer she typed', () => {
    const region = EDGE.slice(EDGE.indexOf('async function addHerCta'), EDGE.indexOf('async function addHerCta') + 900)
    expect(region).not.toMatch(/GENERATED_TEXT|resolveCta/)
    expect(EDGE).toMatch(/NEXT_STEP_KEY\.test\(key\) && looksLikeCta\(v\)\) [^\n]*addHerCta\(/)
  })
})
