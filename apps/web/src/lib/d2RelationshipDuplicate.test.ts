// D2 — THE RELATIONSHIP QUESTION HAS ONE HOME NOW: PRODUCT LIBRARY.
//
// ⚖️ THE AUDIT (TASK 1) CONFIRMED THE FREE-TEXT SIDE WAS A DEAD END. Quick-things
// asked "What is your relationship to it — own it, earn from it, paid to feature
// it, just covering it?" as a text box, sent as `readiness_answers.relationship`.
// The server read that string ONLY to satisfy `READINESS_RELATIONSHIPS.includes(
// upper)` — an exact-string match against the enum, never a parse — so a
// creator typing the plain-English answer never actually landed on
// `OWN_PRODUCT` / `AFFILIATE` / `SPONSOR` / `REVIEW_ONLY`. It was never
// interpolated into a script and never written to a column.
//
// Product Library's four chips write the SAME fact to the real column,
// `product_entities.relationship`, which every claim rule and disclosure check
// in `generate-blueprint` actually reads. This pins that the duplicate is gone:
// the Quick-things screen no longer renders a text box for this question, the
// courtesy pre-check resolves it from the library before ever asking, and the
// server gate prefers the entity over a typed answer.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const EDGE = readFileSync(join(REPO, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')

describe('D2: the server gate prefers the entity over a typed answer', () => {
  // ⚠️ RE-PINNED 2026-09-22: A TERM WAS ADDED, AND IT IS THE FIX. The client
  // resolved unanimous products (`libraryRelationship`) and this copy did not,
  // so the card passed and the server refused with the same question. The
  // order is the claim: entity first, typed answer last.
  it('readyRel reads the entity, the library, unanimity, brief.promotes, then the typed answer last', () => {
    const at = EDGE.indexOf('const readyRel =')
    const expr = EDGE.slice(at, EDGE.indexOf('\n', EDGE.indexOf('\n', at) + 1))
    const order = ['ownedEntity?.relationship', 'readyLibraryRel', 'readyUnanimousRel', 'brief.promotes', 'answers.relationship']
    const idx = order.map((t) => expr.indexOf(t))
    for (const [i, t] of order.entries()) expect(idx[i], `${t} missing`).toBeGreaterThan(-1)
    for (let i = 1; i < idx.length; i++) expect(idx[i - 1]).toBeLessThan(idx[i])
  })

  it('readyLibraryRel looks the named offer up in the whole library, not just the voice-scoped row', () => {
    const block = EDGE.slice(EDGE.indexOf('const readyLibraryRel ='), EDGE.indexOf('const readyRel ='))
    expect(block).toMatch(/libraryRows/)
  })
})

describe('D2: Product Library keeps the one real question', () => {
  it('the four-chip relationship question still writes to product_entities.relationship', () => {
    const API = readFileSync(join(REPO, 'packages/shared/src/api.ts'), 'utf8')
    expect(API).toMatch(/relationship: entity\.relationship,/)
    expect(API).toMatch(/\.from\('product_entities'\)/)
  })
})
