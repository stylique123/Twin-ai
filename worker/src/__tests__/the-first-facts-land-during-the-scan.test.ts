// THE AFTER-SCAN QUESTIONS READ WHATEVER IS THERE WHEN SHE REACHES THEM.
//
// ⚠️ Measured on prod 9–12 Dec: build_voice wrote knowledge only after every
// video was transcribed, the voice re-synthesised and three extraction passes
// returned, so a lone scan's first transcript fact landed 115–451 s after the
// scan started (median ~195 s) and the questions were worded from captions.
// The fix is a batch boundary, not a second pipeline: the first concurrency
// round (her top picks) is read and stored WHILE the rest transcribe.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const VOICE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'jobs', 'voice.ts'), 'utf8')

describe('the first wave is read before the rest is transcribed', () => {
  it('starts the early store between the first and the second transcription round', () => {
    const first = VOICE.indexOf('const firstSettled = await mapWithConcurrency(firstUrls')
    const kick = VOICE.indexOf('storeEarlyKnowledge(handle, platform, earlyOwner')
    const rest = VOICE.indexOf('const restSettled = await mapWithConcurrency(urls.slice(FIRST_WAVE)')
    const wait = VOICE.indexOf('const earlyResult = await early')
    expect(first).toBeGreaterThan(-1)
    expect(kick).toBeGreaterThan(first)
    expect(rest).toBeGreaterThan(kick)
    expect(wait).toBeGreaterThan(rest)
    // ⚠️ NOT AWAITED WHERE IT STARTS, or the rest would wait on Gemini.
    expect(VOICE.slice(kick - 200, kick)).not.toMatch(/await storeEarlyKnowledge/)
  })

  it('is one concurrency round, so it costs no extra wall time', () => {
    expect(VOICE).toMatch(/export const FIRST_WAVE = TRANSCRIBE_CONCURRENCY/)
  })

  it('the full pass reads only the videos after it, and only when the early read answered', () => {
    expect(VOICE).toMatch(/const skip = earlyResult\.read && ownerId === earlyOwner \? earlyTexts\.length : 0/)
    expect(VOICE).toMatch(/mineTranscripts\(restTexts\)/)
  })

  it('counts the early rows against the per-scan cap and in the result', () => {
    expect(VOICE).toMatch(/KNOWLEDGE_ROWS_PER_SCAN - earlyResult\.stored/)
    expect(VOICE).toMatch(/early_knowledge: earlyResult\.stored/)
  })

  it('never throws: a failed early pass leaves its videos to the full pass', () => {
    const from = VOICE.indexOf('export async function storeEarlyKnowledge')
    const body = VOICE.slice(from, VOICE.indexOf('async function buildVoiceOnce'))
    expect(body).toMatch(/\} catch \(err\) \{[\s\S]*return \{ stored: 0, read: false \}/)
  })
})
