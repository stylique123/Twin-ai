// Plan B assembly (#1292). PLAN_B_ASSEMBLY was unset in production, so the
// post-write assembly never ran; it was removed (one path, 10 Dec). The
// assembly itself stays as the writer-failure fallback.
// Fictional fixture only (Mira Fenwick, a made-up candle maker). The polish model is never called.
import { describe, it, expect } from 'vitest'
import { assemblePlanB, applyPolish, parsePolish, planBScript, planBInputFromLedger, planBEligible } from '../../planner/planBAssembly'
import { buildLedger } from '../../inventionGate'
import { EDGE } from './edge'

const TARGET = 'p-ember'
const STORY = { id: 'k-story', text: 'I melted my first batch of soy wax on a camping stove. The wicks drowned twice. On the third try the jar held a clean flame for 40 hours.' }
const ledger = buildLedger({
  knowledge: [{ id: STORY.id, kind: 'experience', text: STORY.text }, { id: 'h1', kind: 'fact', text: 'I test every scent in my own kitchen before it ships' }],
  products: [{ id: TARGET, name: 'Fenwick Ember', offer: 'Grab the Fenwick Ember jar from the link', knowledge: [{ id: 'p1', field: 'burn_time', value: 'Each candle burns for about 40 hours' }] }],
  targetProductId: TARGET, offer: 'Grab the Fenwick Ember jar from the link', now: 0,
})
const WRITER_SCRIPT = [{ section: 'hook', line: 'Candles are cozy.' }, { section: 'cta', line: 'Shop now.' }]

/** The edge block: assemble from her items, polish skipped (no model), replace the writer's script. */
function scriptFor(on: boolean): string[] {
  if (!on) return WRITER_SCRIPT.map((b) => b.line)
  const inB = planBInputFromLedger(ledger, STORY, TARGET, 'standard')
  if (!planBEligible(inB)) return WRITER_SCRIPT.map((b) => b.line)
  const asm = assemblePlanB(inB)
  const pol = applyPolish(asm.lines, parsePolish(null, asm.lines.length), asm.sources)
  return planBScript(pol.lines, STORY.text).script.map((b) => b.line)
}

describe('Plan B: no post-write assembly, the fallback only', () => {
  it('the switch and the post-write block are gone', () => {
    expect(EDGE).not.toContain("Deno.env.get('PLAN_B_ASSEMBLY')")
    expect(EDGE).not.toMatch(/\bplanBOn\b/)
  })
  it('the assembly the fallback uses is her story verbatim plus her facts', () => {
    const on = scriptFor(true)
    expect(on.join(' ')).toContain('The wicks drowned twice.')
    expect(on.join(' ')).toMatch(/40 hours/)
  })
  it('the writer-failure fallback still assembles from her items', () => {
    expect(EDGE).toContain('if (templateLedger.length && planBEligible(inB)) planBLines = planBScript(assemblePlanB(inB).lines, storyItem?.text ?? null).script')
  })
})
