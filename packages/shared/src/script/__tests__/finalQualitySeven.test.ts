import { describe, expect, it } from 'vitest'
import { leadsNextStepQuestion, NEXT_STEP_KEY, spokenCta, requestUnanswered, addedToBeat, audienceWordsFrom, audienceTopic, playbookLines, renderWidePlan } from '../finalWriter.js'

describe('quality to 7 (offline blind live-38, 10 Dec)', () => {
  it('a leads request with no call to action asks for her next step, and her answer is keyed as one', () => {
    const q = leadsNextStepQuestion({ note: 'the kinds of shared inbox setups small teams pick', goal: 'leads' })
    expect(NEXT_STEP_KEY.test(q.key)).toBe(true)
    expect(q.question).toMatch(/what should a viewer do next/i)
  })
  it('the call to action on file is said as a sentence with her words only', () => {
    expect(spokenCta('Calm Cream, 50 ml jar, link in bio', 'Calm Cream')).toBe('Calm Cream is at the link in my bio.')
    expect(spokenCta('Tide Mug, next batch drops in the shop, link in bio', 'Tide Mug')).toBe('The next batch drops in the shop, and Tide Mug is at the link in my bio.')
    expect(spokenCta('FlowDesk free 14-day trial, link in bio', 'FlowDesk')).toBe("FlowDesk's free 14-day trial is at the link in my bio.")
    expect(spokenCta('Book a call at the link', null)).toBe('Book a call at the link')
  })
  it('a topic question her material does not answer is unanswered; a story request about her is not a question', () => {
    const items = [{ ref: 'F1', id: 'a', origin: 'her_fact', text: 'When I read a label, I look for fragrance first.', layer: 'fact' as const }]
    expect(requestUnanswered('what the latest shared inbox update means for small teams', items)).not.toBeNull()
    expect(requestUnanswered('how I started weaving', items)).toBeNull()
  })
  it('a number said in words, and a past form, are hers', () => {
    expect(addedToBeat('It is twenty-eight dollars for a fifty milliliter jar.', ['Calm Cream is $28 for a 50 ml jar.']).numbers).toEqual([])
    expect(addedToBeat('I had to throw out forty jars.', ['I threw out forty jars.']).words).toEqual([])
  })
})

describe('her audience words (owner, 10 Dec: craft lines draw on the corpus, loops and Reddit)', () => {
  const plan = { beats: [{ n: 1, ref: 'P1', role: 'lead', source: 's1', story: 's1', text: 'I threw out a whole kiln load of bowls after the glaze ran.', must: true }], words: 12, budget: { words: 80, min: 40, max: 120 }, lead: 's1', support: null, writerOrder: true } as any
  const items = [
    { ref: 'B1', id: 'bg:0', origin: 'background', text: 'Her audience: potters starting to sell their work', layer: 'background' },
    { ref: 'B2', id: 'o:1', origin: 'audience_question', text: 'Reddit complaint: Glazing can easily ruin a piece after weeks of hard work.', layer: 'background' },
    { ref: 'B3', id: 'o:2', origin: 'niche_note', text: 'Niche topic: humorous tribute to ruined ceramic mugs', layer: 'background' },
    { ref: 'B4', id: 'o:3', origin: 'niche_note', text: 'Niche objection: weaving needs an expensive loom', layer: 'background' },
    { ref: 'B5', id: 'h:1', origin: 'her_fact', text: 'I think glaze is everything.', layer: 'background', opinion: true },
  ] as any
  it('ranks the outside lines closest to the request and her story, keeps her audience line, never her opinion', () => {
    const got = audienceWordsFrom(items, plan, 'the kiln load I lost', 3)
    expect(got[0]).toBe('potters starting to sell their work')
    expect(got[1]).toMatch(/^Glazing can easily ruin/)
    expect(got.join(' ')).not.toMatch(/glaze is everything/)
  })
  it('never treats a test viewer\'s question as her audience', () => {
    const got = audienceWordsFrom([...items, { ref: 'B9', id: 'o:9', origin: 'niche_note', text: 'Niche objection: How many kiln loads did you lose before glazing? asked by a test viewer', layer: 'background' }] as any, plan, 'the kiln load I lost', 6)
    expect(got.join(' ')).not.toMatch(/test viewer/)
  })
  it('lets a craft line use her audience\'s words, but never a number or other people', () => {
    const p = { ...plan, audience: ['Glazing can easily ruin a piece after weeks of hard work.', 'customers ask why it costs 40 dollars'] }
    const t = audienceTopic(p).join(' ')
    expect(t).toMatch(/Glazing/)
    expect(t).not.toMatch(/customers|40|weeks/)
  })
})

describe('the niche playbook reaches the writer (structure only)', () => {
  const pb = { key: 'handmade pottery#personal_brand', videos: 40, playbook: { opening: [{ id: 'story_cold_open', share: 0.45 }, { id: 'other', share: 0.3 }], hook: { moves: [{ id: 'result_first', share: 0.3 }] }, story: { share: 0.6, median_at_pct: 0.1 }, close: [{ id: 'question_to_viewer', share: 0.35 }] } }
  it('turns the playbook into plain structure lines, and none under 10 videos', () => {
    const lines = playbookLines(pb)
    expect(lines.join(' ')).toMatch(/dropping straight into the story \(45%\)/)
    expect(lines.join(' ')).toMatch(/close with a question to the viewer \(35%\)/)
    expect(lines.join(' ')).not.toMatch(/other/)
    expect(playbookLines({ ...pb, videos: 6 })).toEqual([])
    expect(playbookLines(null)).toEqual([])
  })
  it('is shown to the writer only when the plan carries it', () => {
    const plan = { beats: [{ n: 1, ref: 'P1', role: 'lead', source: 's1', story: 's1', text: 'I threw out a whole kiln load.', must: true }], words: 7, budget: { words: 80, min: 40, max: 120 }, lead: 's1', support: null, writerOrder: true } as any
    expect(renderWidePlan(plan)).not.toMatch(/TOP VIDEOS IN HER NICHE/)
    expect(renderWidePlan({ ...plan, playbook: playbookLines(pb) })).toMatch(/TOP VIDEOS IN HER NICHE ARE BUILT/)
  })
})

describe('off-topic lead → ask (Quill fix 2)', () => {
  it('reads the fit answer and fails open', async () => {
    const { parseLeadFit, leadFitUser } = await import('../finalWriter')
    expect(parseLeadFit('{"fits":false,"why":"x"}')).toBe(false)
    expect(parseLeadFit('{"fits":true}')).toBe(true)
    expect(parseLeadFit('not json')).toBeNull()
    expect(leadFitUser(' bike mistakes ', 'my first kiln')).toBe('REQUEST: bike mistakes\nSTORY: my first kiln')
  })
})

describe('one repeat check (clean-up step D)', () => {
  it('a sentence that opens with an earlier one\'s first 6 words is a repeat; a shorter shared start is not', async () => {
    const { sameFirstWords: sameOpening } = await import('../finalWriter.js')
    expect(sameOpening('Three summers ago at my kitchen table, Noor tried it.', 'Three summers ago at my kitchen table, my friend Noor tried a cream.')).toBe(true)
    expect(sameOpening('I made the first jar.', 'I made the first jar of balm in winter.')).toBe(false)
  })
})
