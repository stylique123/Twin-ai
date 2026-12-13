/**
 * The app side of a script's final note (docs/notes/qe-v2-contract.md): what was missing when a script was written
 * short. The rest of the old QE v2 readers and memory went with the old question round (deep audit N10, 13 Dec):
 * Create's steps are read by createFlowV1.ts.
 */
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [])

export interface QeFinalNote { short: boolean; underBar: boolean; missing: string[]; offTopic: boolean }
export function readFinalNote(blueprint: unknown): QeFinalNote | null {
  const n = (blueprint as { final_note?: unknown } | null | undefined)?.final_note
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null
  const o = n as Record<string, unknown>
  const missing = strs(o.missing)
  if (o.short !== true && !missing.length) return null
  return { short: o.short === true, underBar: o.under_bar === true, missing, offTopic: o.off_topic === true }
}
