// GENERATED FROM packages/shared/src/script/storyStrength.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// HER STRONGEST STORY FIRST (owner, 11 Dec: "pick the best story, not the first one").
//
// Among her saved stories that FIT the request (the event fit in `chooseStory` still decides what is on topic), the
// lead is the one that is best to tell: a moment with feeling, a turn, and a result. A rambling spoken telling ("um",
// "no wait", "so yeah") of the same event loses to a clean one. Pure and deterministic: no model call, no I/O, so the
// question step and the writer agree on the same story.
//
// Nothing here adds or changes a word of hers. It only orders stories.

const WORD = (t: string) => String(t ?? '').toLowerCase().replace(/[’]/g, "'")

/** A reaction or a feeling: what makes a moment land (hers, a customer's, a friend's). */
const EMOTION = /\b(?:swell\w*|flar\w*|peel\w*|sting\w*|burn\w*|itch\w*|red by|cried|cry\w*|tears?|panic\w*|scar\w*|terrif\w*|nervous|embarrass\w*|asham\w*|proud|stubborn\w*|furious|angry|annoy\w*|frustrat\w*|hate[ds]?|loved?|laugh\w*|shock\w*|surpris\w*|gutted|devastat\w*|heartbr\w*|smoke alarm|glued|weld\w*|crack\w*|separat\w*|pilled|tangled|crater|ruin\w*|disaster|threw out|thrown out|binned|lost (?:a|about|the|my|our|whole)\b|refunded|wrong|mistake|worst|tight and squeaky|cardboard|flat|stale|almost quit|quit|gave up|broke(?:n)?\b|failed|fail\w*|cancel\w*|kept answering|by hand|watched|while she watched)/g
/** A turn: the moment things changed, or what she does differently since. */
const TURN = /\b(?:until|then\b|but\b|so i\b|so we\b|now i\b|now we\b|now i'm|since then|that was the day|after that|after,|it turned out|turned out|instead|realis\w*|realiz\w*|learn(?:ed|t)\b|taught me|started again|changed|switched|stopped|went back|i thought\b[^.]*\.\s*it was|that is where|that's where|which is how|before (?:we|i)\b[^.]*\. after\b)/g
/** A result: an outcome she can point to (a count, a sale, a sign-up, a fix, what she does every time now). */
const RESULT = /\b(?:sold out|sold\b|signed up|bought|ordered|halved|doubled|fixed|cancel\w*|came right|got it right|every (?:scarf|jar|batch|label|mug|tin|step|email|order|foot|time)\b|now i (?:only|always|never|wait|write|tell|explain|wash|check|fix|use)\b|now we\b|from then on|ever since|for good|that afternoon|in the first hour|within (?:the|a|an) (?:hour|day|week|month)|by (?:ten|lunchtime|noon|morning|evening)|overnight)/g
const NUMBER = /\b(?:\d+(?:[.,]\d+)?%?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|hundred|thousand|half|twice|first)\b/g
/** Spoken disfluency in a raw telling. Each one is a point against it (the clean telling of the same event wins). */
const RAMBLE = /\b(?:um+|uh+|erm+|no wait|so yeah|you know|i mean|like,|, like\b|well,|kind of|sort of)\b/g

const count = (re: RegExp, t: string) => { re.lastIndex = 0; return (t.match(re) ?? []).length }

export type StoryStrength = {
  /** 0–2: a reaction or feeling in the moment. */
  emotion: number
  /** 0–2: a turn (until / then / so I / now I / that was the day). */
  turn: number
  /** 0–2: a result she can point to. */
  result: number
  /** 0–1: a concrete number or time. */
  concrete: number
  /** 0–2: spoken disfluency and clipped lines, subtracted. */
  ramble: number
  /** emotion + turn + result + concrete − ramble. Higher is stronger. */
  score: number
}

/** How strong one of her stories is to lead with. Opinions and rules score low by nature (no moment, no turn). */
export function storyStrength(text: unknown): StoryStrength {
  const t = WORD(String(text ?? ''))
  const emotion = Math.min(2, count(EMOTION, t))
  const turn = Math.min(2, count(TURN, t))
  const result = Math.min(2, count(RESULT, t))
  const concrete = count(NUMBER, t) > 0 ? 1 : 0
  // A clipped telling ("Look. … Fixed it live.") loses its short lines at the check, so it counts against the story too.
  const clipped = t.split(/[.!?]+/).map((x) => x.trim()).filter((x) => x && x.split(/\s+/).length <= 3).length
  const ramble = Math.min(2, (count(RAMBLE, t) + clipped) * 0.5)
  return { emotion, turn, result, concrete, ramble, score: emotion + turn + result + concrete - ramble }
}

/**
 * Strength may decide only among stories that fit about as well as the best: within one point and, once the best fit
 * is 3 or more, at least three quarters of it. A story that only half fits never wins on drama alone ("what I thought
 * weaving would be like" keeps the story that says exactly that). The wider one-point window still rotates a story she
 * used recently (chooseStory).
 */
export function competesOnFit(fit: number, best: number): boolean {
  if (fit <= 0 || fit < best - 1) return false
  return best < 3 || fit >= best * 0.75
}

/** Capitalised names in the request ("Calm Cream", "Tide Mug"): the stories that name them compete first. */
export function namesInRequest(note: unknown): string[] {
  const words = String(note ?? '').match(/\b[A-Z][a-zA-Z'’-]+\b/g) ?? []
  return [...new Set(words.filter((w, i) => !(i === 0 && /^(?:I|My|Our|The|A|An|How|Why|What|Use|Copy|Follow|Remix)$/.test(w))).map((w) => w.toLowerCase()))]
}
/** True when the story names every capitalised name of the request. */
export function namesWhatRequestNames(story: unknown, names: readonly string[]): boolean {
  if (!names.length) return false
  const t = String(story ?? '').toLowerCase()
  return names.every((n) => new RegExp(`\\b${n.replace(/[^a-z0-9]/g, '.')}`).test(t))
}

/** Sort comparator: the stronger story first (score, then feeling, result, turn). 0 when equal. */
export function strongerStory(a: unknown, b: unknown): number {
  const x = storyStrength(a), y = storyStrength(b)
  return y.score - x.score || y.emotion - x.emotion || y.result - x.result || y.turn - x.turn
}
