import { describe, expect, it } from 'vitest'
import { nichePlaybookKeys, readNichePlaybook, type PlaybookClient } from '../playbookRead'

const row = (key: string, videos = 40) => ({ key, videos, playbook: { hook: { moves: [{ id: 'buyer_callout', share: 0.3 }] } }, label: key })
function fakeClient(rows: unknown[] | 'throw' | 'hang', seen: string[][] = []): PlaybookClient {
  return { from: () => ({ select: () => ({ in: (_c: string, vals: string[]) => ({ abortSignal: (s: AbortSignal) => {
    seen.push(vals)
    if (rows === 'throw') return Promise.reject(new Error('no table'))
    if (rows === 'hang') return new Promise((_r, rej) => s.addEventListener('abort', () => rej(new Error('aborted'))))
    return Promise.resolve({ data: rows })
  } }) }) }) }
}
const labels = { lookupKey: 'sourdough baking', lookupNiche: 'Home Baking', lookupBucket: 'food' }

describe('one niche playbook reader for questions, directions and plan', () => {
  it('asks for sub-niche, niche and bucket keys, goal first', () => {
    const k = nichePlaybookKeys(labels, 'sell')
    expect(k[0]).toBe('sourdough baking#sell')
    expect(k).toContain('bucket:food#sell')
    expect(k[k.length - 1]).toBe('bucket:food')
  })
  it('finds a bucket-level playbook when no niche one exists (prod today)', async () => {
    const pb = await readNichePlaybook(fakeClient([row('bucket:food#sell'), row('bucket:food')]), nichePlaybookKeys(labels, 'sell'), { step: 'questions' })
    expect(pb?.key).toBe('bucket:food#sell')
  })
  it('fails open on a missing table, a slow read, or no keys', async () => {
    expect(await readNichePlaybook(fakeClient('throw'), ['x'], { step: 'plan' })).toBeNull()
    expect(await readNichePlaybook(fakeClient('hang'), ['x'], { step: 'plan', timeoutMs: 20 })).toBeNull()
    const seen: string[][] = []
    expect(await readNichePlaybook(fakeClient([], seen), [], { step: 'plan' })).toBeNull()
    expect(seen).toEqual([])
  })
  it('lets one wrap adjust the playbook for every step, and keeps the playbook if the wrap fails', async () => {
    const steps: string[] = []
    const wrap = async (pb: any, step: string) => { steps.push(step); return pb ? { ...pb, label: 'wrapped' } : pb }
    const pb = await readNichePlaybook(fakeClient([row('bucket:food')]), ['bucket:food'], { step: 'directions', wrap })
    expect(pb?.label).toBe('wrapped')
    expect(steps).toEqual(['directions'])
    const kept = await readNichePlaybook(fakeClient([row('bucket:food')]), ['bucket:food'], { step: 'plan', wrap: async () => { throw new Error('x') } })
    expect(kept?.key).toBe('bucket:food')
  })
})
