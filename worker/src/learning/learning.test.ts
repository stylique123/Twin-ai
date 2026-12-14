import { describe, it, expect, vi } from 'vitest'

vi.mock('../db.js', () => ({ db: { from: vi.fn(), rpc: vi.fn() } }))
vi.mock('../env.js', () => ({ env: { geminiKey: 'fake' } }))
vi.mock('../media.js', () => ({ transcribeFreeOnly: vi.fn(), downloadReference: vi.fn() }))
vi.mock('../frameSample.js', () => ({ sampleFrames: vi.fn() }))
vi.mock('../transcriptCache.js', () => ({ readCachedTranscript: vi.fn() }))

import { costOf, capUsd, underCap, priceFor, DEFAULT_CAP_USD } from './spend.js'
import { normalizeDeepRead, spokenEnglish, DEEP_READ_SCHEMA, buildPlaybook, beatOrder, measuredWpm, MIN_PLAYBOOK_VIDEOS, type PlaybookInput } from './deepReadParse.js'
import { lookRulesOut, spokenChars, deepReadEnabled, transcriptFor, busyFilter } from './deepRead.js'
import { transcribeFreeOnly } from '../media.js'
import { readCachedTranscript } from '../transcriptCache.js'
import { playbookRows } from './playbooks.js'
import { vocabularyRows } from './vocabulary.js'
import { parseProductResearch, productPrompt, productResearchEnabled } from './productResearchParse.js'
import { readUsage } from '../gemini.js'
import { modelForTask } from '../modelRouting.js'

// The model the cheap `read` class routes to today (the catalog names it).
const READ = modelForTask('read')

describe('learning spend ledger', () => {
  it('prices the read model at the promo rate this year and doubles it from 1 Jan 2027', () => {
    expect(priceFor(READ, new Date('2026-12-10'))).toEqual({ input: 0.75, output: 3.75 })
    expect(priceFor(READ, new Date('2027-01-02'))).toEqual({ input: 1.5, output: 7.5 })
  })
  it('prices an unknown model high, never low', () => {
    expect(priceFor('some-new-model')).toEqual({ input: 2, output: 12 })
    // ai_model_prices (0287) says the decide model (3.5 Flash) is $1.50 / $9.00: never count it cheaper.
    expect(priceFor(modelForTask('decide'))).toEqual({ input: 1.5, output: 9 })
  })
  it('bills thinking tokens as output', () => {
    const usd = costOf(READ, { input: 1_000_000, output: 0, thoughts: 1_000_000 }, new Date('2026-12-10'))
    expect(usd).toBeCloseTo(0.75 + 3.75, 6)
  })
  it('caps at $50 unless the owner sets another number', () => {
    expect(capUsd(undefined)).toBe(DEFAULT_CAP_USD)
    expect(capUsd('')).toBe(50)
    expect(capUsd('80')).toBe(80)
    expect(capUsd('lots')).toBe(50)
  })
  it('refuses to spend when the ledger cannot be read, or near the cap', () => {
    expect(underCap(null, 50)).toBe(false)
    expect(underCap(49.9, 50)).toBe(false)
    expect(underCap(10, 50)).toBe(true)
  })
  it('reads usageMetadata leniently', () => {
    expect(readUsage({ usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 2 } })).toEqual({ input: 10, output: 5, thoughts: 2 })
    expect(readUsage(null)).toEqual({ input: 0, output: 0, thoughts: 0 })
  })
})

const raw = {
  format: 'talking_head', goal: 'educate', opening: 'question', hook_move: 'question_answered', hook_sec: 2.4,
  has_story: true, story_at_sec: 8, proof_at_sec: 20, cta_type: 'follow', cta_at_sec: 41, close: 'cta',
  title_shape: 'how_to',
  beats: [{ at_sec: 20, move: 'proof', goal: 'show it worked' }, { at_sec: 0, move: 'hook', goal: 'open a loop' }, { at_sec: 8, move: 'story', goal: 'make them wait' }, { at_sec: 41, move: 'cta', goal: 'ask once' }],
}

describe('deep read normalisation', () => {
  it('keeps moves and times, sorts beats', () => {
    const r = normalizeDeepRead(raw, 45)!
    expect(r.format).toBe('talking_head')
    expect(r.beats.map((b) => b.move)).toEqual(['hook', 'story', 'proof', 'cta'])
    expect(r.cta_at_sec).toBe(41)
  })
  it('drops invented values and times past the end', () => {
    const r = normalizeDeepRead({ ...raw, opening: 'shout', cta_at_sec: 400, story_at_sec: -1 }, 45)!
    expect(r.opening).toBeNull()
    expect(r.cta_at_sec).toBeNull()
    expect(r.has_story).toBe(false)
  })
  it('no CTA means no CTA time', () => {
    expect(normalizeDeepRead({ ...raw, cta_type: 'none', cta_at_sec: 30 }, 45)!.cta_at_sec).toBeNull()
  })
  it('an unknown format is no read at all', () => {
    expect(normalizeDeepRead({ ...raw, format: 'vlog' }, 45)).toBeNull()
    expect(normalizeDeepRead(null, 45)).toBeNull()
  })
  it('measures words per minute from word timings', () => {
    const words = Array.from({ length: 30 }, (_, i) => ({ start: i * 0.4, end: i * 0.4 + 0.3 }))
    expect(measuredWpm(words)).toBe(Math.round((30 / (29 * 0.4 + 0.3)) * 60))
    expect(measuredWpm([])).toBeNull()
  })
  it('collapses a beat order', () => {
    expect(beatOrder([{ move: 'hook' }, { move: 'hook' }, { move: 'other' }, { move: 'story' }, { move: 'cta' }])).toBe('hook>story>cta')
  })
})

describe('the talking-head gate', () => {
  it('rules out nobody-to-camera and animation, lets unsure through', () => {
    expect(lookRulesOut({ someoneTalkingToCamera: false, peopleOnCamera: 'one', looksAnimated: false, framesLookedAt: 2, failure: null })).toBe(true)
    expect(lookRulesOut({ someoneTalkingToCamera: true, peopleOnCamera: 'one', looksAnimated: true, framesLookedAt: 2, failure: null })).toBe(true)
    expect(lookRulesOut({ someoneTalkingToCamera: null, peopleOnCamera: null, looksAnimated: null, framesLookedAt: 0, failure: 'x' })).toBe(false)
    expect(lookRulesOut(null)).toBe(false)
  })
  it('counts what was said', () => {
    expect(spokenChars({ text: '  hello there  ', segments: [] })).toBe(11)
    expect(spokenChars({ text: '', segments: [{ start: 0, end: 1, text: 'abc' }] } as never)).toBe(3)
  })
  it('is on unless switched off', () => {
    expect(deepReadEnabled(undefined)).toBe(true)
    expect(deepReadEnabled('false')).toBe(false)
  })
})

function inputs(n: number, over: Partial<PlaybookInput> = {}): PlaybookInput[] {
  const r = normalizeDeepRead(raw, 45)!
  return Array.from({ length: n }, () => ({ ...r, duration_sec: 45, words_per_min: 170, ...over }))
}

describe('the playbook', () => {
  it('says nothing under the minimum', () => {
    expect(buildPlaybook(inputs(MIN_PLAYBOOK_VIDEOS - 1))).toBeNull()
  })
  it('counts only talking-head reads', () => {
    expect(buildPlaybook([...inputs(5), ...inputs(20, { format: 'tv_or_film_clip' })])).toBeNull()
  })
  it('adds up timings and shares', () => {
    const p = buildPlaybook(inputs(12))!
    expect(p.videos).toBe(12)
    expect(p.hook.median_sec).toBe(2.4)
    expect(p.story).toEqual({ share: 1, median_at_sec: 8, median_at_pct: 0.18 })
    expect(p.cta.median_at_pct).toBe(0.91)
    expect(p.cta.types).toEqual([{ id: 'follow', share: 1 }])
    expect(p.beat_orders[0]).toEqual({ order: 'hook>story>proof>cta', share: 1 })
    expect(p.pace.median_wpm).toBe(170)
  })
  it('writes niche, niche+goal, bucket and bucket+goal rows, each only with enough videos', () => {
    const rows = [...inputs(12), ...inputs(4, { goal: 'sell' })].map((r) => ({ ...r, niche_key: 'bookkeeping for freelancers', niche: 'Bookkeeping for freelancers business' }))
    const out = playbookRows(rows, 'T')
    expect(out.filter((o) => !(o.playbook as { pooled?: boolean }).pooled).map((o) => o.key).sort()).toEqual([
      'bookkeeping for freelancers', 'bookkeeping for freelancers#educate', 'bucket:business', 'bucket:business#educate',
    ])
    const all = out.find((o) => o.key === 'bookkeeping for freelancers')!
    expect(all.goal).toBeNull()
    expect((all.playbook as { goals: unknown }).goals).toEqual([{ id: 'educate', share: 0.75 }, { id: 'sell', share: 0.25 }])
    expect(out.find((o) => o.key === 'bucket:business#educate')!.scope).toBe('bucket')
  })
  it('drops an invented goal', () => {
    expect(normalizeDeepRead({ ...raw, goal: 'virality' }, 45)!.goal).toBeNull()
  })
})

describe('the vocabulary precompute', () => {
  it('buckets every card and writes a row per bucket, empty lists included', () => {
    const cards = Array.from({ length: 12 }, (_, i) => ({ niche: 'Food', creator: `chef${i}`, title: 'sourdough starter tips' }))
      .concat([{ niche: 'Business', creator: 'a', title: 'scale your agency' }])
    const rows = vocabularyRows(cards, 'T')
    const food = rows.find((r) => r.bucket === 'food')!
    expect(food.creators_in_bucket).toBe(12)
    expect(food.terms.map((t) => t.term)).toContain('sourdough')
    expect(rows.find((r) => r.bucket === 'business')!.terms).toEqual([])
  })
})

describe('product research parsing', () => {
  it('keeps only well-formed lines of known kinds', () => {
    const items = parseProductResearch([
      'COMPETITOR: Brand X | DETAIL: Cheaper and louder.',
      '**COMPARISON:** soy vs paraffin | DETAIL: Burn time decides it.',
      'RUMOUR: nope | DETAIL: dropped',
      'GAP: refills | DETAIL: Nobody sells refills.',
    ].join('\n'))
    expect(items.map((i) => i.kind)).toEqual(['competitor', 'comparison', 'gap'])
    expect(parseProductResearch('NONE')).toEqual([])
  })
  it('builds a prompt without a non-http url', () => {
    const p = productPrompt({ name: 'Candle', type: 'physical', niche: 'candles', product_url: 'javascript:x' }, '2026-12-10')
    expect(p).toContain('Product: Candle')
    expect(p).not.toContain('javascript')
  })
  it('is on unless switched off', () => {
    expect(productResearchEnabled(undefined)).toBe(true)
    expect(productResearchEnabled('false')).toBe(false)
  })
})

describe('deep read keeps only English talking heads', () => {
  it('asks the model for the language, and anything but an explicit true is not English', () => {
    expect(DEEP_READ_SCHEMA.required).toContain('spoken_english')
    expect(spokenEnglish({ spoken_english: true })).toBe(true)
    expect(spokenEnglish({ spoken_english: false })).toBe(false)
    expect(spokenEnglish({ spoken_english: 'yes' })).toBe(false)
    expect(spokenEnglish({})).toBe(false)
    expect(spokenEnglish(null)).toBe(false)
  })
})

describe('deep read reuses transcripts Twin already holds', () => {
  const cached = { language: 'en', duration_sec: 30, text: 'hi there', words: [{ w: 'hi', start: 0, end: 0.3 }], segments: [{ start: 0, end: 1, text: 'hi there' }], source: 'local_whisper' }
  it('uses the cached transcript and never re-fetches', async () => {
    vi.mocked(readCachedTranscript).mockResolvedValueOnce({ transcript: cached as never, chars: 8, capturedAt: 'x' })
    vi.mocked(transcribeFreeOnly).mockClear()
    const t = await transcriptFor('https://www.youtube.com/watch?v=abc')
    expect(t.text).toBe('hi there')
    expect(transcribeFreeOnly).not.toHaveBeenCalled()
  })
  it('falls back to the free route when nothing is cached or the cache has no segments', async () => {
    vi.mocked(readCachedTranscript).mockResolvedValueOnce(null)
    vi.mocked(transcribeFreeOnly).mockResolvedValueOnce(cached as never)
    await transcriptFor('https://www.tiktok.com/@a/video/1')
    vi.mocked(readCachedTranscript).mockResolvedValueOnce({ transcript: { ...cached, segments: [] } as never, chars: 0, capturedAt: 'x' })
    vi.mocked(transcribeFreeOnly).mockResolvedValueOnce(cached as never)
    await transcriptFor('https://www.tiktok.com/@a/video/2')
    expect(transcribeFreeOnly).toHaveBeenCalledTimes(2)
  })
})

describe('deep read yields only to due creator jobs', () => {
  it('counts running jobs and due queued jobs, not retries parked for later', () => {
    const f = busyFilter('2026-12-11T06:00:00.000Z')
    expect(f).toContain('status.eq.running')
    expect(f).toContain('and(status.eq.queued,run_after.lte.2026-12-11T06:00:00.000Z)')
    expect(f).toContain('and(status.eq.queued,run_after.is.null)')
  })
})
