// TEST VIEWERS v2 ("Crowd"), owner 10 Dec: the viewers critique and pick; they never write.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { tallyPick, repeatedLine, brainSays, normalizeNotes, notesPrompt, revisePrompt, KEEP_AT, MAX_NOTES } from './crowdParse.js'

describe('crowdParse', () => {
  it('tallies both orders, so a viewer who always picks A cancels out', () => {
    const allA = { votes: Array.from({ length: 10 }, () => ({ pick: 'A', why: 'x' })) }
    expect(tallyPick(allA, allA)).toMatchObject({ original: 10, revision: 10 })
    const revWins = tallyPick({ votes: Array.from({ length: 10 }, (_, i) => ({ pick: i < 7 ? 'B' : 'A' })) }, { votes: Array.from({ length: 10 }, (_, i) => ({ pick: i < 7 ? 'A' : 'B' })) })
    expect(revWins).toMatchObject({ original: 6, revision: 14 })
    expect(revWins.revision).toBeGreaterThanOrEqual(KEEP_AT)
    expect(tallyPick(null, 'junk')).toMatchObject({ original: 0, revision: 0 })
  })

  it('finds a hook retold by the next line (the old loop\'s main failure)', () => {
    expect(repeatedLine(['My partner and I kept answering the exact same customer email twice.', 'We kept answering the exact same customer email twice.'])).toBe('1~2')
    expect(repeatedLine(['My first kiln load came out with every mug glued to the shelf.', 'That happened because I glazed the bottoms.'])).toBeNull()
  })

  it('the Reddit brain: plan audience, then outside items the writer saw, then her niche Reddit closest to the request; never a test viewer', () => {
    const says = brainSays({
      planAudience: ['My skin stings after every new cream'],
      outside: [{ kind: 'reddit', text: 'Barrier damage makes everything burn' }, { kind: 'trend', text: 'a trend that is not audience words' }, { kind: 'objection', text: 'Is this tested? (asked by a test viewer)' }],
      reddit: [{ text: 'I wish someone explained fragrance free labels', weight: 1 }, { text: 'Unrelated pottery chatter here', weight: 9 }],
      request: 'why fragrance-free matters for sensitive skin labels',
    })
    expect(says[0]).toBe('My skin stings after every new cream')
    expect(says).toContain('Barrier damage makes everything burn')
    expect(says.join(' ')).not.toMatch(/trend that is not|test viewer/)
    expect(says.indexOf('I wish someone explained fragrance free labels')).toBeLessThan(says.indexOf('Unrelated pottery chatter here'))
  })

  it(`keeps at most ${MAX_NOTES} notes and drops junk`, () => {
    const n = normalizeNotes({ viewers: [{ who: 'Sceptic', left_at: 2, why: 'ad' }, { who: '', why: 'x' }], notes: ['Line 1: a', 'Line 2: b', '', 'Line 3: c', 'Line 4: d'] })
    expect(n?.notes).toEqual(['Line 1: a', 'Line 2: b', 'Line 3: c'])
    expect(n?.viewers).toHaveLength(1)
    expect(normalizeNotes('nope')).toBeNull()
  })

  it('prompts carry her niche words, the request, the numbered script, her material and the plan', () => {
    const b = { niche: 'skincare', subNiche: 'sensitive skin', audience: 'women with reactive skin', says: ['It burns'] }
    const p = notesPrompt(b, 'why fragrance-free', 'educate', ['One.', 'Two.'])
    expect(p).toContain('- It burns'); expect(p).toContain('1. One.\n2. Two.')
    const r = revisePrompt({ request: 'req', goal: 'sell', voice: 'warm', material: 'MATERIAL', plan: 'BEAT PLAN', draft: [{ section: 'Hook', line: 'One.', source_ids: ['F1'] }], checked: ['One.'], notes: ['Line 1: sharper'] })
    expect(r).toContain('MATERIAL'); expect(r).toContain('BEAT PLAN'); expect(r).toContain('"source_ids":["F1"]'); expect(r).toContain('- Line 1: sharper'); expect(r).toContain('HER VOICE: warm')
    expect(r).not.toContain('WORD LIMIT')
    expect(revisePrompt({ request: 'req', goal: 'sell', material: 'M', plan: 'P', draft: [], checked: [], notes: [], maxWords: 90 })).toContain('never more than 90 spoken words')
  })
})

describe('the old rewrite loop is gone (one flow)', () => {
  const AUDIENCE = readFileSync(resolve(__dirname, 'audience.ts'), 'utf8')
  it('no AUDIENCE_REWRITE switch, no hook swap, no line rewrites, no pretend questions filed as her audience', () => {
    expect(AUDIENCE).not.toMatch(/AUDIENCE_REWRITE|audienceRewriteOn|openingWithHook|hookRewritePrompt|scriptRewritePrompt|fileNote\(/)
    expect(AUDIENCE).toMatch(/runCrowd\(g, log\)/)
  })
})

// ── runCrowd with the database and the model mocked.
process.env.SUPABASE_URL ||= 'https://stub.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'stub-service-role-key'
const state = { updates: [] as Array<Record<string, unknown>>, job: null as unknown, herWork: 0, revisionVotes: 8, shortRevision: false, maxWords: null as number | null }
function chain(table: string): unknown {
  const self: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'not', 'is', 'or', 'order', 'limit', 'ilike']) self[m] = () => self
  self.maybeSingle = async () => (table === 'jobs' ? { data: state.job, error: null } : { data: null, error: null })
  self.update = (row: Record<string, unknown>) => { if (table === 'generations') state.updates.push(row); return self }
  self.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], count: table === 'script_edits' ? state.herWork : 0, error: null }).then(res)
  return self
}
vi.mock('../db.js', () => ({ db: { from: (t: string) => chain(t), rpc: async () => ({ data: [], error: null }) } }))
vi.mock('../jobs/inventionRecheck.js', () => ({
  liveRecheckDeps: async () => ({}),
  recheckInputs: async () => ({ ledger: [], products: [], target: null }),
  finalCheckContext: () => ({ plan: { beats: [], budget: state.maxWords ? { words: state.maxWords, min: 1, max: state.maxWords } : undefined }, items: [], ckOpts: {}, finOpts: {} }),
  // The writer's own check: here it passes every line through.
  runFinalChain: (script: Array<{ line: string }>) => ({ script, hooks: ['h'], cut: 0 }),
}))
vi.mock('../generated/finalWriter.js', () => ({ renderBeatPlan: () => 'PLAN' }))
vi.mock('../generated/factsOnly.js', () => ({ renderFactsOnlyBlock: () => 'MATERIAL' }))
vi.mock('../generated/shotListSync.js', () => ({ resyncShotListToScript: () => {} }))
vi.mock('../gemini.js', () => ({
  geminiJson: async (system: string, prompt: string) => {
    if (system.includes('NOTES')) return { viewers: [{ who: 'Scroller', left_at: 2, why: 'retold' }], notes: ['Line 2: retells line 1'] }
    if (system.startsWith('You write short') && state.shortRevision) return { script: [{ section: 'Hook', line: 'Mugs glued.', source_ids: ['F1'] }] }
    if (system.startsWith('You write short')) return { script: [{ section: 'Hook', line: 'Every mug came out glued to the shelf.', source_ids: ['F1'] }, { section: 'Story', line: 'I had glazed the bottoms, so I spent a whole evening grinding glaze off the shelves with a stone.', source_ids: ['F2'] }] }
    // Pick: the original is version A when the prompt's A block holds the original's first line.
    const originalIsA = prompt.indexOf('My first kiln load') < prompt.indexOf('Every mug came out')
    const v = state.revisionVotes
    return { votes: Array.from({ length: 10 }, (_, i) => ({ who: `v${i}`, pick: (i < v) === originalIsA ? 'B' : 'A', why: 'w' })), winner: 'A' }
  },
  geminiEmbed: async () => null,
}))
const gen = () => ({ id: 'g1', user_id: 'u1', reference_note: 'why the bottom is not glazed', profile: { niche: 'pottery', sub_niche: 'mugs' },
  blueprint: { check_status: 'checked', script: [{ section: 'Hook', line: 'My first kiln load came out with every mug glued to the shelf.' }, { section: 'Story', line: 'My first kiln load was ruined, every mug glued to the shelf.' }], hook_options: [] } })
beforeEach(() => { state.updates = []; state.herWork = 0; state.revisionVotes = 8; state.shortRevision = false; state.maxWords = null; state.job = { payload: { generation_id: 'g1', ledger: { final_writer: true, facts_only: true } } } })

describe('runCrowd', () => {
  it('keeps the revision when the viewers prefer it blind (16 of 20), and records it', async () => {
    const { runCrowd } = await import('./crowd.js')
    const r = await runCrowd(gen(), () => {})
    expect(r.record).toMatchObject({ why: 'kept', votes: { original: 4, revision: 16 } })
    const bp = state.updates.at(-1)!.blueprint as { script: Array<{ line: string }>; crowd: { why: string }; crowd_original: unknown }
    expect(bp.script[0].line).toBe('Every mug came out glued to the shelf.')
    expect(bp.crowd.why).toBe('kept')
    expect(bp.crowd_original).toBeTruthy()
  })
  it('leaves the script alone when the viewers prefer the original', async () => {
    state.revisionVotes = 3
    const { runCrowd } = await import('./crowd.js')
    const r = await runCrowd(gen(), () => {})
    expect(r.record.why).toBe('viewers_prefer_original')
    const bp = state.updates.at(-1)!.blueprint as { script: Array<{ line: string }> }
    expect(bp.script[0].line).toMatch(/^My first kiln load/)
  })
  it('never changes a script she has started working on', async () => {
    state.herWork = 1
    const { runCrowd } = await import('./crowd.js')
    const r = await runCrowd(gen(), () => {})
    expect(r.record.why).toBe('her_work')
    expect((state.updates.at(-1)!.blueprint as { script: Array<{ line: string }> }).script[0].line).toMatch(/^My first kiln load/)
  })
  it('a revision that drops more than 15% of the words is not offered to the viewers', async () => {
    state.shortRevision = true
    const { runCrowd } = await import('./crowd.js')
    expect((await runCrowd(gen(), () => {})).record.why).toBe('shorter')
  })
  it('a revision past the writer\'s word ceiling is not offered (the ceiling rule wins)', async () => {
    state.maxWords = 26
    const { runCrowd } = await import('./crowd.js')
    expect((await runCrowd(gen(), () => {})).record.why).toBe('too_long')
  })
  it('a script that is not from the final writer is recorded, not changed', async () => {
    state.job = { payload: { generation_id: 'g1', ledger: { final_writer: false } } }
    const { runCrowd } = await import('./crowd.js')
    expect((await runCrowd(gen(), () => {})).record.why).toBe('not_final_writer')
  })
})
