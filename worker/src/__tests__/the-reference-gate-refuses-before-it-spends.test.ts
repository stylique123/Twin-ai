// The reference gate (owner, 12 Dec): a pasted reference over 90 s, not a
// talking head, not English, or with almost no talking is a FINISHED job with
// `refused`, and each refusal comes before the spend it can avoid.
import { describe, expect, it, vi, beforeEach } from 'vitest'

const facts = vi.fn()
const transcribe = vi.fn()
const triage = vi.fn()
const insert = vi.fn()
const known: { primaryMode: string | null } = { primaryMode: null }

vi.mock('../db.js', () => {
  const chain = (table: string) => {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'not', 'limit', 'order', 'gte']) q[m] = () => q
    q.maybeSingle = async () => ({
      data: table === 'reference_content_profiles' && known.primaryMode
        ? { visual_profile: { primaryMode: { value: known.primaryMode } }, duration_sec: null } : null,
    })
    q.insert = (...a: unknown[]) => { insert(table, ...a); return { select: () => ({ single: async () => ({ data: { id: 't1' }, error: null }) }), then: (r: (v: unknown) => void) => r({ error: null }) } }
    return q
  }
  return { db: { from: chain }, publishEarlyLook: vi.fn() }
})
vi.mock('../media.js', () => ({
  readReferenceVideoFacts: (...a: unknown[]) => facts(...a),
  transcribeFromUrl: (...a: unknown[]) => transcribe(...a),
  downloadReference: vi.fn(),
  scrapeProfile: vi.fn(),
}))
vi.mock('../earlyLookStep.js', () => ({ earlyLookStep: (...a: unknown[]) => triage(...a) }))
vi.mock('../env.js', () => ({ env: { referenceSiblingScrape: false, referenceSiblingLimit: 0 } }))
vi.mock('../earlyLook.js', () => ({ earlyLook: vi.fn() }))
vi.mock('../transcriptCache.js', () => ({ writeCachedTranscript: vi.fn() }))
vi.mock('../structure.js', () => ({ deriveStructure: vi.fn(async () => ({})) }))

const { handleTranscribe } = await import('../jobs/transcribe.js')
const job = { id: 'j', type: 'ingest', owner_id: 'u', payload: { url: 'https://www.tiktok.com/@a/video/1' } } as never
const look = (talking: boolean) => ({ someoneTalkingToCamera: talking, peopleOnCamera: 'one', looksAnimated: false, framesLookedAt: 2, failure: null })
const said = (n: number, duration = 40, language = 'en') => ({ text: 'x', language, duration_sec: duration, words: Array(n).fill({ w: 'x' }), segments: [] })

beforeEach(() => {
  facts.mockReset(); transcribe.mockReset(); triage.mockReset(); insert.mockReset(); known.primaryMode = null
  facts.mockResolvedValue({ views: null, creatorAudience: null, creatorHandle: null, durationSec: 40 })
  triage.mockResolvedValue(look(true))
})

describe('the reference gate in the ingest job', () => {
  it('over 90 seconds: refused from the free metadata, before any download', async () => {
    facts.mockResolvedValue({ views: null, creatorAudience: null, creatorHandle: null, durationSec: 134 })
    expect(await handleTranscribe(job)).toMatchObject({ refused: 'too_long', duration_sec: 134 })
    expect(triage).not.toHaveBeenCalled()
    expect(transcribe).not.toHaveBeenCalled()
  })
  it('a video the visual pass already called a skit: refused before any download', async () => {
    known.primaryMode = 'pov_skit'
    expect(await handleTranscribe(job)).toMatchObject({ refused: 'not_talking_head' })
    expect(triage).not.toHaveBeenCalled()
  })
  it('nobody talking to the camera in the early look: refused before transcription', async () => {
    triage.mockResolvedValue(look(false))
    expect(await handleTranscribe(job)).toMatchObject({ refused: 'not_talking_head' })
    expect(transcribe).not.toHaveBeenCalled()
  })
  it('not English, or almost no talking: refused before the transcript is stored', async () => {
    transcribe.mockResolvedValue(said(120, 40, 'hi'))
    expect(await handleTranscribe(job)).toMatchObject({ refused: 'not_english' })
    transcribe.mockResolvedValue(said(5))
    expect(await handleTranscribe(job)).toMatchObject({ refused: 'no_speech' })
    expect(insert).not.toHaveBeenCalled()
  })
  it('a short English talking head goes through and is stored', async () => {
    transcribe.mockResolvedValue(said(120))
    const out = await handleTranscribe(job)
    expect(out.refused).toBeUndefined()
    expect(out.transcript_id).toBe('t1')
  })
})
