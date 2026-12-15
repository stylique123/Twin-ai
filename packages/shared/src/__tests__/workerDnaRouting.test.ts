// EVERY PLATFORM'S DNA IS BUILT BY THE WORKER — pinned against the edge source that ships.
//
// The old `build_dna` path was advanced only by a polling browser tab (close it
// and the voice sat in `building` until a reaper failed it). The worker's
// `scrape_dna` finishes whether or not anyone is watching and does more
// (packaging metrics, wrong-account detection, caption knowledge, build_voice).
// 13 Dec (deep audit N18, owner rule "one flow"): Instagram joined TikTok and
// YouTube on the worker, and the build_dna branch + WORKER_DNA_PLATFORMS went.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const EDGE = readFileSync(join(REPO, 'supabase/functions/start-dna/index.ts'), 'utf8')
const POLL = readFileSync(join(REPO, 'supabase/functions/dna-poll/index.ts'), 'utf8')

describe('start-dna sends every platform to the worker', () => {
  it('has no old edge path and no platform switch', () => {
    expect(EDGE).not.toMatch(/type: 'build_dna'/)
    expect(EDGE).not.toMatch(/WORKER_DNA_PLATFORMS'\)/)
    expect(EDGE).not.toMatch(/startApifyRun/)
  })

  it('the worker job is QUEUED so something can claim it', () => {
    const job = EDGE.slice(EDGE.indexOf("type: 'scrape_dna'") - 200, EDGE.indexOf("type: 'scrape_dna'") + 300)
    expect(job).toMatch(/status: 'queued'/)
    expect(job).toMatch(/max_attempts: 3/)
  })

  it('dna-poll only reads the worker job, it advances nothing', () => {
    expect(POLL).not.toMatch(/'build_dna'/)
    expect(POLL).not.toMatch(/pollApifyRun|synthesizeVoice/)
  })
})
