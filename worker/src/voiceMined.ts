// HER VOICE, MINED FROM HER OWN STORED TRANSCRIPTS (owner, 11 Dec: "mine her
// own past videos more deeply: her best lines, phrases and opinions").
//
// Measured 10 Dec (prod, read-only): 700 own transcripts sit in `transcripts`
// for 37 voices, yet the median real creator has 2 stories and nothing records
// HOW she talks (pet phrases, sentence length, her strongest lines). This module
// turns the stored speech into that record, beside her voice profile:
//
//   brand_voices.profile.voice_mined = {
//     version, at, transcripts,
//     sentence_words: { median, p75 },          // how long her sentences run
//     pet_phrases: [{ text, videos }],          // phrases she repeats across videos
//     best_lines:  [{ text, video }],           // her strongest sentences, VERBATIM
//   }
//
// ⚖️ NEVER INVENT. Sentence stats and pet phrases are counted, no model. Best
// lines are PICKED by the model and then kept only if the exact sentence is in
// one of her transcripts (`verbatimOnly`); a reworded line is dropped, never
// repaired. Nothing here writes creator_knowledge: these are her words for the
// writer's voice, not new facts.

export const VOICE_MINED_VERSION = 1

export interface PetPhrase { text: string; videos: number }
export interface BestLine { text: string; video: number }
export interface VoiceMined {
  version: number
  at: string
  transcripts: number
  sentence_words: { median: number; p75: number }
  pet_phrases: PetPhrase[]
  best_lines: BestLine[]
}

/** Sentences of one transcript: split on . ! ? and line breaks, trimmed, 3+ words. */
export function splitSentences(text: string): string[] {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.split(' ').filter(Boolean).length >= 3)
}

function words(s: string): string[] {
  return s.toLowerCase().replace(/[’]/g, "'").split(/[^a-z0-9']+/).filter(Boolean)
}

function pct(sorted: number[], p: number): number {
  if (!sorted.length) return 0
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))
  return sorted[i]!
}

/** Words per sentence across all her transcripts (median and 75th percentile). */
export function sentenceStats(texts: readonly string[]): { median: number; p75: number } {
  const lens = texts.flatMap((t) => splitSentences(t).map((s) => words(s).length)).sort((a, b) => a - b)
  return { median: pct(lens, 0.5), p75: pct(lens, 0.75) }
}

// Grams made only of these say nothing about her ("one of the", "and it is").
const FUNCTION_WORDS = new Set(('a an and are as at be but by for from had has have he her his i if in into is it its me my of on or our she so that the their them then there they this to was we were what which who will with you your one just not do does did can could would i\'m it\'s that\'s')
  .split(' '))

/**
 * Phrases (3 to 5 words) she says in at least `minVideos` different videos AND
 * at least `minShare` of all her videos. A phrase inside a longer kept phrase
 * with the same reach is dropped, so "here's the thing" doesn't also list
 * "here's the". Grams made only of function words are skipped.
 */
export function petPhrases(texts: readonly string[], opts: { minVideos?: number; minShare?: number; max?: number } = {}): PetPhrase[] {
  const minVideos = opts.minVideos ?? 3
  const minShare = opts.minShare ?? 0.2
  const max = opts.max ?? 12
  if (texts.length < minVideos) return []
  const reach = new Map<string, number>()
  for (const t of texts) {
    const seen = new Set<string>()
    for (const s of splitSentences(t)) {
      const w = words(s)
      for (let n = 3; n <= 5; n++) {
        for (let i = 0; i + n <= w.length; i++) {
          const g = w.slice(i, i + n)
          if (g.every((x) => FUNCTION_WORDS.has(x))) continue
          seen.add(g.join(' '))
        }
      }
    }
    for (const g of seen) reach.set(g, (reach.get(g) ?? 0) + 1)
  }
  const need = Math.max(minVideos, Math.ceil(texts.length * minShare))
  const kept = [...reach.entries()].filter(([, v]) => v >= need)
    .sort((a, b) => b[1] - a[1] || b[0].split(' ').length - a[0].split(' ').length || a[0].localeCompare(b[0]))
  const out: PetPhrase[] = []
  for (const [text, videos] of kept) {
    if (out.some((o) => o.videos === videos && ` ${o.text} `.includes(` ${text} `))) continue
    // A longer phrase with the same reach replaces a shorter one already kept.
    for (let i = out.length - 1; i >= 0; i--) if (out[i]!.videos === videos && ` ${text} `.includes(` ${out[i]!.text} `)) out.splice(i, 1)
    out.push({ text, videos })
    if (out.length >= max) break
  }
  return out
}

const norm = (s: string) => s.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9']+/g, ' ').trim()

/**
 * Keep a model-picked line only if it is word-for-word in her transcript (case,
 * punctuation and spacing ignored), at least 4 words, and not a duplicate. The
 * returned text is HER sentence as stored, never the model's copy.
 */
export function verbatimOnly(picked: ReadonlyArray<{ text?: unknown; video?: unknown }>, texts: readonly string[], max = 12): BestLine[] {
  const sentences = texts.map((t) => splitSentences(t).map((s) => ({ s, n: norm(s) })))
  const out: BestLine[] = []
  const seen = new Set<string>()
  for (const p of picked) {
    const n = norm(typeof p.text === 'string' ? p.text : '')
    if (n.split(' ').length < 4 || seen.has(n)) continue
    const hint = typeof p.video === 'number' && Number.isInteger(p.video) ? p.video : -1
    const order = hint >= 0 && hint < sentences.length ? [hint, ...sentences.keys()] : [...sentences.keys()]
    let hit: BestLine | null = null
    for (const v of order) {
      const m = sentences[v]!.find((x) => x.n === n || (x.n.includes(n) && n.length >= 20))
      if (m) { hit = { text: clauseOf(m.s, n), video: v }; break }
    }
    if (!hit) continue
    seen.add(n)
    out.push(hit)
    if (out.length >= max) break
  }
  return out
}

// When the pick is a whole sentence, keep her sentence; when it is a clause
// inside one, keep the clause exactly as she said it.
function clauseOf(sentence: string, n: string): string {
  if (norm(sentence) === n) return sentence
  const w = sentence.split(/\s+/)
  for (let i = 0; i < w.length; i++) {
    for (let j = i + 1; j <= w.length; j++) {
      const piece = w.slice(i, j).join(' ')
      if (norm(piece) === n) return piece.replace(/^[^A-Za-z0-9']+|[,;:]+$/g, '')
    }
  }
  return sentence
}

export const BEST_LINES_SYSTEM = `You read one creator's own spoken video transcripts.
Copy her strongest lines: a sharp opinion, a vivid moment, a surprising number she said, a punchline, or a line that would stop someone scrolling as a hook.
Rules:
- Copy each line EXACTLY as it appears in the transcript, word for word. Do not fix grammar, shorten, merge or reword.
- One sentence (or one clause of a sentence) per line, 4 to 30 words.
- Only her own words. Skip song lyrics, quotes of other people, and filler.
- Give the transcript number each line came from.
- At most 12 lines, best first.`

export const BEST_LINES_SCHEMA = {
  type: 'OBJECT',
  properties: {
    lines: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { text: { type: 'STRING' }, video: { type: 'INTEGER' } }, required: ['text', 'video'] },
    },
  },
  required: ['lines'],
}

/** The prompt: numbered transcripts, each cut to `perChars`, total under `maxChars`. */
export function buildBestLinesPrompt(texts: readonly string[], perChars = 3000, maxChars = 60_000): string {
  const parts: string[] = []
  let used = 0
  texts.forEach((t, i) => {
    const body = String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, perChars)
    if (!body || used + body.length > maxChars) return
    used += body.length
    parts.push(`[${i}] ${body}`)
  })
  return `Her transcripts:\n\n${parts.join('\n\n')}`
}

export function parseBestLines(raw: unknown): Array<{ text: unknown; video: unknown }> {
  const lines = raw && typeof raw === 'object' ? (raw as { lines?: unknown }).lines : null
  return Array.isArray(lines) ? lines.filter((l) => l && typeof l === 'object') as Array<{ text: unknown; video: unknown }> : []
}

/** The whole record from her transcripts and the model's picks (already parsed). */
export function voiceMinedFrom(texts: readonly string[], picked: ReadonlyArray<{ text?: unknown; video?: unknown }>, now = new Date()): VoiceMined {
  return {
    version: VOICE_MINED_VERSION,
    at: now.toISOString(),
    transcripts: texts.length,
    sentence_words: sentenceStats(texts),
    pet_phrases: petPhrases(texts),
    best_lines: verbatimOnly(picked, texts),
  }
}
