import { describe, expect, it } from 'vitest'
import { anchorsFor, checkSharpened, intentOf, sharpenPrompt, sharpenQuestions, type SharpenCtx, type SharpenQuestion } from '../questionSharpen'

// Real shapes from prod question_asks (10 Dec, test panel). The old sentences are the six fixed templates.
const story = { id: 'f1cf5654-334a-46fa-b295-14c7dd30ae9d', text: 'We once paid for a big help desk for our four-person team, and within a month half our replies were going out twice.' }
const ctx: SharpenCtx = {
  note: 'why small teams should not buy a help desk yet',
  product: { name: 'FlowDesk', facts: ['FlowDesk is a shared inbox for small support teams.'] },
  stories: [story, { id: 'x2', text: 'My first warp tangled on the back beam.' }],
  niche: 'SaaS for small support teams',
  goal: 'educate',
}
const pieceWhen: SharpenQuestion = { key: `mn:fo:piece:${story.id}:when`, kind: 'story', question: `In your story "We once paid for a big help desk for…", when did it happen?` }
const storyQ: SharpenQuestion = { key: 'mn:fo:story:desk-help-should-small-teams', kind: 'story', question: 'For "why small teams should not buy a help desk yet": tell one time this really happened in your own work. When was it, what went on, and what did you do?' }
const ingr = () => 'proof'

describe('specific questions from her material', () => {
  it('anchors a story-piece question on the story its key names', () => {
    const a = anchorsFor(pieceWhen, ctx)
    expect(a[0]).toEqual({ label: 'her story', text: story.text })
  })
  it('anchors a request question on her idea and the closest story of hers, not an unrelated one', () => {
    const a = anchorsFor(storyQ, ctx)
    expect(a.map((x) => x.label)).toEqual(['her idea for this video', 'a related story of hers'])
    expect(a[1]!.text).toContain('help desk')
  })
  it('keeps what is asked (intent from the key)', () => {
    expect(intentOf(pieceWhen)).toMatch(/moment this happened/)
    expect(intentOf({ ...pieceWhen, key: `mn:fo:piece:${story.id}:number` })).toMatch(/exact number/)
  })
  it('accepts a question that names her details and adds nothing', () => {
    const r = checkSharpened('When half your replies started going out twice on the big help desk, what was the first reply you noticed?', pieceWhen, anchorsFor(pieceWhen, ctx), ctx)
    expect(r).toEqual({ ok: true })
  })
  it('refuses a new number', () => {
    const r = checkSharpened('Were half your replies going out twice on the big help desk for 3 weeks?', pieceWhen, anchorsFor(pieceWhen, ctx), ctx)
    expect(r).toEqual({ ok: false, reason: 'new_number' })
  })
  it('allows a number she gave', () => {
    const c2 = { ...ctx, stories: [{ ...story, text: 'We paid $400 a month for a big help desk and half our replies went out twice.' }] }
    const r = checkSharpened('What made you stop paying the $400 a month for that big help desk with replies going out twice?', pieceWhen, anchorsFor(pieceWhen, c2), c2)
    expect(r).toEqual({ ok: true })
  })
  it('refuses a new name', () => {
    const r = checkSharpened('Was it Zendesk that sent your replies out twice on the help desk?', pieceWhen, anchorsFor(pieceWhen, ctx), ctx)
    expect(r).toEqual({ ok: false, reason: 'new_name' })
  })
  it('refuses an event she never told (a question that says it happened asserts a fact)', () => {
    const r = checkSharpened('When you tested the help desk with a microwave timer on stage, what did your four-person team say?', pieceWhen, anchorsFor(pieceWhen, ctx), ctx)
    expect(r).toEqual({ ok: false, reason: 'new_event' })
  })
  it('keeps the request-fact ask as it is (it already quotes her request)', async () => {
    const q = { key: 'mn:fo:request:bowl-microwave-moss', kind: 'claim', question: 'Your request asks "can a Moss Bowl go in the microwave". What is the true answer?' }
    let calls = 0
    const r = await sharpenQuestions([q], ctx, ingr, async () => { calls++; return '{}' })
    expect(r.questions).toEqual([q])
    expect(calls).toBe(0)
  })
  it('refuses the old template phrasing and niche-only wording', () => {
    expect(checkSharpened('Tell one time this really happened with the help desk replies?', storyQ, anchorsFor(storyQ, ctx), ctx)).toMatchObject({ ok: false, reason: 'generic' })
    expect(checkSharpened('What do most support teams get wrong about software these days?', storyQ, anchorsFor(storyQ, ctx), ctx)).toMatchObject({ ok: false, reason: 'not_hers' })
  })
  it('one model call; keys, kinds and quick answers unchanged; a bad rewrite keeps the old sentence', async () => {
    let calls = 0
    const call = async () => { calls++; return JSON.stringify({ questions: [
      { key: pieceWhen.key, question: 'When half your replies started going out twice on the big help desk, what did a customer say?' },
      { key: storyQ.key, question: 'In 2019, what did your niche get wrong?' },
    ] }) }
    const { questions, log } = await sharpenQuestions([pieceWhen, { ...storyQ, quick: ['Yes'] }], ctx, ingr, call)
    expect(calls).toBe(1)
    expect(questions[0]!.key).toBe(pieceWhen.key)
    expect(questions[0]!.question).toMatch(/going out twice/)
    expect(questions[1]).toEqual({ ...storyQ, quick: ['Yes'] })
    expect(log).toMatchObject({ asked: 2, sharpened: 1, kept: 1, failed: false })
  })
  it('a failed or slow model keeps every question as it was', async () => {
    const slow = () => new Promise<string>((res) => setTimeout(() => res('{}'), 50))
    const r = await sharpenQuestions([pieceWhen], ctx, ingr, slow, { timeoutMs: 5 })
    expect(r.questions).toEqual([pieceWhen])
    expect(r.log.failed).toBe(true)
    const bad = await sharpenQuestions([pieceWhen], ctx, ingr, async () => 'not json')
    expect(bad.questions).toEqual([pieceWhen])
  })
  it('niche moves and pains go in the prompt only as guidance for choosing', () => {
    const p = sharpenPrompt([{ q: pieceWhen, ingredient: 'proof', anchors: anchorsFor(pieceWhen, ctx) }], { ...ctx, nicheMoves: ['open on a result in the first 2 seconds'], pains: ['replies get lost between teammates'] })
    expect(p.prompt).toMatch(/never as her facts/)
    expect(p.prompt).toContain(story.text)
    expect(p.prompt).toContain('SaaS for small support teams')
  })
})

describe('the niche playbook only says what top videos lead with', () => {
  it('reads hook moves and openings as short lines; nothing without a playbook', async () => {
    const { playbookMoves } = await import('../questionSharpen')
    expect(playbookMoves(null)).toEqual([])
    expect(playbookMoves({ videos: 112, playbook: { hook: { moves: [{ id: 'result_first', share: 0.42 }] }, opening: [{ id: 'show_problem', share: 31 }] } }))
      .toEqual(['hook: result first (42% of top videos)', 'opening: show problem (31%)'])
  })
})

describe('product research feeds the product questions (connection map row 17)', () => {
  it('keeps only what buyers ask, complain about or miss; never competitors or news', async () => {
    const { buyerLines, sharpenPrompt } = await import('../questionSharpen')
    const lines = buyerLines([
      { kind: 'competitor', name: 'Cropster', detail: 'Cropster is the industry standard for roast profiling.' },
      { kind: 'complaint', name: 'sync', detail: 'Roast logs often fail to sync between the roaster laptop and a phone.' },
      { kind: 'question', name: 'q', detail: 'Can I log a roast without a connected probe?' },
      { kind: 'news', name: 'n', detail: 'A new roaster model launched this month with built-in logging.' },
      { kind: 'gap', name: 'g', detail: 'No simple app for home roasters with one small machine.' },
    ])
    expect(lines).toHaveLength(3)
    expect(lines.join(' ')).not.toMatch(/Cropster|launched/)
    const p = sharpenPrompt([], { note: 'RoastLog App', product: { name: 'RoastLog App' }, stories: [], buyers: lines })
    expect(p.prompt).toMatch(/never name another brand/)
    expect(buyerLines(null)).toEqual([])
  })
})
