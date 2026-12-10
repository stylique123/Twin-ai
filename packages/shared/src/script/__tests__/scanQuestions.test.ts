import { describe, expect, it } from 'vitest'
import { pickScanAnchors, scanQuestionId, scanQuestions, type ScanRow } from '../scanQuestions'

const rows: ScanRow[] = [
  { id: '2c4b321f-f022-4968-aa5d-97b0a76b2ca1', kind: 'experience', text: 'I used to believe a cream had to tingle to work, until a toner left my chin peeling for a week.', source: 'transcript', times_seen: 2 },
  { id: '7ee19935-c708-4423-ab19-ee132d719713', kind: 'claim', text: 'We counted. Forty percent of our own support email was the same 12 questions.', source: 'transcript', times_seen: 1 },
  { id: 'aaaabbbb-c708-4423-ab19-ee132d719713', kind: 'opinion', text: 'Fragrance free on a label means nothing until you read the parfum line yourself.', source: 'transcript', times_seen: 3 },
  { id: 'ccccdddd-c708-4423-ab19-ee132d719713', kind: 'opinion', text: 'Too short.', source: 'caption' },
]

describe('questions after the scan come from her own posts', () => {
  it('one post per slot: a story, a result with a number, a view', () => {
    const a = pickScanAnchors(rows)
    expect(a.map((x) => [x.row.id.slice(0, 4), x.slot.piece])).toEqual([['2c4b', 'more'], ['7ee1', 'result'], ['aaaa', 'why']])
  })
  it('stable ids, never asked twice', async () => {
    const id = scanQuestionId(rows[0]!.id, 'more')
    expect(id).toBe('scan_2c4b321ff022_more')
    const r = await scanQuestions(rows, {}, async () => '{}', { alreadyAsked: [id] })
    expect(r.log.anchors).toBe(2)
  })
  it('only rewritten, checked questions are shown; fewer than 2 means the screen keeps the bank', async () => {
    const call = async () => JSON.stringify({ questions: [
      { key: `mn:fo:piece:${rows[0]!.id}:more`, question: 'When that toner left your chin peeling for a week, what did you stop using first?' },
      { key: `mn:fo:piece:${rows[1]!.id}:result`, question: 'Once you saw forty percent of support email was the same 12 questions, what did you change that week?' },
      { key: `mn:fo:piece:${rows[2]!.id}:why`, question: 'Which brand lied to you in 2019?' },
    ] })
    const r = await scanQuestions(rows, { niche: 'fragrance-free skincare' }, call)
    expect(r.questions.map((q) => q.id)).toEqual(['scan_2c4b321ff022_more', 'scan_7ee19935c708_result'])
    expect(r.questions[0]).toMatchObject({ kind: 'experience', ask: expect.stringContaining('peeling') })
    const one = await scanQuestions(rows, {}, async () => JSON.stringify({ questions: [{ key: `mn:fo:piece:${rows[0]!.id}:more`, question: 'When that toner left your chin peeling for a week, what did you stop using first?' }] }))
    expect(one.questions).toEqual([])
  })
})
