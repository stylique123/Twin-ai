// THE QUESTIONS AFTER THE SCAN NAME HER OWN MATERIAL, AND INVENT NOTHING.
import { describe, it, expect } from 'vitest'
import { scanQuestionsFor, scanQuestionId, bankQuestionsFor, type ScanKnowledgeRow } from '../scanQuestions'
import { OPENING_THREE, answerToKnowledge } from '../creatorQuestions'

const row = (p: Partial<ScanKnowledgeRow> & { id: string; kind: string; text: string }): ScanKnowledgeRow => ({
  basis: 'stated', source: 'transcript', ...p,
})

// A real-shaped scan: a coffee roaster.
const ROWS: ScanKnowledgeRow[] = [
  row({ id: 'k-topic', kind: 'topic', text: 'pour-over ratios', basis: 'demonstrated', source: 'caption' }),
  row({
    id: 'k-op', kind: 'opinion', text: 'Believes dark roast hides bad beans',
    evidence: 'Dark roast is how cheap beans hide their flaws.',
  }),
  row({ id: 'k-exp', kind: 'experience', text: 'Lost a café client after switching suppliers' }),
]
const PRODUCTS = [{ id: 'p-1', name: 'Colombia Medium Roast' }]
const FALLBACK = bankQuestionsFor({})

/** Every word of a question is template text or her own. */
const TEMPLATE_WORDS = new Set(`what's one real result someone got from what changed for them and how long did it take
you've posted about what happened the first time you tried it yourself and what changed after
you said what happened that made you believe that from your videos what happened that made you see it this way`
  .split(/\s+/))
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9'’-]+/g, ' ').split(' ').filter(Boolean)

describe('scanQuestionsFor', () => {
  it('asks one product, one topic, one opinion, in that order', () => {
    const plan = scanQuestionsFor({ rows: ROWS, products: PRODUCTS, fallback: FALLBACK })
    expect(plan.basis).toBe('scan')
    expect(plan.questions.map((q) => q.id)).toEqual([
      scanQuestionId('product', 'p-1'), scanQuestionId('topic', 'k-topic'), scanQuestionId('opinion', 'k-op'),
    ])
    expect(plan.questions[0].ask).toBe("What's one real result someone got from Colombia Medium Roast? What changed for them, and how long did it take?")
    expect(plan.questions[1].ask).toBe("You've posted about pour-over ratios. What happened the first time you tried it yourself, and what changed after?")
    // Her own spoken sentence is quoted, not the extractor's third-person distillate.
    expect(plan.questions[2].ask).toBe('You said "Dark roast is how cheap beans hide their flaws". What happened that made you believe that?')
  })

  it('a product question names the product', () => {
    const plan = scanQuestionsFor({ rows: [], products: PRODUCTS, fallback: FALLBACK })
    expect(plan.questions).toHaveLength(1)
    expect(plan.questions[0].ask).toContain('Colombia Medium Roast')
  })

  it('uses her stated offer only when the library is empty', () => {
    const plan = scanQuestionsFor({ rows: [], products: [], profile: { offer: '1:1 roasting lessons' }, fallback: FALLBACK })
    expect(plan.questions[0].id).toBe(scanQuestionId('product', 'offer'))
    expect(plan.questions[0].ask).toContain('1:1 roasting lessons')
  })

  it('a topic question names her topic; sentences are not topics', () => {
    const plan = scanQuestionsFor({
      rows: [
        row({ id: 't-long', kind: 'topic', text: 'She often talks about how she started roasting in her garage. It took years.' }),
        row({ id: 't-ok', kind: 'covered', text: 'cold brew at home', basis: 'demonstrated', source: 'caption' }),
      ],
      fallback: FALLBACK,
    })
    expect(plan.questions.map((q) => q.id)).toEqual([scanQuestionId('topic', 't-ok')])
    expect(plan.questions[0].ask).toContain('cold brew at home')
  })

  it('an opinion without her own sentence is framed as from her videos, never "You said"', () => {
    const plan = scanQuestionsFor({
      rows: [row({ id: 'o', kind: 'opinion', text: 'Light roasts show the farm, not the roaster' })],
      fallback: FALLBACK,
    })
    expect(plan.questions[0].ask).toBe('From your videos: "Light roasts show the farm, not the roaster". What happened that made you see it this way?')
  })

  it('never quotes a caption, an inferred row, a private row or one she switched off', () => {
    const plan = scanQuestionsFor({
      rows: [
        row({ id: 'a', kind: 'opinion', text: 'Caption opinions prove nothing at all', source: 'caption' }),
        row({ id: 'b', kind: 'opinion', text: 'A guess the extractor made about her', basis: 'inferred' }),
        row({ id: 'c', kind: 'topic', text: 'my divorce', basis: 'demonstrated', sensitive: true }),
        row({ id: 'd', kind: 'topic', text: 'latte art', creator_excluded_at: '2026-11-01' }),
      ],
      fallback: FALLBACK,
    })
    expect(plan.basis).toBe('niche_bank')
  })

  it('skips a quote too long to use whole, rather than cutting it', () => {
    const long = 'x'.repeat(150)
    const plan = scanQuestionsFor({ rows: [row({ id: 'o', kind: 'opinion', text: long, evidence: long })], fallback: FALLBACK })
    expect(plan.basis).toBe('niche_bank')
  })

  it('falls back to the niche bank, unchanged, when the scan found nothing usable', () => {
    const plan = scanQuestionsFor({ rows: [], products: [], fallback: FALLBACK })
    expect(plan.basis).toBe('niche_bank')
    expect(plan.questions).toBe(FALLBACK)
    expect(plan.questions.map((q) => q.id)).toEqual([...OPENING_THREE])
  })

  it('never re-asks: an answered or skipped id, or an answered topic, is skipped', () => {
    const plan = scanQuestionsFor({
      rows: ROWS, products: PRODUCTS, fallback: FALLBACK,
      alreadyPut: [scanQuestionId('product', 'p-1')],
      answeredTopics: [scanQuestionId('topic', 'k-topic')],
    })
    expect(plan.questions.map((q) => q.id)).toEqual([scanQuestionId('opinion', 'k-op')])
    const keyed = scanQuestionsFor({
      rows: [row({ id: 'z', kind: 'topic', text: 'espresso dialing', topic_key: 'story:espresso' })],
      answeredTopics: ['story:espresso'], fallback: FALLBACK,
    })
    expect(keyed.basis).toBe('niche_bank')
  })

  it('fills spare slots from what is left, up to three, without asking the same thing twice', () => {
    const plan = scanQuestionsFor({
      rows: [
        row({ id: 't1', kind: 'topic', text: 'grinder burrs', source: 'caption', basis: 'demonstrated' }),
        row({ id: 't2', kind: 'topic', text: 'Grinder burrs', source: 'caption', basis: 'demonstrated' }),
        row({ id: 't3', kind: 'topic', text: 'water hardness', source: 'caption', basis: 'demonstrated' }),
        row({ id: 't4', kind: 'topic', text: 'milk steaming', source: 'caption', basis: 'demonstrated' }),
        row({ id: 't5', kind: 'topic', text: 'decaf myths', source: 'caption', basis: 'demonstrated' }),
      ],
      fallback: FALLBACK,
    })
    expect(plan.questions.map((q) => q.id)).toEqual(['scan:topic:t1', 'scan:topic:t3', 'scan:topic:t4'])
  })

  it('puts no text in a question that is not a template word or her own', () => {
    const plan = scanQuestionsFor({ rows: ROWS, products: PRODUCTS, fallback: FALLBACK })
    const hers = new Set(words([...ROWS.flatMap((r) => [r.text, r.evidence ?? '']), ...PRODUCTS.map((p) => p.name)].join(' ')))
    for (const q of plan.questions) {
      for (const w of words(q.ask)) {
        expect(TEMPLATE_WORDS.has(w) || hers.has(w), `"${w}" in "${q.ask}" is neither template nor hers`).toBe(true)
      }
    }
  })

  it('answers save as asked rows with a stable source_ref and the topic', () => {
    const q = scanQuestionsFor({ rows: ROWS, products: PRODUCTS, fallback: FALLBACK }).questions[1]
    expect(q.topicKey).toBe('scan:topic:k-topic')
    const r = answerToKnowledge(q, 'My first pour-over was 1:12 and tasted like tea; 1:16 fixed it.')
    expect(r.ok && r.row.source).toBe('asked')
    expect(r.ok && r.row.source_ref).toBe('asked:scan:topic:k-topic')
  })
})
