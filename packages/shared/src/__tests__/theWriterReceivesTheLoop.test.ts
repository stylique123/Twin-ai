// THE WRITER RECEIVES THE LOOP (plan v7.1 Q5, Q6, V3, V4, S1, S4).
//
// ⚠️ Her answers for this video, her pillars, her style note and her own lines,
// and the house structure (hook → problem → her story → re-hook → method →
// payoff → one CTA) were each built and never handed to the writer. These pin
// the rendered block and the edge wiring, including the retry.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { profileForSeconds } from '../script/templates/scriptTemplates'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  HOUSE_STRUCTURE, answersForThisVideo, pillarsFrom, renderHouseStructure, renderWriterLoop,
} from '../script/planner/writerLoop'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const EDGE = readFileSync(join(REPO, 'supabase/functions/generate-blueprint/index.ts'), 'utf8')

describe('the house structure', () => {
  it('is the owner order, with the re-hook between her story and the method, and the CTA last', () => {
    expect(HOUSE_STRUCTURE.map((b) => b.id)).toEqual(['hook', 'problem', 'proof', 'rehook', 'method', 'payoff', 'cta'])
  })
  it('standard and deep carry a re-hook; sprint leaves it out', () => {
    expect(renderHouseStructure('standard')).toMatch(/Re-hook/)
    expect(renderHouseStructure('deep')).toMatch(/Re-hook/)
    expect(renderHouseStructure('sprint')).not.toMatch(/Re-hook/)
  })
  it('names the phased build-up and the single CTA', () => {
    const s = renderHouseStructure('standard')
    expect(s).toMatch(/ends with a pull into the next/)
    expect(s).toMatch(/exactly one, and it is the last line/)
  })
  it('maps seconds to profiles with the one picker the word band uses (scriptTemplates)', () => {
    expect(profileForSeconds(30)).toBe('sprint')
    expect(profileForSeconds(60)).toBe('standard')
    expect(profileForSeconds(90)).toBe('deep')
    expect(profileForSeconds(undefined)).toBe('standard')
  })
})

describe('her answers and pillars', () => {
  it('takes mn:* answers and readiness answers, drops skips and repeats', () => {
    const a = answersForThisVideo({ 'mn:story': 'The first batch cracked in the kiln.', other: 'x', 'mn:skip': 'skip' }, { goal: 'The first batch cracked in the kiln.', offer: 'A starter kit.' })
    expect(a.map((x) => x.text)).toEqual(['The first batch cracked in the kiln.', 'A starter kit.'])
  })
  it('reads pillars as a list or a comma string', () => {
    expect(pillarsFrom({ contentPillars: ['Glazes', 'glazes', 'Kiln days'] })).toEqual(['Glazes', 'Kiln days'])
    expect(pillarsFrom({ contentPillars: 'Glazes, Studio life' })).toEqual(['Glazes', 'Studio life'])
    expect(pillarsFrom(null)).toEqual([])
  })
  it('renders voice first, then answers, pillars and the structure', () => {
    const out = renderWriterLoop({
      answers: [{ key: 'mn:story', text: 'The first batch cracked.' }], pillars: ['Glazes'], profile: 'standard',
      voice: { cardBlock: 'VOICE CARD', styleNote: 'Short, dry.', sampleLines: ['Clay remembers everything.'] },
    })
    const order = ['HER VOICE', 'her answers for THIS video', 'Her content pillars', 'THE HOUSE STRUCTURE'].map((k) => out.indexOf(k))
    expect(order.every((i) => i >= 0)).toBe(true)
    expect([...order].sort((x, y) => x - y)).toEqual(order)
  })
})

describe('the edge wiring', () => {
  it('the block sits straight after the hook rule in the writer brief', () => {
    expect(EDGE).toMatch(/\$\{hookRule\}\$\{writerLoopBlock \?/)
  })
  it('ONE FLOW: no WRITER_LOOP switch is read; the loop block is built for every account', () => {
    expect(EDGE).not.toContain("Deno.env.get('WRITER_LOOP')")
    expect(EDGE).not.toContain('writerLoopOn(')
    expect(EDGE).toContain('const writerLoopBlock = (() => {')
  })
  it('the voice card is not repeated at the tail when the loop carries it (V4)', () => {
    expect(EDGE).toMatch(/\$\{writerLoopCarriesVoice \? '' : voiceCardBlock\}/)
  })
})

describe('plan v7.1 S7: the CTA is last', () => {
  it('moves the CTA line to the end without adding or dropping', async () => {
    const { moveCtaLast } = await import('../script/planner/spineComplete')
    const s = [{ section: 'hook', line: 'A' }, { section: 'cta', line: 'Link in bio.' }, { section: 'build', line: 'B' }]
    const r = moveCtaLast(s)
    expect(r.moved).toBe(true)
    expect(r.script.map((b) => b.line)).toEqual(['A', 'B', 'Link in bio.'])
    expect(moveCtaLast(r.script).moved).toBe(false)
  })
  it('the edge runs it for every account', () => {
    expect(EDGE).toMatch(/if \(blueprint && typeof blueprint === 'object' && Array\.isArray\(\(blueprint as \{ script\?: unknown \}\)\.script\)\) \{\s+try \{\s+const bpc = blueprint as Record<string, unknown>\s+const r = moveCtaLast\(/)
  })
})

describe('plan v7.1 V5/V6: the voice is used and repaired', () => {
  it('V6: profile samples first, else her pasted text split into real sentences', async () => {
    const { sampleLinesFrom } = await import('../script/planner/writerLoop')
    expect(sampleLinesFrom(['One line.'], 'ignored')).toEqual(['One line.'])
    expect(sampleLinesFrom([], 'Short. I glaze every mug twice before the kiln. Clay never lies to you about the heat.')).toEqual(
      ['I glaze every mug twice before the kiln.', 'Clay never lies to you about the heat.'])
  })
  it('V5: the rhythm repair runs on a failed check, is kept only when the score rises, on the WRITER_LOOP stage', () => {
    expect(EDGE).toMatch(/const idx = before\.pass \? \[\] : rhythmMisses\(voiceCard, now\)/)
    expect(EDGE).toMatch(/voiceCheck\(voiceCard, trial\)\.score <= voiceCheck\(voiceCard,/)
  })
})

describe('plan v7.1 WP4: her stored stories reach the pile', () => {
  it('complete story passages for her voice are read on the WRITER_LOOP stage, as her experience', () => {
    expect(EDGE).toMatch(/from\('story_passages'\)[\s\S]{0,200}\.eq\('kind', 'story'\)\.eq\('complete', true\)/)
    expect(EDGE).toMatch(/kind: 'experience'[\s\S]{0,300}source_ref: `passage:/)
  })
})

describe('plan v7.1: her own way to show the product reaches the writer', () => {
  // ONE FLOW (owner 10 Dec): read for every account, not behind WRITER_LOOP,
  // and it leads the showing beat through productShots.ts.
  it('the show_action fact rides the show line for every account', () => {
    expect(EDGE).toMatch(/const herShowAction = ownedEntity \? \(knowledgeFacts\(chosenEntity\)\.find\(\(f\) => f\.field === 'show_action'\)/)
    expect(EDGE).toMatch(/productShotBrief\(\{[\s\S]{0,300}showAction: herShowAction \|\| null/)
  })
})

describe('plan v7.1 WP6: her audience pain themes reach the writer, labelled outside', () => {
  it('renders as topics only, with the never-her-experience rule', () => {
    const out = renderWriterLoop({ answers: [], pillars: [], profile: 'standard', painThemes: ['beans go stale within a week'] })
    expect(out).toMatch(/outside research; topics only/)
    expect(out).toMatch(/Never present it as her experience, never quote it/)
    expect(out.indexOf('outside research')).toBeLessThan(out.indexOf('THE HOUSE STRUCTURE'))
  })
  it('the edge reads the pain map for her niche on the WRITER_LOOP stage', () => {
    expect(EDGE).toMatch(/const loopPainThemes: string\[\] = await[\s\S]{0,600}painItemsFromMap\(/)
    // Second brain (12 Dec): the themes are audience candidates; one selector (audienceWordsFrom) keeps ≤ 2 for hook/bridge lines.
    expect(EDGE).toContain("for (const t of loopPainThemes) boardMaterial.push({ kind: 'audience'")
  })
})

describe('advisor 28 Oct: script hygiene runs on the WRITER_LOOP stage', () => {
  it('outside text includes the reference and the niche brain block; her words include knowledge and answers', () => {
    expect(EDGE).toMatch(/const outside = \[reference_note \?\? '', [^\n]*brainBlock\]/)
    expect(EDGE).not.toContain("Deno.env.get('SCRIPT_HYGIENE')")
  })
})

describe('plan v7.1 ramp: the question step and the voice card reach real creators', async () => {
  it('the angle plan is retired for everyone (owner, 9 Dec); the voice card still reaches the WRITER_LOOP share', () => {
    expect(EDGE).toContain("return json({ disabled: true, retired: true, cards: [], questions: [] })")
    expect(EDGE).not.toContain("Deno.env.get('ANGLES_QUESTIONS_KILL')")
  })
})

describe('advisor review: the invention gate runs for everyone', () => {
  it('the edge uses no share gate at the invention-gate sites', () => {
    expect(EDGE).not.toMatch(/if \(newOn\('invention_gate'\)/)
    expect(EDGE).not.toContain('inventionGateOn(')
  })
})

describe('advisor review of #1351 (a): the novel-detail and invented-cause checks run for a real creator (trialOn=false) in the share', async () => {
  const { dropInventedCauses } = await import('../script/inventedCause')
  const { dropNovelSentences } = await import('../script/novelDetail')
  it('the checks themselves cut on a real creator\'s script: they take no trial argument', () => {
    const script = [
      { section: 'hook', line: 'Most people store coffee beans wrong.' },
      { section: 'body', line: 'Beans go stale fast because the weather shifts every week.' },
      { section: 'body', line: 'Keep them in an airtight tin away from light.' },
      { section: 'body', line: 'I use equal parts sealed jar and dark cupboard, and the dread of a flat cup keeps me honest.' },
      { section: 'cta', line: 'Save this for your next bag.' },
    ]
    const support = 'Keep beans in an airtight tin away from light. Most people store coffee beans wrong. Save this for your next bag.'
    const causes = dropInventedCauses(script, support)
    expect(causes.cut).toBeGreaterThan(0)
    const novel = dropNovelSentences(script, support)
    expect(novel.removed.length).toBeGreaterThan(0)
    expect(dropInventedCauses.length).toBe(2)
  })
  it('the edge runs the late checks for every account (no lateChecksOn gate)', () => {
    expect(EDGE).not.toContain('lateChecksOn(')
    for (const call of ['dropInventedCauses(', 'dropInventedEvents(', 'dropNovelSentences(']) expect(EDGE).toContain(call)
  })
})
