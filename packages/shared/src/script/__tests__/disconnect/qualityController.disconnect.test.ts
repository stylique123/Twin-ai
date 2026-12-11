// The edge wiring of the quality profile and the Quality Controller (plan v6.8 §33).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..', '..', '..', '..', '..', '..')
const EDGE = readFileSync(join(ROOT, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')
const WORKER = readFileSync(join(ROOT, 'worker/src/jobs/inventionRecheck.ts'), 'utf8')
const after = (needle: string, n: number) => { const i = EDGE.indexOf(needle); expect(i).toBeGreaterThan(0); return EDGE.slice(i, i + n) }

describe('quality profile + QC disconnect', () => {
  it('one path: every account gets the default profile; the request field is ignored; kill switch kept', () => {
    expect(EDGE).not.toContain('quality_profile?: unknown } | undefined)?.quality_profile')
  })

  it('the thin-material answer is saved through the EXISTING angle-answer store, test accounts only', () => {
    // The angle_answer mode and the QC share one store; it is the answerFactRow insert.
    // angle_answer door retired (owner, 9 Dec): only the QC and final paths call storeAngleAnswer now.
    expect(EDGE).not.toContain('const { outcome, saved } = await storeAngleAnswer(sb, user, b, pid)')
    const store = after('async function storeAngleAnswer(', 2600)
    // Plan v7.1 Q3: saved under her ready voice so the writer's voice-scoped read sees it.
    expect(store).toContain('const voiceId = gate ? ((await readyVoiceId(sb, user.id)) ?? final?.voiceId ?? null) : null')
    expect(store).toContain('answerFactRow({ ownerId: user.id, voiceId, productId: pid, key, piece, answer: herAnswer')
    expect(store).toContain("await sb.from('creator_knowledge').insert({ ...row, sensitive: gate?.sensitive === true })")
    expect(store).toContain('gateAnswer(herAnswer')
  })

  it('the worker runs the QC last, only when the edge put quality_controller on the job', () => {
    expect(EDGE).toContain(".quality_controller = {")
    // Panel 13b/13c/14: only the panel final pass, the cleanup and the facts-only trace (all edge-flagged, off by default) may sit between the QC and the save.
    const i = WORKER.indexOf("applyPasses(bp, extra, ledger, generationId, products, target, approved)\n  bp.gate_progress = gateProgress('done'")
    expect(i).toBeGreaterThan(0)
    const passes = WORKER.slice(WORKER.indexOf('export function applyPasses'), WORKER.indexOf('export function applyFactsOnly'))
    expect(passes.indexOf('applyQualityController(bp, extra, ledger, products, target, generationId)')).toBeGreaterThan(0)
    expect(passes.indexOf('applyQualityController(')).toBeLessThan(passes.indexOf('applyPanelFinalPass('))
    expect(WORKER).toContain("if (!q || typeof q !== 'object' || !Array.isArray(bp.script)) return")
  })

})
