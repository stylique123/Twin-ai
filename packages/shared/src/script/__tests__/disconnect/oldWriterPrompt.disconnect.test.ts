// THE OLD WRITER IS UNCHANGED (owner, 3 Dec). `writer: 'old'` (and every real
// creator) makes finalNow() false, so `fwClean` and `fwOn` are false. This test
// RENDERS the writing call's prompt builders from the edge source with those
// two switches off and compares them, byte for byte (sha256), with the same
// render of the edge file as it was on main before the final-writer fix round.
// If a final-path removal ever leaks into the old path, a hash here changes.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import ts from 'typescript'

const EDGE_PATH = new URL('../../../../../../supabase/functions/generate-blueprint/index.ts', import.meta.url)
const EDGE = readFileSync(EDGE_PATH, 'utf8')
const sha = (t: string) => createHash('sha256').update(t).digest('hex')

function initializers(src: string, names: string[]): Record<string, string> {
  const sf = ts.createSourceFile('edge.ts', src, ts.ScriptTarget.ES2022, true)
  const out: Record<string, string> = {}
  const visit = (n: ts.Node) => { if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && names.includes(n.name.text) && n.initializer && !(n.name.text in out)) out[n.name.text] = n.initializer.getText(sf); ts.forEachChild(n, visit) }
  visit(sf)
  return out
}
/** Every free variable renders as «its name», so the output is the prompt's fixed text and shape. */
const stub = (name: string): unknown => new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => `«${name}»` : k === 'toString' ? () => `«${name}»` : k === 'length' ? 1 : typeof k === 'symbol' ? undefined : stub(`${name}.${String(k)}`)),
  apply: () => stub(`${name}()`),
})
export function renderOff(expr: string, flags: { fwClean: boolean; fwOn: boolean }): string {
  const js = ts.transpileModule(`const __v = ${expr}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const fixed: Record<string, unknown> = { ...flags, fenced: (l: unknown, b: unknown) => `[${String(l)}: ${String(b)}]`, withRealisticContext: (s: unknown) => s, oldBrief: (s: string) => (flags.fwClean ? '' : s), String, Array, JSON: { stringify: () => '«json»' } }
  const scope = new Proxy(fixed, { has: (_, k) => k !== '__v', get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' && k in t ? t[k] : stub(String(k))) })
  // eslint-disable-next-line no-new-func
  const v = new Function('scope', `with (scope) { ${js}; return __v }`)(scope) as unknown
  return String(typeof v === 'function' ? (v as (h: string) => unknown)('«hookRule»') : v)
}
const NAMES = ['SYSTEM', 'creatorDna', 'buildWriterBrief', 'referenceBlock']
export function oldPathHashes(src: string): Record<string, string> {
  const init = initializers(src, NAMES)
  const off = { fwClean: false, fwOn: false }
  return Object.fromEntries(NAMES.map((n) => [n, sha(n === 'SYSTEM' ? init[n]! : renderOff(init[n]!, off))]))
}

// The same render of the edge file on main (3 Dec 2026), before this round.
const MAIN: Record<string, string> = {
  'SYSTEM': '51bb2d342882b82752696f99219ab4ad9734ac94c81928a213906e096c99009b',
  'creatorDna': 'dca932100f0467035d85530bf69ff9acdfdb53ee7137629e0fd2f2612252dfcc',
  'buildWriterBrief': '98e852d817e1a6baba9b7a0f93b7c007339df51897d4e7702b250de348d6b7d1',
  'referenceBlock': 'a748feafd1b8b7b9220969dfbd0a2badfe533af6b29dbc8efe3401f8546ebc29'
}

describe('the old writer gets the prompt it got before the final-writer fix round', () => {
  const now = oldPathHashes(EDGE)
  for (const n of NAMES) it(`${n}: identical with the final switches off`, () => { expect(now[n]).toBe(MAIN[n]) })
  it('the render is not vacuous: with the final switches ON the brief and the DNA block do change', () => {
    const init = initializers(EDGE, NAMES)
    for (const n of ['creatorDna', 'buildWriterBrief']) expect(sha(renderOff(init[n]!, { fwClean: true, fwOn: true })), n).not.toBe(MAIN[n])
  })
  it("writer: 'old' turns every final switch off: both are finalNow(), and finalNow() is false for it", () => {
    expect(EDGE).toContain("const writerOld = (): boolean => writerOldAllowed(Deno.env.get('FINAL_WRITER'), trialOn, (body as { writer?: unknown }).writer)")
    expect(EDGE).toContain("const finalNow = (): boolean => finalWriterOn(Deno.env.get('FINAL_WRITER'), trialOn) && !writerOld()")
    expect(EDGE).toContain('const fwClean = finalNow()')
    expect(EDGE).toContain("const oldBrief = (s: string): string => (fwClean ? '' : s)")
    expect(EDGE).toContain('const fwOn = finalNow() && !!fwPlan')
  })
  it('the old system prompt is sent as written: the cuts are applied only when the final writer is on', () => {
    expect(EDGE).toMatch(/fwClean \? finalWriterSystem\(writerSystemOld\) : writerSystemOld|finalNow\(\) \? finalWriterSystem\(/)
  })
})
