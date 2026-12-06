import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// Shape of the fictional live-38 fixture (scripts/ops/fixtures/live-38-creators.json).
const d = JSON.parse(readFileSync(new URL('../../../../../scripts/ops/fixtures/live-38-creators.json', import.meta.url), 'utf8'))

describe('live-38 fictional fixture', () => {
  it('has the 38 requests, rich and thin creators, and answers only for real request notes', () => {
    expect(d.requests).toHaveLength(38)
    const by = Object.fromEntries(d.creators.map((c: any) => [c.key, c]))
    for (const k of ['clay-kiln', 'flowdesk', 'glow-lab']) expect(by[k].stories.length).toBeGreaterThanOrEqual(30)
    expect(by['quiet-loom'].stories).toHaveLength(2)
    for (const r of d.requests) {
      expect(by[r.creator]).toBeTruthy()
      if (r.product) expect(by[r.creator].products.map((p: any) => p.key)).toContain(r.product)
    }
    for (const c of d.creators) {
      const notes = new Set(d.requests.filter((r: any) => r.creator === c.key).map((r: any) => r.note))
      for (const n of Object.keys(c.sim_answers ?? {})) expect(notes.has(n)).toBe(true)
    }
  })
})
