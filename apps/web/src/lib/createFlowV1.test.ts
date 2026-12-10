import { describe, it, expect } from 'vitest'
import { flowBody, readFlowReply, setupProblem, errorText, type FlowSetup } from './createFlowV1'

const idea: FlowSetup = { start: 'idea', reference_note: 'Why I roast on Mondays', goal: 'teach', target_seconds: 60 }

describe('setup the server would refuse is refused first', () => {
  it('sell and leads need a product', () => {
    expect(setupProblem({ ...idea, goal: 'sell' })).toMatch(/product/)
    expect(setupProblem({ ...idea, goal: 'leads', selected_product_id: 'p1' })).toBeNull()
  })
  it('"same" length needs a video she liked', () => {
    expect(setupProblem({ ...idea, target_seconds: 'same' })).not.toBeNull()
    expect(setupProblem({ start: 'gallery', reference_url: 'https://youtube.com/shorts/abcDEF12345', goal: 'decide', target_seconds: 'same' })).toBeNull()
  })
  it('each start needs its own input', () => {
    expect(setupProblem({ ...idea, reference_note: ' ' })).not.toBeNull()
    expect(setupProblem({ start: 'product', goal: 'teach', target_seconds: 30 })).not.toBeNull()
  })
})

describe('the request body', () => {
  it('carries the contract fields and every answer on every step', () => {
    const b = flowBody({ setup: idea, step: 'questions', answers: { k1: 'a' }, skip: false })
    expect(b).toEqual({ start: 'idea', goal: 'teach', target_seconds: 60, flow_step: 'questions', readiness_answers: { k1: 'a' }, skip_questions: false, reference_note: 'Why I roast on Mondays', selected_product_id: null })
  })
  it('a write carries the direction and its key, and refuses without them', () => {
    const b = flowBody({ setup: idea, step: 'write', answers: {}, skip: false, direction: { kind: 'result_first', gist: 'g' }, idempotencyKey: 'key-1' })
    expect(b.direction).toEqual({ kind: 'result_first', gist: 'g' })
    expect(b.idempotency_key).toBe('key-1')
    expect(() => flowBody({ setup: idea, step: 'write', answers: {}, skip: false, idempotencyKey: 'k' })).toThrow()
    expect(() => flowBody({ setup: idea, step: 'write', answers: {}, skip: false, direction: { kind: 'x', gist: 'g' } })).toThrow()
  })
  it('a link start sends the transcript with the link', () => {
    const b = flowBody({ setup: { start: 'reference', reference_url: 'https://youtube.com/shorts/abcDEF12345', goal: 'decide', target_seconds: 'same' }, step: 'questions', answers: {}, skip: false, transcriptId: 't-1' })
    expect(b.reference_url).toBe('https://youtube.com/shorts/abcDEF12345')
    expect(b.transcript_id).toBe('t-1')
    expect(b.target_seconds).toBe('same')
  })
})

describe('reading the replies', () => {
  it('questions, with their ingredient, at most three', () => {
    const r = readFlowReply({ flow_step: 'questions', goal_resolved: 'educate', questions: [1, 2, 3, 4].map((i) => ({ key: `k${i}`, ingredient: 'proof', question: `q${i}?` })) })
    expect(r?.step).toBe('questions')
    if (r?.step === 'questions') { expect(r.questions).toHaveLength(3); expect(r.questions[0].ingredient).toBe('proof'); expect(r.goalResolved).toBe('educate') }
  })
  it('directions keep label, gist, her hook, uses and needs', () => {
    const r = readFlowReply({ flow_step: 'directions', directions: [{ kind: 'result_first', label: 'Show it working', gist: 'g', hook: 'It sold out by nine.', uses: [{ id: 'u', text: 'sold out' }], needs: [], playbook: { key: 'coffee#teach', videos: 112 } }] })
    expect(r).toEqual({ step: 'directions', goalResolved: null, directions: [{ kind: 'result_first', label: 'Show it working', gist: 'g', hook: 'It sold out by nine.', uses: [{ id: 'u', text: 'sold out' }], needs: [], playbookVideos: 112 }] })
  })
  it('a write needs an id; a stop says what is missing', () => {
    expect(readFlowReply({ flow_step: 'write' })).toBeNull()
    expect(readFlowReply({ flow_step: 'write', id: 'g1', blueprint: {} })?.step).toBe('write')
    expect(readFlowReply({ flow_step: 'stop', reason: 'no_material', missing: ['a story'], refunded: true })).toEqual({ step: 'stop', reason: 'no_material', missing: ['a story'], questions: [], refunded: true })
  })
  it('anything else is not understood', () => {
    expect(readFlowReply({ id: 'g1' })).toBeNull()
    expect(readFlowReply(null)).toBeNull()
  })
  it('errors in plain words', () => {
    expect(errorText(402, null)).toMatch(/plan/)
    expect(errorText(400, { error: 'Pick a product.' })).toBe('Pick a product.')
  })
})

describe('"Make a new version"', () => {
  it('rides the write only, so the server writes a new script instead of replaying', async () => {
    const { flowBody } = await import('./createFlowV1')
    const setup = { start: 'reference', reference_url: 'https://youtube.com/shorts/abcDEF12345', goal: 'teach', target_seconds: 60, regenerate: true } as const
    expect(flowBody({ setup, step: 'directions', answers: {}, skip: false, transcriptId: 't' })).not.toHaveProperty('regenerate')
    expect(flowBody({ setup, step: 'write', answers: {}, skip: false, transcriptId: 't', direction: { kind: 'k', gist: 'g' }, idempotencyKey: 'x' }).regenerate).toBe(true)
  })
})

describe('the script parts', () => {
  it('questions carry what she has and what is missing, and nothing unknown', () => {
    const r = readFlowReply({ flow_step: 'questions', questions: [], have: ['hook', 'problem', 'vibe'], missing: ['proof'] })
    expect(r).toMatchObject({ step: 'questions', have: ['hook', 'problem'], missing: ['proof'] })
  })
  it('a playbook of null shows nothing', () => {
    const r = readFlowReply({ flow_step: 'directions', directions: [{ kind: 'k', gist: 'g', playbook: null }] })
    expect(r).toMatchObject({ directions: [{ playbookVideos: null }] })
  })
})

describe('the live edge shapes (10 Dec): unlabelled write, 409 question or stop', () => {
  it('a saved row with no flow_step is the write', () => {
    expect(readFlowReply({ id: 'g1', blueprint: { title: 't' }, final_writer: true })).toMatchObject({ step: 'write', id: 'g1' })
  })
  it('a question raised during the write is a question step, keyed by field', () => {
    const r = readFlowReply({ code: 'NEEDS_STORY', can_skip: true, questions: [{ field: 'mn:fo:x', kind: 'story', question: 'What happened that morning?' }] })
    expect(r).toMatchObject({ step: 'questions', questions: [{ key: 'mn:fo:x', question: 'What happened that morning?', canSkip: true }] })
  })
  it('a thin stop says what to add, and nothing was kept', () => {
    const r = readFlowReply({ code: 'NEEDS_STORY', questions: [], remedies: ['Add one real result (Your knowledge)'], stop_reason: 'thin', final_writer: true })
    expect(r).toMatchObject({ step: 'stop', reason: 'thin', missing: ['Add one real result (Your knowledge)'], refunded: true })
  })
  it('an unknown body is still nothing', () => {
    expect(readFlowReply({ hello: 1 })).toBeNull()
  })
})
