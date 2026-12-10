// final-proof-1 (requests 4 and 5): the worker's check cut an invented line,
// the script then had fewer lines than the server approved, and the old
// "restore the server script" rule put the invented line back. On the final
// path the server's lines go through the same check; an unchecked line is
// never restored.
import { describe, it, expect } from 'vitest'
import { applyFactsOnly } from './inventionRecheck.js'
import { buildBeatPlan } from '../generated/finalWriter.js'
import { writerItems } from '../generated/factsOnly.js'

const ledger = [
  { id: 'k1', origin: 'her_fact', product_id: null, field: null, text: 'When I read a label, I look for fragrance, parfum and essential oils first, then I patch-test on the inner arm for a few days before using it on my face.', first_party: true, live: false },
  { id: 'k2', origin: 'her_fact', product_id: null, field: 'opinion', text: 'I think fragrance is in most skincare for the shopper, not for the skin.', first_party: true, live: false },
  { id: 'k3', origin: 'her_fact', product_id: null, field: 'opinion', text: 'I think a short ingredient list is kinder to sensitive skin than a long one full of extracts.', first_party: true, live: false },
  { id: 'note', origin: 'her_answer', product_id: null, field: 'note', text: 'why fragrance-free matters for sensitive skin', first_party: true, live: false },
] as never
const plan = buildBeatPlan(writerItems(ledger), { sel: { lead: null, support: null, link: null, others: [] }, note: 'why fragrance-free matters for sensitive skin', budget: { words: 70, min: 60, max: 77 } })
const INVENTED = 'If the skin shows redness, you protect your barrier before damage occurs.'
const server = [
  { section: 'Hook', line: 'I think fragrance is in most skincare for the shopper, not for the skin.' },
  { section: 'Body', line: 'The first rule is scanning past synthetic fragrance and parfum.' },
  { section: 'Body', line: 'A short ingredient list is kinder to sensitive skin than a long one full of extracts.' },
  { section: 'Close', line: INVENTED },
]
const extra = { facts_only: true, final_writer: true, final_plan: plan }
const text = (bp: Record<string, unknown>) => (bp.script as Array<{ line: string }>).map((b) => b.line).join(' ')

describe('worker, final writer: never restore an unchecked line', () => {
  // Owner, 10 Dec (rule 1): at most one opinion, and only one that matches the topic. Her fact and one view are planned.
  it('the plan has her fact and one view', () => expect(plan.beats.length).toBe(2))
  it('rule 6 (S-7BC6AC "two uses"): a hook the model wrote is held to the fact gate here too; a made-up claim never ships', () => {
    const bp: Record<string, unknown> = { script: server.slice(0, 3), hook_options: ['This balm has two uses nobody talks about.', 'I think fragrance is in most skincare for the shopper, not for the skin.'] }
    applyFactsOnly(bp, extra, ledger, 'g4', [], null, { script: server, shot_list: null })
    const hooks = bp.hook_options as string[]
    expect(hooks.join(' ')).not.toMatch(/two uses/)
    expect(hooks.length).toBeGreaterThan(0)
    const planText = text({ script: plan.beats.map((x) => ({ line: x.text })) }).toLowerCase()
    for (const h of hooks) expect(planText).toContain(h.replace(/\.$/, '').toLowerCase())
    expect((bp.facts_only as { worker: Record<string, unknown> }).worker.hooks_in).toBe(2)
  })
  it('rule 4: the panel pass runs after the final check on the final path (clean-up last), with one repeat check', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('./inventionRecheck.ts', import.meta.url), 'utf8')
    const body = src.slice(src.indexOf('export function applyPasses'), src.indexOf('export function applyFactsOnly'))
    const fin = body.slice(body.indexOf("if (extra.final_writer === true)"), body.indexOf('return'))
    expect(fin.indexOf('applyFactsOnly')).toBeLessThan(fin.indexOf('applyPanelFinalPass'))
    // Clean-up step D: finalRepeatCleanup is the one repeat check; the panel pass skips repeats; cleanup v1 is not run.
    expect(fin).toContain('applyPanelFinalPass(bp, extra, ledger, products, target, generationId, false)')
    expect(fin).not.toContain('applyScriptCleanupV1(')
  })
  it('worker result shorter than the server script: the server lines are re-checked, the invented line stays out', () => {
    const bp: Record<string, unknown> = { script: [server[0]] }
    applyFactsOnly(bp, extra, ledger, 'g1', [], null, { script: server, shot_list: null })
    expect(text(bp)).not.toContain(INVENTED)
    expect(text(bp)).not.toMatch(/synthetic/)
    expect((bp.facts_only as { worker: Record<string, unknown> }).worker.rechecked_server_script).toBeTruthy()
    expect((bp.facts_only as { worker: Record<string, unknown> }).worker.restored_server_script).toBeUndefined()
    // Still a full script, from her own words.
    expect(text(bp)).toContain('When I read a label, I look for fragrance, parfum and essential oils first')
  })
  it('the worker script itself is checked: an invented line added after the server is cut', () => {
    const bp: Record<string, unknown> = { script: [...server.slice(0, 3), { section: 'Close', line: 'Dermatologists agree that nine in ten rashes come from perfume.' }] }
    applyFactsOnly(bp, extra, ledger, 'g2', [], null, { script: server, shot_list: null })
    expect(text(bp)).not.toMatch(/Dermatologists|nine in ten/)
    expect(text(bp)).not.toContain(INVENTED)
  })
  it('without the final-writer job flag the old restore is unchanged', () => {
    const bp: Record<string, unknown> = { script: [server[0]] }
    applyFactsOnly(bp, { facts_only: true }, ledger, 'g3', [], null, { script: server, shot_list: null })
    expect((bp.facts_only as { worker: Record<string, unknown> }).worker.final_writer).toBeUndefined()
  })
})
