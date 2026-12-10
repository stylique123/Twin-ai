// GENERATED FROM packages/shared/src/script/herVoice.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// IN HER VOICE (owner, 11 Dec: "match her sentence length and her pet phrases from her own transcripts").
//
// The writer is told HOW she talks, measured from her own speech: how long her sentences run, and the few phrases she
// says in video after video. It never tells the writer WHAT to say: no fact, no line of hers is added here.
//
// Source, best first:
//   1. brand_voices.profile.voice_mined (worker, PR 1500): sentence_words {median, p75} and pet_phrases [{text, videos}],
//      counted from her own transcripts (a phrase in 3+ videos and 20%+ of them).
//   2. Her own speech texts (transcripts, voice samples), measured here the same way.
// Fail-open: with neither, nothing is rendered and the writer works as before.

export type VoiceMined = {
  version?: number
  transcripts?: number
  sentence_words?: { median?: number; p75?: number } | null
  pet_phrases?: ReadonlyArray<{ text?: unknown; videos?: unknown }> | null
}

export type HerVoice = {
  /** Texts it was measured from (videos or samples). */
  sources: number
  /** Median words per sentence, and the 75th percentile. */
  median: number
  p75: number
  /** Her repeated phrases, most videos first (at most 3). */
  phrases: string[]
}

const SENT = /(?<=[.!?])\s+/
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : 0 }

/** Phrases that are never a "pet phrase": glue words a script needs anyway. */
const GLUE = /^(?:i|you|we|it|this|that|the|a|and|but|so|of|to|in|on|for|is|was|my|your|our)(?:\s+(?:i|you|we|it|this|that|the|a|and|but|so|of|to|in|on|for|is|was|my|your|our))*$/i

/**
 * Her phrases, counted across her own texts: a 2–5 word phrase said in at least `minVideos` different texts and at
 * least 20% of them, never one made only of glue words. Longer phrases first; a phrase inside a kept longer one is dropped.
 */
export function petPhrasesFrom(texts: readonly string[], minVideos = 3): Array<{ text: string; videos: number }> {
  const seen = new Map<string, number>()
  for (const t of texts) {
    const toks = String(t ?? '').toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean)
    const mine = new Set<string>()
    for (let n = 2; n <= 5; n++) for (let i = 0; i + n <= toks.length; i++) mine.add(toks.slice(i, i + n).join(' '))
    for (const p of mine) seen.set(p, (seen.get(p) ?? 0) + 1)
  }
  const floor = Math.max(minVideos, Math.ceil(texts.length * 0.2))
  const cands = [...seen.entries()].filter(([p, v]) => v >= floor && !GLUE.test(p))
    .sort((a, b) => b[1] - a[1] || b[0].split(' ').length - a[0].split(' ').length || a[0].localeCompare(b[0]))
  const out: Array<{ text: string; videos: number }> = []
  for (const [p, v] of cands) {
    const pw = p.split(' ')
    // A phrase that shares a word run with a kept one ("the catch" / "catch is") is the same habit.
    if (out.some((o) => o.text.includes(p) || p.includes(o.text) || pw.some((w, i) => i < pw.length - 1 ? false : o.text.split(' ')[0] === w) || o.text.split(' ').slice(-1)[0] === pw[0])) continue
    out.push({ text: p, videos: v })
    if (out.length >= 3) break
  }
  return out
}

/** Her voice from the mined profile (preferred) or from her own speech texts. Null when there is too little to say. */
export function herVoice(mined: VoiceMined | null | undefined, texts: readonly string[] = [], opts: { minVideos?: number } = {}): HerVoice | null {
  const sw = mined?.sentence_words
  const minedPhrases = (mined?.pet_phrases ?? []).map((p) => String(p?.text ?? '').trim().toLowerCase()).filter((p) => p && !GLUE.test(p)).slice(0, 3)
  if (sw && Number(sw.median) > 0) {
    return { sources: Number(mined?.transcripts ?? 0), median: Math.round(Number(sw.median)), p75: Math.round(Number(sw.p75 ?? sw.median)), phrases: minedPhrases }
  }
  const sents = texts.flatMap((t) => String(t ?? '').split(SENT)).map((s) => s.trim()).filter((s) => words(s) >= 2)
  if (sents.length < 8) return null
  const lens = sents.map(words)
  const phrases = minedPhrases.length ? minedPhrases : petPhrasesFrom(texts, opts.minVideos ?? 3).map((p) => p.text)
  return { sources: texts.length, median: pct(lens, 0.5), p75: pct(lens, 0.75), phrases }
}

/** The writer's voice line. Empty when nothing was measured. */
export function renderHerVoice(v: HerVoice | null): string {
  if (!v) return ''
  // The no-fragment rule (owner, 10 Dec) wins over her rhythm: a very clipped talker still gets full sentences.
  const lines = [v.median < 8
    ? `HER RHYTHM (measured from ${v.sources} of her own videos): she talks in short, punchy sentences (about ${v.median} words). Keep yours short too, but every line is a full sentence with a subject and a verb.`
    : `HER RHYTHM (measured from ${v.sources} of her own videos): most of her sentences run about ${v.median} words, rarely more than ${Math.max(v.p75, v.median)}. Write at that length: split a longer sentence in two, never glue two of her lines into one long one.`]
  if (v.phrases.length) lines.push(`HER OWN PHRASES (she says these in video after video): ${v.phrases.map((p) => `"${p}"`).join(', ')}. Use ONE of them once, where she would say it naturally (an opener or a turn), never as a fact and never twice.`)
  return lines.join('\n')
}

/** How close a script is to her rhythm: its median sentence words, and which of her phrases it says. */
export function voiceMatch(script: readonly string[], v: HerVoice | null): { median: number; drift: number; phrases_used: string[] } | null {
  if (!v) return null
  const lens = script.flatMap((l) => String(l ?? '').split(SENT)).map((s) => s.trim()).filter(Boolean).map(words)
  const median = pct(lens, 0.5)
  const low = script.join(' ').toLowerCase().replace(/[’]/g, "'")
  return { median, drift: Math.abs(median - v.median), phrases_used: v.phrases.filter((p) => low.includes(p)) }
}
