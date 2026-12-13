// GENERATED FROM packages/shared/src/signaturePhrases.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck


export interface SignaturePhrase { phrase: string; videos: number }

/** Phrases this creator repeats across their own videos, measured rather than
 *  guessed. Each `video.id` should be distinct per source video/transcript —
 *  the whole discipline of this function is that occurrence count within one
 *  video never substitutes for spread across videos. */
export function extractSignaturePhrases(videos: readonly { id: string; text: string }[]): SignaturePhrase[] {
  const byVideoId = new Map<string, Set<string>>()
  for (const v of videos ?? []) {
    const id = String(v?.id ?? '')
    const words = sigTokenize(v?.text ?? '')
    if (!id || !words.length) continue
    if (!byVideoId.has(id)) byVideoId.set(id, new Set())
    const seenInThisVideo = byVideoId.get(id)!
    for (const n of SIG_NGRAM_SIZES) {
      for (let i = 0; i + n <= words.length; i++) {
        const slice = words.slice(i, i + n)
        if (!sigBoundaryClean(slice)) continue
        seenInThisVideo.add(slice.join(' '))
      }
    }
  }
  const phraseVideoCount = new Map<string, number>()
  for (const phrases of byVideoId.values()) {
    for (const phrase of phrases) phraseVideoCount.set(phrase, (phraseVideoCount.get(phrase) ?? 0) + 1)
  }
  return [...phraseVideoCount.entries()]
    .filter(([, videoCount]) => videoCount >= SIG_MIN_VIDEOS)
    .sort(([a, ac], [b, bc]) => bc - ac || b.split(' ').length - a.split(' ').length || a.localeCompare(b))
    .slice(0, SIG_MAX_PHRASES)
    .map(([phrase, videos]) => ({ phrase, videos }))
}

/** What the writer prompt reads — plain, and only when there is something
 *  real to say. ⚠️ NO SCORE, NO PERCENTAGE — matches every other measured
 *  card in this module family (twinStrength, styleCompiler). */
export function renderSignaturePhrases(phrases: readonly SignaturePhrase[]): string {
  if (!phrases.length) return ''
  const list = phrases.map((p) => `"${p.phrase}" (in ${p.videos} of their videos)`).join(', ')
  return `Phrases they actually repeat across their own videos, measured, not guessed: ${list}.`
}

function sigTokenize(text: string): string[] {
  return String(text ?? '').toLowerCase().replace(/[’']/g, "'").split(/[^a-z0-9']+/).filter(Boolean)
}

const SIG_NGRAM_SIZES = [2, 3, 4] as const

function sigBoundaryClean(words: string[]): boolean {
  return !SIG_STOPWORDS.has(words[0]) && !SIG_STOPWORDS.has(words[words.length - 1])
}

const SIG_MIN_VIDEOS = 3

const SIG_MAX_PHRASES = 10

const SIG_STOPWORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'of', 'in', 'on', 'at', 'to',
  'for', 'with', 'is', 'was', 'are', 'were', 'be', 'been', 'being', 'it',
  'its', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she', 'we',
  'they', 'my', 'your', 'his', 'her', 'our', 'their', 'as', 'so', 'not',
  'do', 'does', 'did', 'have', 'has', 'had', 'just', 'from', 'by', 'up',
  'out', 'about', 'into', 'over', 'then', 'than', 'when', 'what', 'which',
  'who', 'how', 'why', 'here', 'there', 'all', 'can', 'will', 'would',
  'could', 'should', 'im', 'get', 'got', 'like',
])
