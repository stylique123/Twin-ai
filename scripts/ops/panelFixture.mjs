// The fictional panel the runs and the seed read: the base fixture
// (fictional-panel.json, 93 requests, left exactly as it is) plus the final
// writer sets (final-writer-sets.json): two rich creators at about 34 rows,
// two thin creators under 10 rows, and their requests, appended after the
// base ones so every existing request keeps its number.
import { readFileSync } from 'node:fs'

const BASE = new URL('./fixtures/fictional-panel.json', import.meta.url)
const SETS = new URL('./fixtures/final-writer-sets.json', import.meta.url)

/** Base fixture with the sets' creators and requests appended (pure). A creator key already in the base is never replaced. */
export function mergePanelSets(base, sets) {
  const have = new Set((base.creators ?? []).map((c) => c.key))
  const creators = (sets?.creators ?? []).filter((c) => c?.key && !have.has(c.key))
  const keys = new Set([...have, ...creators.map((c) => c.key)])
  const requests = (sets?.requests ?? []).filter((r) => keys.has(r?.creator))
  return { ...base, creators: [...(base.creators ?? []), ...creators], requests: [...(base.requests ?? []), ...requests], sets: sets?.sets ?? {} }
}

export function loadPanelFixture() {
  return mergePanelSets(JSON.parse(readFileSync(BASE, 'utf8')), JSON.parse(readFileSync(SETS, 'utf8')))
}
