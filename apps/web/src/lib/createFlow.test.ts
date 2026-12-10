// Create flow v5: the order switch and the two-step contract
// (design-handoff/specs/create-flow-v5-two-step.md). Fictional fixtures only.
import { describe, it, expect } from 'vitest'
import {
  flowOrder, readTwoStepSignal, readPickAngle, readAngles, angleRequestFields, readFlowStepReply, rememberTwoStep, twoStepKnown,
  rememberDirection, directionChosen, isYesNo, questionCountLead, SKIP_BUTTON_LABEL, PICK_ANGLE_CODE,
} from './createFlow'
import { QE_DEFAULT_SKIP_LABEL } from './qeV2'

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } }
const A = [
  { kind: 'feeling_story', label: 'Tell the moment it happened', gist: 'The first morning' },
  { kind: 'result_first', label: 'Show it working', gist: 'Open the bag' },
]

describe('the order switch', () => {
  it("keeps today's order until the server says otherwise", () => {
    expect(flowOrder(false)).toEqual(['direction', 'write', 'questions', 'write'])
  })
  it('two-step: questions, then the direction, then the script', () => {
    expect(flowOrder(true)).toEqual(['questions', 'direction', 'write'])
  })
  it('moves only on an explicit boolean from the server, per account', () => {
    const s = mem()
    expect(twoStepKnown('u1', s)).toBe(false)
    rememberTwoStep('u1', readTwoStepSignal({ code: 'NEEDS_STORY' }), s)
    expect(twoStepKnown('u1', s)).toBe(false)
    rememberTwoStep('u1', readTwoStepSignal({ angle_after_answers: 'yes' }), s)
    expect(twoStepKnown('u1', s)).toBe(false)
    rememberTwoStep('u1', readTwoStepSignal({ angle_after_answers: true }), s)
    expect(twoStepKnown('u1', s)).toBe(true)
    expect(twoStepKnown('u2', s)).toBe(false)
    rememberTwoStep('u1', readTwoStepSignal({ angle_after_answers: false }), s)
    expect(twoStepKnown('u1', s)).toBe(false)
  })
})

describe('what the request carries', () => {
  it("today's order: the picked angle, as before, and no new field", () => {
    expect(angleRequestFields({ twoStep: false, angles: A, picked: 'result_first' }))
      .toEqual({ angle: { kind: 'result_first', gist: 'Open the bag', offered: ['feeling_story', 'result_first'] } })
    expect(angleRequestFields({ twoStep: false, angles: A, picked: null })).toEqual({})
  })
  it('two-step: the first request asks for the questions step, with no angle', () => {
    expect(angleRequestFields({ twoStep: true, angles: [], picked: null })).toEqual({ flow_step: 'questions' })
  })
  it('two-step: once the questions are done, it asks for the directions', () => {
    expect(angleRequestFields({ twoStep: true, angles: [], picked: null, questionsDone: true })).toEqual({ flow_step: 'directions' })
  })
  it('two-step: after the pick, the angle rides the request and no step is asked', () => {
    const r = angleRequestFields({ twoStep: true, angles: A, picked: 'feeling_story', questionsDone: true })
    expect(r.angle?.kind).toBe('feeling_story')
    expect(r.flow_step).toBeUndefined()
  })
  it('two-step: nothing offered means write now, without a direction or a step', () => {
    expect(angleRequestFields({ twoStep: true, angles: [], picked: null, declined: true, questionsDone: true })).toEqual({})
  })
})

describe("reading the server's free steps", () => {
  it('questions with questions are the question screen (a NEEDS_STORY body)', () => {
    const r = readFlowStepReply({ flow_step: 'questions', questions: [{ field: 'f', question: 'q?' }], can_skip: true })
    expect(r?.kind).toBe('questions')
    if (r?.kind === 'questions') expect(r.body.code).toBe('NEEDS_STORY')
  })
  it('questions with none means go on to the directions', () => {
    expect(readFlowStepReply({ flow_step: 'questions', questions: [] })).toEqual({ kind: 'no_questions' })
  })
  it('directions are read as angles: kind, label, gist only, at most three', () => {
    const r = readFlowStepReply({ flow_step: 'directions', directions: [{ kind: 'result_first', label: 'Show it working', gist: 'g', opening: 'o', uses: [], needs: [] }] })
    expect(r).toEqual({ kind: 'directions', angles: [{ kind: 'result_first', label: 'Show it working', gist: 'g' }] })
  })
  it('a written script is not a step', () => {
    expect(readFlowStepReply({ id: 'g1', blueprint: {} })).toBeNull()
    expect(readFlowStepReply(null)).toBeNull()
  })
})

describe('reading PICK_ANGLE', () => {
  it('reads the angles the server sent, and nothing else', () => {
    const r = readPickAngle({ code: PICK_ANGLE_CODE, angles: [...A, { kind: 'x' }, { gist: 'no kind' }], error: 'Your answers are in.' })
    expect(r?.angles.map((a) => a.kind)).toEqual(['feeling_story', 'result_first'])
    expect(r?.lead).toBe('Your answers are in.')
  })
  it('any other body is not a pick', () => {
    expect(readPickAngle({ code: 'NEEDS_STORY', angles: A })).toBeNull()
    expect(readPickAngle(undefined)).toBeNull()
  })
  it('caps at three and falls back to the kind for a missing label', () => {
    expect(readAngles([1, 2, 3, 4].map((i) => ({ kind: `k${i}`, gist: `g${i}` })))).toHaveLength(3)
    expect(readAngles([{ kind: 'k', gist: 'g' }])[0].label).toBe('k')
  })
  it('a picked direction is remembered per build', () => {
    const s = mem()
    expect(directionChosen('b1', s)).toBe(false)
    rememberDirection('b1', s)
    expect(directionChosen('b1', s)).toBe(true)
    expect(directionChosen('b2', s)).toBe(false)
  })
})

describe('the question screen', () => {
  it('yes/no comes only from the explicit quick answers', () => {
    expect(isYesNo({ quick: ['Yes', 'No'] })).toBe(true)
    expect(isYesNo({ quick: ['no', 'yes'] })).toBe(true)
    expect(isYesNo({ quick: ['Yes', 'No', 'Not sure'] })).toBe(false)
    expect(isYesNo({ quick: [] })).toBe(false)
    expect(isYesNo({})).toBe(false)
  })
  it('the intro counts the questions and keeps the rest of the server lead', () => {
    expect(questionCountLead(1, 'A few specific questions first. You can skip them and write now.'))
      .toBe('One specific question first. You can skip it and write now.')
    expect(questionCountLead(3, 'A few specific questions first. You can skip them and write now.'))
      .toBe('Three specific questions first. You can skip them and write now.')
    expect(questionCountLead(2, 'One question to make this script yours. You can skip it and write now.'))
      .toBe('Two questions to make this script yours. You can skip them and write now.')
    expect(questionCountLead(1, 'One question first: a real story of yours for this script.'))
      .toBe('One question first: a real story of yours for this script.')
    expect(questionCountLead(2, 'No remix has been used.')).toBe('Two questions. No remix has been used.')
    expect(questionCountLead(1, '')).toBe('One question.')
    expect(questionCountLead(9, '')).toBe('Three questions.')
  })
  it('the skip button says Skip whatever the server label', () => {
    expect(SKIP_BUTTON_LABEL).toBe('Skip')
    expect(QE_DEFAULT_SKIP_LABEL).not.toBe(SKIP_BUTTON_LABEL)
  })
})

describe('the plan card draws nothing when it has nothing', () => {
  it('an empty plan has no content, so no divider is drawn around it', async () => {
    const { videoPlanHasContent } = await import('./videoPlanContent')
    expect(videoPlanHasContent({ angle: null, knowledge: [], readyFacts: null }, 'idea', null, false)).toBe(false)
  })
})
