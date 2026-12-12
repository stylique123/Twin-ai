import { describe, expect, it } from 'vitest'
import { pieceFor, scanCandidates, scanQuestionId, scanQuestions, keepScanPicks, type ScanRow } from '../scanQuestions'
import { answerToKnowledge, safeSourceRef } from '../../creatorQuestions'

const rows: ScanRow[] = [
  { id: '2c4b321f-f022-4968-aa5d-97b0a76b2ca1', kind: 'experience', text: 'I used to believe a cream had to tingle to work, until a toner left my chin peeling for a week.', source: 'transcript', times_seen: 2 },
  { id: '7ee19935-c708-4423-ab19-ee132d719713', kind: 'claim', text: 'We counted. Forty percent of our own support email was the same 12 questions.', source: 'transcript', times_seen: 1 },
  { id: 'aaaabbbb-c708-4423-ab19-ee132d719713', kind: 'opinion', text: 'Fragrance free on a label means nothing until you read the parfum line yourself.', source: 'transcript', times_seen: 3 },
  { id: 'ccccdddd-c708-4423-ab19-ee132d719713', kind: 'opinion', text: 'Too short.', source: 'caption' },
  { id: 'eeeeffff-c708-4423-ab19-ee132d719713', kind: 'opinion', text: 'He tells viewers to like the video, subscribe to the channel and visit woodsyleather.com for more.', source: 'transcript', times_seen: 9 },
  { id: '11112222-c708-4423-ab19-ee132d719713', kind: 'claim', text: 'A study done on more than 11,000 people showed that those who stay alone lose confidence.', source: 'transcript', times_seen: 9 },
]
const pick = (line: number, slot: string, strength: number, question: string) => ({ line, slot, strength, question })

describe('questions after the scan come from her own strong lines, never a bank', () => {
  it('drops lines that can never lead a script: calls to action, studies, too short', () => {
    const c = scanCandidates(rows).map((r) => r.id.slice(0, 4))
    expect(c).toEqual(expect.arrayContaining(['2c4b', '7ee1', 'aaaa']))
    expect(c).not.toContain('cccc')
    expect(c).not.toContain('eeee')
    expect(c).not.toContain('1111')
  })
  it('keeps strong, checked picks; story and result answers attach to her line, a view answer stands alone', () => {
    const cands = scanCandidates(rows)
    const L = (p: string) => cands.findIndex((r) => r.id.startsWith(p)) + 1
    const raw = JSON.stringify({ picks: [
      pick(L('aaaa'), 'view', 4, 'You say "fragrance free on a label means nothing" — what moment made you sure of that?'),
      pick(L('2c4b'), 'story', 5, 'That toner left your "chin peeling for a week" — what did you do next, and how did it end?'),
      pick(L('7ee1'), 'result', 5, 'When "forty percent of our own support email" was the same questions, what did you do about it?'),
    ] })
    const k = keepScanPicks(raw, cands, null, new Set())
    expect(k.questions.map((q) => q.slot)).toEqual(['story', 'result', 'view'])
    expect(k.questions[0]).toMatchObject({ id: 'scan_2c4b321ff022_result', ref: `mn:fo:piece:${rows[0]!.id}:result`, feeds: 'story', from: expect.stringContaining('peeling') })
    expect(k.questions[1]!.ref).toBe(`mn:fo:piece:${rows[1]!.id}:lesson`)
    expect(k.questions[2]!.ref).toBe('scan_aaaabbbbc708_why')
  })
  it('drops weak picks, wrong slots, new numbers and generic wording; one strong question is enough', () => {
    const cands = scanCandidates(rows)
    const L = (p: string) => cands.findIndex((r) => r.id.startsWith(p)) + 1
    const raw = JSON.stringify({ picks: [
      pick(L('2c4b'), 'story', 5, 'That toner left your "chin peeling for a week" — what did you do next, and how did it end?'),
      pick(L('aaaa'), 'view', 3, 'You say "fragrance free on a label means nothing" — what made you sure?'),
      pick(L('aaaa'), 'result', 5, 'You say "fragrance free on a label means nothing" — what result did you get?'),
      pick(L('7ee1'), 'result', 5, 'When "forty percent of our own support email" repeated, did it take 3 weeks to fix?'),
    ] })
    const k = keepScanPicks(raw, cands, null, new Set())
    expect(k.questions.map((q) => q.slot)).toEqual(['story'])
    expect(k.reasons).toMatchObject({ weak: 1, slot_kind: 1, new_number: 1 })
  })
  it('stable ids, never asked twice; a failed model call means no questions, not the bank', async () => {
    expect(scanQuestionId(rows[0]!.id, 'result')).toBe('scan_2c4b321ff022_result')
    const r = await scanQuestions(rows, {}, async () => { throw new Error('down') })
    expect(r.questions).toEqual([])
    expect(r.log.failed).toBe(true)
    const cands = scanCandidates(rows)
    const L = cands.findIndex((x) => x.id.startsWith('2c4b')) + 1
    const k = keepScanPicks(JSON.stringify({ picks: [pick(L, 'story', 5, 'That toner left your "chin peeling for a week" — what did you do next, and how did it end?')] }), cands, null, new Set(['scan_2c4b321ff022_result']))
    expect(k.questions).toEqual([])
  })
  it('the answer is saved under her line\'s story-piece key, so the writer reads it with that story', () => {
    const q = { id: 'scan_2c4b321ff022_result', ask: 'x?', kind: 'experience' as const, hint: '', sourceRef: `mn:fo:piece:${rows[0]!.id}:result` }
    const r = answerToKnowledge(q, 'I stopped every acid for a month and my skin calmed down.')
    expect(r.ok && r.row.source_ref).toBe(`asked:mn:fo:piece:${rows[0]!.id}:result`)
    expect(safeSourceRef({ id: 'keeps_explaining', sourceRef: 'drop table' })).toBe('keeps_explaining')
    expect(safeSourceRef({ id: 'onboarding_moment', sourceRef: 'mn:fo:story:first-moment' })).toBe('mn:fo:story:first-moment')
  })
})

describe('a question speaks to her, not about her', () => {
  it('drops a question that quotes the third-person summary ("tipped him")', () => {
    const r: ScanRow[] = [{ id: '33334444-c708-4423-ab19-ee132d719713', kind: 'claim', text: 'A customer tipped him $1,000 for being honest about a repair.', source: 'transcript', times_seen: 2 }]
    const k = keepScanPicks(JSON.stringify({ picks: [pick(1, 'result', 5, 'When a customer "tipped him $1,000 for being honest", what repair was it?')] }), scanCandidates(r), null, new Set())
    expect(k.questions).toEqual([])
    expect(k.reasons).toMatchObject({ third_person: 1 })
  })
  it('drops a question that quotes the summary verb back at her ("prefers using an awl", real creators 12 Dec)', () => {
    const r: ScanRow[] = [{ id: '55556666-c708-4423-ab19-ee132d719713', kind: 'opinion', text: 'prefers using an awl instead of a pencil for layout because the divot acts as a registration point', source: 'transcript', times_seen: 2 }]
    const k = keepScanPicks(JSON.stringify({ picks: [pick(1, 'view', 5, 'Why do you "prefers using an awl" for layout, and what moment made you sure of it?')] }), scanCandidates(r), null, new Set())
    expect(k.questions).toEqual([])
    expect(k.reasons).toMatchObject({ third_person: 1 })
  })
})

describe('never re-ask what her post already says (real creators, 12 Dec)', () => {
  it('asks the first piece the line does not tell', () => {
    expect(pieceFor('story', 'attempted to split a board with an axe and bad grain')).toBe('result')
    expect(pieceFor('story', 'attempted to split a board with an axe, resulting in the split running off toward a knot')).toBe('lesson')
    expect(pieceFor('result', 'automated quote to cash, dropping days outstanding from over 70 to 3')).toBe('lesson')
    expect(pieceFor('view', 'believes most luxury skincare is overpriced')).toBe('why')
  })
  it('a line that already tells every piece is not asked about', () => {
    const t = 'Last summer a client and I felt panicked when sales went from 40 to 3, which led to a rebuild, and I learned to price higher'
    expect(pieceFor('story', t)).toBeNull()
    const r: ScanRow[] = [{ id: '77778888-c708-4423-ab19-ee132d719713', kind: 'story', text: t, source: 'transcript', times_seen: 2 }]
    const k = keepScanPicks(JSON.stringify({ picks: [pick(1, 'story', 5, 'When sales "went from 40 to 3", what did you change first?')] }), scanCandidates(r), null, new Set())
    expect(k.questions).toEqual([])
  })
})

