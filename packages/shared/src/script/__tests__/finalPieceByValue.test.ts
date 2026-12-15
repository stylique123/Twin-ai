import { describe, it, expect } from 'vitest'
import { finalPieceQuestion, answerSentence } from '../finalWriter'

const STORY = { id: 's1', text: 'I built the first version over a winter because my partner and I kept answering the same customer email twice.' }

describe('a piece of her lead story: the most useful piece first (owner, 10 Dec)', () => {
  it('asks for the result before when or who', () => {
    expect(finalPieceQuestion(STORY)?.key).toBe('mn:fo:piece:s1:result')
  })
  it('then the number, once the result is asked', () => {
    expect(finalPieceQuestion(STORY, { askedKeys: ['mn:fo:piece:s1:result'] })?.key).toBe('mn:fo:piece:s1:number')
  })
  it('never the same piece twice in a row', () => {
    expect(finalPieceQuestion(STORY, { lastPiece: 'result' })?.key).not.toBe('mn:fo:piece:s1:result')
  })
})

describe('her answer as a sentence: a brand name opens a sentence', () => {
  it('"FlowDesk shows who is replying now." stays as she said it (it was framed "It was flowDesk shows…")', () => {
    expect(answerSentence('FlowDesk shows who is replying now. No doubles.', 'mn:fo:piece:s1:result')).toBe('FlowDesk shows who is replying now. No doubles.')
  })
})

describe('a teach request asks for her rule first (Judge, 11 Dec: teach scored 5.7, 5 of 14 never taught)', () => {
  it('on teach, the lesson comes before the result', () => {
    expect(finalPieceQuestion(STORY, { goal: 'educate' })?.key).toBe('mn:fo:piece:s1:lesson')
    expect(finalPieceQuestion(STORY, { goal: 'sell' })?.key).toBe('mn:fo:piece:s1:result')
  })
})
