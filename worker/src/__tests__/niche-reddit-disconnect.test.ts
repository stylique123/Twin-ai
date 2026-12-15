// DISCONNECT TEST, ledger row 27. The NICHE_REDDIT_ENABLED switch was removed
// 13 Dec (audit P2: Reddit is ON for everyone): runNicheReddit always reads the
// due niche and runs, whatever the environment says.
// Every dependency is mocked: no database, no model, no Apify (nothing paid). Fictional niche only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
const prev = process.env.NICHE_REDDIT_ENABLED
afterEach(() => { if (prev === undefined) delete process.env.NICHE_REDDIT_ENABLED; else process.env.NICHE_REDDIT_ENABLED = prev })
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const calls = vi.hoisted(() => ({ from: [] as string[], gemini: 0, apify: 0, upserts: 0, rpc: [] as string[], rpcRow: null as null | Record<string, unknown> }))

vi.mock('../db.js', () => {
  const chain = (table: string) => {
    const rows = table === 'niche_research' ? [{ niche_key: 'home-pottery', sub_niche: 'home pottery', niche: 'crafts' }] : []
    const q = {
      select: () => q,
      limit: async () => ({ data: rows, error: null }),
      upsert: async () => { calls.upserts++; return { error: null } },
    }
    return q
  }
  // 0312 niche_reddit_due: missing (pre-migration) unless a test sets rpcRow.
  const rpc = async (name: string) => {
    calls.rpc.push(name)
    return calls.rpcRow ? { data: [calls.rpcRow], error: null } : { data: null, error: { message: 'function niche_reddit_due does not exist' } }
  }
  return { db: { from: (t: string) => { calls.from.push(t); return chain(t) }, rpc } }
})
vi.mock('../env.js', () => ({ env: { apifyToken: 'fake-token', apifyRedditActor: 'fake-actor' } }))
vi.mock('../gemini.js', () => ({ geminiJson: async () => { calls.gemini++; return { subreddits: [] } } }))
vi.mock('../modelRouting.js', () => ({ modelForTask: () => 'fake-model' }))
vi.mock('../media.js', () => ({ apifyDataset: async () => { calls.apify++; return [] } }))

beforeEach(() => { calls.from = []; calls.gemini = 0; calls.apify = 0; calls.upserts = 0; calls.rpc = []; calls.rpcRow = null; vi.resetModules() })

async function runWith(flag: string | undefined) {
  if (flag === undefined) delete process.env.NICHE_REDDIT_ENABLED
  else process.env.NICHE_REDDIT_ENABLED = flag
  const { runNicheReddit } = await import('../nicheBrain/nicheReddit.js')
  const logs: string[] = []
  await runNicheReddit((_l, msg) => { logs.push(msg) })
  return { from: [...calls.from], gemini: calls.gemini, apify: calls.apify, upserts: calls.upserts, logs }
}

describe('Reddit always on (no switch)', () => {
  it('a leftover NICHE_REDDIT_ENABLED=false in the env no longer stops it', async () => {
    const r = await runWith('false')
    expect(r.apify).toBe(1)
    expect(r.upserts).toBe(1)
  })
  it('on: the due niche is read, the (fake) model and Apify run, and the result is stamped', async () => {
    const on = await runWith('true')
    expect(on.from).toContain('niche_research')
    expect(on.gemini).toBeGreaterThan(0)
    expect(on.apify).toBe(1)
    expect(on.upserts).toBe(1)
    expect(on.logs).toContain('niche_reddit')
  })
  it('on, after 0312: the active niche comes from niche_reddit_due, not the whole niche list', async () => {
    calls.rpcRow = { niche_key: 'home pottery', sub_niche: 'home pottery', niche: 'crafts' }
    const on = await runWith('true')
    expect(calls.rpc).toEqual(['niche_reddit_due'])
    expect(on.from).not.toContain('niche_research')
    expect(on.apify).toBe(1)
    expect(on.upserts).toBe(1)
  })
  it('the sweep still calls it', () => {
    const sweep = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'nicheBrain', 'sweep.ts'), 'utf8')
    expect(sweep).toContain("await step('niche_reddit', runNicheReddit)")
  })
})
