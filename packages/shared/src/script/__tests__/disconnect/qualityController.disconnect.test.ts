// The edge wiring of the quality profile and the Quality Controller (plan v6.8 §33).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..', '..', '..', '..', '..', '..')
const EDGE = readFileSync(join(ROOT, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')
const WORKER = readFileSync(join(ROOT, 'worker/src/jobs/inventionRecheck.ts'), 'utf8')
const after = (needle: string, n: number) => { const i = EDGE.indexOf(needle); expect(i).toBeGreaterThan(0); return EDGE.slice(i, i + n) }

describe('quality profile + QC disconnect', () => {
  it('the profile is resolved from identity (test accounts) and the request field, with a kill switch', () => {
    expect(EDGE).toContain("resolveQualityProfile({ testAccount: isHeartbeat, requested: (body as { quality_profile?: unknown } | undefined)?.quality_profile, kill: Deno.env.get('QUALITY_PROFILE') })")
  })


  it('the worker runs the QC last, only when the edge put quality_controller on the job', () => {
    expect(EDGE).toContain(".quality_controller = {")
    expect(EDGE).toContain("if (qFlag('QUALITY_CONTROLLER') === 'on') {")
    // Panel 13b/13c/14: only the panel final pass, the cleanup and the facts-only trace (all edge-flagged, off by default) may sit between the QC and the save.
    const i = WORKER.indexOf("applyQualityController(bp, extra, ledger, products, target, generationId)\n  applyPanelFinalPass(bp, extra, ledger, products, target, generationId)\n  applyScriptCleanupV1(bp, extra, ledger, products, generationId)\n  applyFactsOnly(bp, extra, ledger, generationId, products, target, approved)\n  bp.gate_progress = gateProgress('done'")
    expect(i).toBeGreaterThan(0)
    expect(WORKER).toContain("if (!q || typeof q !== 'object' || !Array.isArray(bp.script)) return")
  })

})
