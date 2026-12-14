import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { cleanEndings, pickableEndings, bestEnding, chosenEnding, WRITER_GOAL, MAX_ENDINGS } from './herEndings'
import { flowBody, type FlowSetup } from './createFlowV1'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = join(here, '..', '..', '..', '..')
const ENDINGS = ['Comment BREW and I’ll send the brew guide', 'Follow for more coffee tips', 'Shop the grinder at the link in my bio']

describe('her endings list', () => {
  it('trims, drops blanks and repeats, keeps at most three', () => {
    expect(cleanEndings([' a ', '', 'A', 'b', 7, 'c', 'd'])).toEqual(['a', 'b', 'c'])
    expect(cleanEndings(null)).toEqual([])
    expect(MAX_ENDINGS).toBe(3)
  })

  it('Create offers only real asks, never templates', () => {
    expect(pickableEndings(['Comment [KEYWORD] for the guide', ENDINGS[1]])).toEqual([ENDINGS[1]])
  })
})

describe('Create preselects what the server would pick', () => {
  it('sell picks her shop ending, conversation her comment ending', () => {
    expect(bestEnding('sell', ENDINGS, 'grinder')).toBe(ENDINGS[2])
    expect(bestEnding('conversation', ENDINGS, 'coffee')).toBe(ENDINGS[0])
  })

  it('"Let Twin decide" and no goal preselect nothing and leave cta out', () => {
    expect(bestEnding('decide', ENDINGS, '')).toBeNull()
    expect(chosenEnding({ goal: 'decide', endings: ENDINGS, topic: '', picked: undefined })).toBeUndefined()
    expect(chosenEnding({ goal: null, endings: ENDINGS, topic: '', picked: undefined })).toBeUndefined()
  })

  it('her tap wins, "No ask" is null, and no endings leaves cta out', () => {
    expect(chosenEnding({ goal: 'sell', endings: ENDINGS, topic: '', picked: ENDINGS[1] })).toBe(ENDINGS[1])
    expect(chosenEnding({ goal: 'sell', endings: ENDINGS, topic: '', picked: null })).toBeNull()
    expect(chosenEnding({ goal: 'sell', endings: [], topic: '', picked: undefined })).toBeUndefined()
  })

  it('the goal map matches the server map (no drift)', () => {
    const src = readFileSync(join(ROOT, 'supabase', 'functions', '_shared', 'createFlowV1.ts'), 'utf8')
    for (const [flow, writer] of Object.entries(WRITER_GOAL)) expect(src).toMatch(new RegExp(`\\b${flow}: '${writer}'`))
  })
})

describe('the request carries her pick on every step', () => {
  const base: FlowSetup = { start: 'idea', reference_note: 'x', goal: 'sell', target_seconds: 60 }
  it('text, null, or left out', () => {
    expect(flowBody({ setup: { ...base, cta: ENDINGS[0] }, step: 'questions', answers: {}, skip: false }).cta).toBe(ENDINGS[0])
    expect(flowBody({ setup: { ...base, cta: null }, step: 'questions', answers: {}, skip: false })).toHaveProperty('cta', null)
    expect(flowBody({ setup: base, step: 'questions', answers: {}, skip: false })).not.toHaveProperty('cta')
  })
})
