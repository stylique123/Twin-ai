/**
 * The final note on a script (generate-blueprint's `blueprint.final_note`):
 * what was short or missing. Pure, so the contract test runs every fixture
 * through the same code the screen uses. Fixtures:
 * scripts/ops/fixtures/qe-response-shapes.json.
 */

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [])

/** blueprint.final_note (IDX:18823). A string there is the worker's request note, not this. */
export interface QeFinalNote { short: boolean; underBar: boolean; missing: string[]; offTopic: boolean }
export function readFinalNote(blueprint: unknown): QeFinalNote | null {
  const n = (blueprint as { final_note?: unknown } | null | undefined)?.final_note
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null
  const o = n as Record<string, unknown>
  const missing = strs(o.missing)
  if (o.short !== true && !missing.length) return null
  return { short: o.short === true, underBar: o.under_bar === true, missing, offTopic: o.off_topic === true }
}
