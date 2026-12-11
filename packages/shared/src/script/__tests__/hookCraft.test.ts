import { describe, it, expect } from 'vitest'
import { buildBeatPlan, widenPlan, spokenCta, checkAgainstPlan } from '../finalWriter'
import type { WriterItem } from '../factsOnly'
import {
  hookMovesFor, hookPasses, retellsLater, pickHook, gateHooks, seededOrder, hookWriterPrompt, hookJudgePrompt,
  endingTail, endingPasses, openAndClose, HOOK_WRITER_SYSTEM, HOOK_JUDGE_SYSTEM, ENDING_WRITER_SYSTEM, pickEnding, endingWriterPrompt, endingJudgePrompt, HOOK_MOVE_HOW,
} from '../hookCraft'
import { v1Directions, kindWeights, type V1Card } from '../createFlowV1'

const items: WriterItem[] = [
  { ref: 'F1', id: 's1', origin: 'her_story', layer: 'fact', text: 'I threw out forty jars over about three weeks before I got the emulsion right.' },
  { ref: 'F2', id: 's2', origin: 'her_story', layer: 'fact', text: 'Every store cream I tried left my cheeks red by lunchtime, so I made my own in my kitchen.' },
  { ref: 'F3', id: 's3', origin: 'her_fact', layer: 'fact', text: 'The batch I threw out taught me more than any good one.' },
  { ref: 'F4', id: 'pf:calm:0', origin: 'product_fact', layer: 'fact', productId: 'calm', field: 'price', text: 'Calm Cream is $28 for a 50 ml glass jar.' },
  { ref: 'F5', id: 'offer:calm', origin: 'offer', layer: 'fact', productId: 'calm', text: 'Calm Cream, link in bio' },
]
const product = { id: 'calm', name: 'Calm Cream' }
const note = 'Tell the story of how I made Calm Cream'
const plan0 = buildBeatPlan(items, { sel: { lead: 's1', support: null } as never, note, product, products: [product], budget: { words: 140, min: 120, max: 155 }, goal: 'sell' })
const plan = widenPlan(plan0, items, { note, products: [product] })
const ck = { targetProductId: 'calm', products: [product], note }
const script = [
  'Every store cream I tried left my cheeks red by lunchtime.',
  'So I made my own in my kitchen.',
  'I threw out forty jars over about three weeks before I got the emulsion right.',
  'Calm Cream is $28 for a 50 ml glass jar.',
  'Calm Cream is at the link in my bio.',
]

describe('hook moves from the niche playbook', () => {
  const pb = { videos: 86, playbook: { hook: { moves: [{ id: 'buyer_callout', share: 0.23 }, { id: 'reveal_verdict', share: 0.48 }, { id: 'other', share: 0.2 }, { id: 'cold_open', share: 0.05 }] } } }
  it('takes the playbook moves first, by share, then fills from the goal defaults', () => {
    expect(hookMovesFor(pb, 'personal_brand')).toEqual(['reveal_verdict', 'buyer_callout', 'confession', 'cold_open'])
  })
  it('C13: a result-first card puts its other move first when the goal is sell or leads', () => {
    expect(hookMovesFor(null, 'sell', 4, 'result_first')[0]).toBe('stakes_number')
    expect(hookMovesFor(null, 'leads', 4, 'result_first').indexOf('reveal_verdict')).toBe(1)
    expect(hookMovesFor(null, 'personal_brand', 4, 'result_first')[0]).toBe('reveal_verdict')
  })
  it('H1: to sell or get leads, the buyer\'s pain comes first and a verdict-first open goes last, whatever the playbook says', () => {
    expect(hookMovesFor(pb, 'sell')).toEqual(['buyer_callout', 'confession', 'stakes_number', 'cold_open'])
    expect(hookMovesFor(null, 'leads')[0]).toBe('buyer_callout')
    expect(hookMovesFor(null, 'educate')[0]).toBe('buyer_callout')
    expect(hookMovesFor(null, 'conversations')[0]).toBe('confession')
    expect(hookMovesFor({ videos: 50, playbook: { hook: { moves: [{ id: 'reveal_verdict', share: 0.9 }] } } }, 'sell', 6)).toEqual(['buyer_callout', 'confession', 'stakes_number', 'cold_open', 'reveal_verdict'])
  })
  it('ignores a playbook under 10 videos and unknown or rare moves', () => {
    expect(hookMovesFor({ ...pb, videos: 6 }, 'sell')).toEqual(['buyer_callout', 'confession', 'stakes_number', 'cold_open'])
    expect(hookMovesFor(pb, 'educate')).toEqual(['reveal_verdict', 'buyer_callout', 'contrarian_order', 'insider_credential'])
    expect(hookMovesFor(pb, 'sell')).not.toContain('other')
  })
  it('puts the moves of the direction she picked first', () => {
    expect(hookMovesFor(pb, 'sell', 4, 'feeling_story').slice(0, 2)).toEqual(['cold_open', 'confession'])
  })
  it('every move it can return has a spoken how-to', () => {
    for (const g of ['sell', 'leads', 'educate', 'authority', 'conversations', 'personal_brand', 'followers', 'entertain', null]) for (const m of hookMovesFor(null, g)) expect(HOOK_MOVE_HOW[m]).toBeTruthy()
  })
})

describe('the hook fact gate', () => {
  it('passes her own line cut down', () => {
    expect(hookPasses('I threw out forty jars before I got the emulsion right.', plan, items, ck)).toBeTruthy()
  })
  it('drops a hook with a number she never said', () => {
    expect(hookPasses('I threw out ninety jars before I got the emulsion right.', plan, items, ck)).toBeNull()
  })
  it('drops an invented result', () => {
    expect(hookPasses('My cream sold out in two days after one video.', plan, items, ck)).toBeNull()
  })
  it('passes a fact-free line to the viewer in the request\'s words', () => {
    expect(hookPasses('If your cheeks go red after every store cream, this is for you.', plan, items, ck)).toBeTruthy()
  })
  it('drops a generic filler hook', () => {
    expect(hookPasses('Let me tell you a quick story.', plan, items, ck)).toBeNull()
  })
  it('never lets a hook retell a later line', () => {
    expect(retellsLater('I threw out forty jars over about three weeks before I got the emulsion right.', script)).toBe(true)
    expect(retellsLater('The batch I threw out taught me more than any good one.', script)).toBe(false)
  })
  it('gates, dedupes and skips copies of line 1', () => {
    const g = gateHooks([
      { text: 'The batch I threw out taught me more than any good one.', move: 'confession' },
      { text: 'The batch I threw out taught me more than any good one!', move: 'confession' },
      { text: script[0], move: 'cold_open' },
      { text: 'My cream sold out in two days.', move: 'stakes_number' },
    ], plan, items, ck, script)
    expect(g.map((x) => x.move)).toEqual(['confession'])
  })
})

describe('the blind pick', () => {
  it('keeps the writer\'s line 1 unless a new hook beats it by the margin', () => {
    expect(pickHook(['own', 'a', 'b'], [6, 6.5, 2]).changed).toBe(false)
    const p = pickHook(['own', 'a', 'b'], [6, 8, 2])
    expect(p.changed).toBe(true)
    expect(p.hook).toBe('a')
    expect(p.ranked).toEqual(['a', 'own', 'b'])
  })
  it('a failed judge call changes nothing', () => {
    expect(pickHook(['own', 'a'], [-1, -1]).hook).toBe('own')
  })
  it('the order shown to the judge is a fixed shuffle', () => {
    const o = seededOrder(8, 42)
    expect([...o].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(seededOrder(8, 42)).toEqual(o)
  })
  it('prompts carry the moves, the material and the rest of the script, never who wrote a line', () => {
    const w = hookWriterPrompt({ note, goal: 'sell', plan, moves: ['confession', 'buyer_callout'], script })
    expect(w).toContain('confession:')
    expect(w).toContain('[F1]')
    expect(w).toContain('2. So I made my own')
    const j = hookJudgePrompt({ note, goal: 'sell', candidates: ['x', 'y'], script })
    expect(j).toContain('0. x')
    // H2/H3: the judge sees how it ends and scores relevance, the gap the ending closes, and line 2 adding.
    expect(j).toContain('HOW IT ENDS (its last 2 lines): Calm Cream is $28 for a 50 ml glass jar. Calm Cream is at the link in my bio.')
    expect(j).toMatch(/RELEVANCE:.*"you"/)
    expect(j).toMatch(/GAP:.*ending actually answers/)
    expect(j).toMatch(/LINE 2 ADDS:/)
    expect(j).not.toMatch(/writer|own line|material/i)
  })
})

describe('endings', () => {
  const ctaSpoken = [spokenCta('Calm Cream, link in bio', 'Calm Cream'), 'Calm Cream, link in bio']
  it('replaces only the call to action when the script ends on it', () => {
    expect(ctaSpoken[0]).toBe('Calm Cream is at the link in my bio.')
    expect(endingTail(script, ctaSpoken)).toBe(1)
  })
  it('takes both closing questions when the script ends on two', () => {
    expect(endingTail(['a.', 'b.', 'How many do you answer?', 'That is the point.', 'What would you have done?'], [])).toBe(3)
    expect(endingTail(['a.', 'b.', 'c.', 'd.', 'e.'], [])).toBe(2)
  })
  it('passes her payoff line then her call to action with fact-free words around it', () => {
    expect(endingPasses(['The batch I threw out taught me more than any good one.', 'If you want one, Calm Cream is at the link in my bio.'], script.slice(0, 4), plan, items, ck, ctaSpoken)).toHaveLength(2)
  })
  it('drops an ending that repeats a line, invents a fact, asks twice or invents a call to action', () => {
    const head = script.slice(0, 4)
    expect(endingPasses(['Calm Cream is $28 for a 50 ml glass jar.', ctaSpoken[0]!], head, plan, items, ck, ctaSpoken)).toBeNull()
    expect(endingPasses(['Over a thousand customers love it now.', ctaSpoken[0]!], head, plan, items, ck, ctaSpoken)).toBeNull()
    expect(endingPasses(['What would you do?', 'Have you tried it?'], head, plan, items, ck, ctaSpoken)).toBeNull()
    const noCta = { ...plan, beats: plan.beats.filter((b) => b.role !== 'cta') }
    expect(endingPasses(['DM me the word cream and I will send it.'], head, noCta, items, ck, [])).toBeNull()
  })
  it('keeps the writer\'s ending unless a new one beats it by the margin', () => {
    expect(pickEnding([['own'], ['a'], ['b']], [6, 6.5, 5]).changed).toBe(false)
    expect(pickEnding([['own'], ['a'], ['b']], [6, 5, 8])).toEqual({ ending: ['b'], changed: true })
  })
  it('prompts state the goal ending and the call to action as spoken', () => {
    const w = endingWriterPrompt({ note, goal: 'sell', plan, script, tail: 1, ctaLine: ctaSpoken[0] })
    expect(w).toContain('Calm Cream is at the link in my bio.')
    expect(w).toContain('REPLACES the last 1 line(s)')
    expect(endingJudgePrompt({ note, goal: 'sell', head: script.slice(0, 4), candidates: [['x'], ['y']] })).toContain('1. y')
  })
})

describe('directions follow the niche playbook', () => {
  const cards: V1Card[] = [
    { kind: 'result_first', label: 'Show it working', gist: '', opening: 'r', uses: [], needs: [] },
    { kind: 'feeling_story', label: 'The moment', gist: '', opening: 'f', uses: [], needs: [] },
    { kind: 'problem_question', label: 'The question', gist: '', opening: 'q', uses: [], needs: [] },
    { kind: 'contrarian_claim', label: 'The flip', gist: '', opening: 'c', uses: [], needs: [] },
  ]
  it('counts the corpus hook moves that had no card before (mid_step, insider_credential, counted_list)', () => {
    const w = kindWeights({ key: 'bucket:making#sell', videos: 73, playbook: { hook: { moves: [{ id: 'mid_step', share: 0.5 }, { id: 'insider_credential', share: 0.2 }, { id: 'counted_list', share: 0.1 }] } } })
    expect(w.feeling_story).toBe(0.5)
    expect(w.result_first).toBe(0.2)
    expect(w.problem_question).toBe(0.1)
  })
  it('orders her 3 cards by how the niche\'s top videos open, and says which playbook it used', () => {
    const d = v1Directions(cards, { key: 'bucket:making#sell', videos: 73, playbook: { hook: { moves: [{ id: 'mid_step', share: 0.5 }, { id: 'contrarian_order', share: 0.2 }] } } })
    expect(d.map((c) => c.kind)).toEqual(['feeling_story', 'contrarian_claim', 'result_first'])
    expect(d[0]!.playbook).toEqual({ key: 'bucket:making#sell', videos: 73 })
  })
})

describe('openAndClose: the one call site', () => {
  const beats = script.map((line, k) => ({ section: k === 0 ? 'Hook' : k === script.length - 1 ? 'CTA' : 'Story', line, source_ids: [] as string[] }))
  const ctaSpoken = [spokenCta('Calm Cream, link in bio', 'Calm Cream')]
  const fake = (judge: (cands: string[]) => number[]) => async (system: string, user: string) => {
    if (system === HOOK_WRITER_SYSTEM) return { hooks: [{ text: 'The batch I threw out taught me more than any good one.', move: 'confession' }, { text: 'My cream sold out in two days.', move: 'stakes_number' }] }
    if (system === ENDING_WRITER_SYSTEM) return { endings: [{ lines: [{ text: 'The batch I threw out taught me more than any good one.' }, { text: 'If you want one, Calm Cream is at the link in my bio.' }] }, { lines: [{ text: 'Over a thousand customers love it.' }, { text: ctaSpoken[0] }] }] }
    const cands = [...user.matchAll(/^(\d+)\. (.+)$/gm)].filter((m) => !/^(?:THE|CANDIDATE)/.test(m[2]!)).map((m) => m[2]!)
    const shown = user.split('CANDIDATE')[1] ?? ''
    const list = [...shown.matchAll(/^(\d+)\. (.+)$/gm)].map((m) => m[2]!)
    void cands
    return { scores: judge(list).map((score, i) => ({ i, score })) }
  }
  it('installs the judged hook and ending, with their sources, and offers the top hooks', async () => {
    const r = await openAndClose({ beats, plan, items, ckOpts: ck, note, goal: 'sell', ctaSpoken, seed: 1, call: fake((l) => l.map((x) => (/taught me/.test(x) ? 9 : 4))) })
    expect(r.beats[0]!.line).toBe('The batch I threw out taught me more than any good one.')
    expect(r.beats[0]!.source_ids).toEqual(['s3'])
    expect(r.record.hook).toMatchObject({ passed: 1, changed: true })
    expect(r.hookOptions?.[0]).toBe('The batch I threw out taught me more than any good one.')
    // The ending the judge liked says the new hook again, so the writer's ending stays.
    expect(r.record.ending).toMatchObject({ tail: 1, passed: 1, changed: false })
    expect(r.beats[r.beats.length - 1]!.line).toBe('Calm Cream is at the link in my bio.')
  })
  it('installs a new ending when the hook stays', async () => {
    const r = await openAndClose({ beats, plan, items, ckOpts: ck, note, goal: 'sell', ctaSpoken, seed: 1, hooks: false, call: fake((l) => l.map((x) => (/taught me/.test(x) ? 9 : 4))) })
    expect(r.beats.slice(-2).map((b) => b.line)).toEqual(['The batch I threw out taught me more than any good one.', 'If you want one, Calm Cream is at the link in my bio.'])
    expect(r.beats.slice(-2).map((b) => b.section)).toEqual(['Point', 'CTA'])
    expect(r.beats[r.beats.length - 1]!.source_ids).toEqual(['offer:calm'])
  })
  it('every installed line survives the re-check the worker runs on the saved plan', async () => {
    for (const hooks of [true, false]) {
      const r = await openAndClose({ beats, plan, items, ckOpts: ck, note, goal: 'sell', ctaSpoken, seed: 1, hooks, call: fake((l) => l.map((x) => (/taught me/.test(x) ? 9 : 4))) })
      const re = checkAgainstPlan(r.beats as Array<Record<string, unknown>>, plan, items, ck)
      const kept = re.record.lines.filter((l) => l.kept).map((l) => l.line)
      // Her call to action comes back as written on file (the finish says it again, as it does for the writer's own CTA line); every other installed line is kept as is.
      for (const b of r.beats) {
        if (b.section === 'CTA') { expect(kept).toContain('Calm Cream, link in bio'); continue }
        expect(kept).toContain(b.line)
      }
    }
  })
  it('changes nothing when the judges prefer the writer\'s own lines or a call fails', async () => {
    const r = await openAndClose({ beats, plan, items, ckOpts: ck, note, goal: 'sell', ctaSpoken, seed: 1, call: fake((l) => l.map((x) => (/taught me/.test(x) ? 2 : 8))) })
    expect(r.beats.map((b) => b.line)).toEqual(script)
    const bad = await openAndClose({ beats, plan, items, ckOpts: ck, note, goal: 'sell', ctaSpoken, seed: 1, call: async () => { throw new Error('429') } })
    expect(bad.beats.map((b) => b.line)).toEqual(script)
    expect(bad.hookOptions).toBeNull()
  })
})
