// GENERATED FROM packages/shared/src/script/herMemory.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// HER MEMORY: the one reader of what Twin knows about a creator (second brain,
// owner approved 12 Dec 2026, plan /mnt/project-files/spec/second-brain-plan.md).
//
// Questions, directions, the writer and the ideas worker all read her through
// this file, so they agree on which stories are "her best, not used yet".
// Pure: callers fetch rows (loadHerMemoryRows below, or their own query) and
// pass them in. No model calls.
//
// Rules (owner, 12 Dec):
//  - Her own material is the core: stories, beliefs, methods, offers, results.
//  - Gap-fillers (niche power words, Reddit audience phrases, the winners'
//    playbook moves) only help hook and bridge lines. They are never facts
//    about her, and at most MAX_AUDIENCE_PHRASES reach one script.
//  - Missing facts (no story, no proof) are ASKED, never filled from outside:
//    storyPrompt() says what to ask when she runs low.
//  - Rank by strength, not newest. Skip what a recent script already used.

export const MAX_AUDIENCE_PHRASES = 2
export const MAX_POWER_WORDS = 6
export const LOW_STORY_RUNWAY = 5
const RECENT_USE_DAYS = 21
const MAX_PHRASE_WORDS = 14

export interface KnowledgeRow {
  id: string
  kind: string
  text: string
  source?: string | null
  confidence?: number | string | null
  times_seen?: number | null
  used_count?: number | null
  last_used_at?: string | null
  creator_confirmed_at?: string | null
  creator_excluded_at?: string | null
  superseded_at?: string | null
  sensitive?: boolean | null
  product_entity_id?: string | null
  topic_key?: string | null
  created_at?: string | null
}
export interface PassageRow {
  id: string
  text: string
  kind: string
  complete?: boolean | null
  source_url?: string | null
  start_sec?: number | null
  created_at?: string | null
}
export interface ResultRow { knowledge_ids: string[]; views: number; account_median?: number | null }
export interface VocabTerm { term: string; creators?: number }
export interface RedditItem { kind?: string; text?: string; threads?: number }

export interface MemoryInput {
  knowledge: readonly KnowledgeRow[]
  passages?: readonly PassageRow[]
  results?: readonly ResultRow[]
  vocab?: readonly VocabTerm[]
  reddit?: readonly RedditItem[]
  productId?: string | null
  now?: Date
}

export type StoryOrigin = 'answer' | 'video' | 'passage'
export interface MemoryStory {
  id: string
  text: string
  origin: StoryOrigin
  strength: number
  used: boolean
  usedRecently: boolean
}
export interface HerMemory {
  stories: MemoryStory[]          // best first; unused before used
  unusedStories: number
  beliefs: { id: string; text: string }[]
  methods: { id: string; text: string }[]
  offers: { id: string; text: string }[]
  results: { id: string; text: string; lift: number }[]
  powerWords: string[]            // niche words, gap-filler only
  audiencePhrases: string[]       // Reddit, gap-filler only, ≤ MAX_AUDIENCE_PHRASES
  runningLow: boolean
}

const STORY_KINDS = new Set(['experience', 'example'])
const BELIEF_KINDS = new Set(['opinion', 'claim'])

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

function live(r: KnowledgeRow): boolean {
  return !r.creator_excluded_at && !r.superseded_at && !r.sensitive && typeof r.text === 'string' && r.text.trim().length > 0
}

function daysSince(iso: string | null | undefined, now: Date): number {
  if (!iso) return Infinity
  const t = Date.parse(iso)
  return Number.isFinite(t) ? (now.getTime() - t) / 86_400_000 : Infinity
}

/** Specific detail makes a story usable on camera: a number, a time, a named thing. */
function specificity(text: string): number {
  let s = 0
  if (/\d/.test(text)) s += 0.5
  if (/\b(?:first|last|one (?:day|morning|night)|when I|that (?:day|week|night))\b/i.test(text)) s += 0.5
  if (/\b(?:I|we)\s+\w+/i.test(text)) s += 0.5
  return s
}

/** Strength of one story. Her confirmed words and her answers count most. */
export function storyStrength(r: KnowledgeRow, now: Date = new Date()): number {
  const conf = Number(r.confidence ?? 0.5)
  let s = (Number.isFinite(conf) ? conf : 0.5) * 2
  if (r.creator_confirmed_at) s += 2
  if (r.source === 'asked') s += 1
  s += Math.min(3, Math.log2(1 + Math.max(0, r.times_seen ?? 0)))
  s += specificity(r.text)
  const w = words(r.text)
  if (w < 6) s -= 1.5
  if (daysSince(r.last_used_at, now) < RECENT_USE_DAYS) s -= 4
  else if ((r.used_count ?? 0) > 0) s -= 1
  return Math.round(s * 100) / 100
}

function passageStrength(p: PassageRow): number {
  return 2.5 + (p.complete ? 1.5 : 0) + specificity(p.text)
}

/** Drops a passage that repeats a story she already has (same first words). */
function isDuplicate(text: string, seen: readonly string[]): boolean {
  const n = norm(text).split(' ').slice(0, 8).join(' ')
  return n.length > 0 && seen.some((s) => s.startsWith(n) || n.startsWith(s.split(' ').slice(0, 8).join(' ')))
}

/** Short audience phrases from Reddit: complaints and questions, ≤ 14 words. Never her facts. */
export function audiencePhrasesFrom(items: readonly RedditItem[] | undefined, max = MAX_AUDIENCE_PHRASES): string[] {
  const out: string[] = []
  const ranked = [...(items ?? [])]
    .filter((i) => typeof i?.text === 'string' && (i.kind === 'complaint' || i.kind === 'question'))
    .sort((a, b) => (b.threads ?? 0) - (a.threads ?? 0))
  for (const i of ranked) {
    const t = String(i.text).replace(/\s+/g, ' ').trim()
    if (words(t) > MAX_PHRASE_WORDS || /\b(?:I|my|me|we|our)\b/.test(t)) continue
    if (out.some((o) => norm(o) === norm(t))) continue
    out.push(t)
    if (out.length >= max) break
  }
  return out
}

export function powerWordsFrom(vocab: readonly VocabTerm[] | undefined, max = MAX_POWER_WORDS): string[] {
  return [...(vocab ?? [])]
    .filter((v) => typeof v?.term === 'string' && v.term.trim())
    .sort((a, b) => (b.creators ?? 0) - (a.creators ?? 0))
    .slice(0, max)
    .map((v) => v.term.trim())
}

export function readHerMemory(input: MemoryInput): HerMemory {
  const now = input.now ?? new Date()
  const rows = input.knowledge.filter(live)

  const stories: MemoryStory[] = rows
    .filter((r) => STORY_KINDS.has(r.kind))
    .map((r) => ({
      id: r.id,
      text: r.text.trim(),
      origin: (r.source === 'asked' ? 'answer' : 'video') as StoryOrigin,
      strength: storyStrength(r, now),
      used: (r.used_count ?? 0) > 0,
      usedRecently: daysSince(r.last_used_at, now) < RECENT_USE_DAYS,
    }))
  const seen = stories.map((s) => norm(s.text))
  for (const p of input.passages ?? []) {
    if (p.kind !== 'story' || !p.text?.trim() || isDuplicate(p.text, seen)) continue
    seen.push(norm(p.text))
    stories.push({ id: `passage:${p.id}`, text: p.text.trim(), origin: 'passage', strength: passageStrength(p), used: false, usedRecently: false })
  }
  stories.sort((a, b) => Number(a.used) - Number(b.used) || b.strength - a.strength || a.id.localeCompare(b.id))

  const byStrength = (kinds: Set<string>) => rows
    .filter((r) => kinds.has(r.kind))
    .sort((a, b) => storyStrength(b, now) - storyStrength(a, now) || a.id.localeCompare(b.id))
    .map((r) => ({ id: r.id, text: r.text.trim() }))

  const offers = rows
    .filter((r) => r.kind === 'product' && (!input.productId || !r.product_entity_id || r.product_entity_id === input.productId))
    .map((r) => ({ id: r.id, text: r.text.trim() }))

  const textById = new Map(rows.map((r) => [r.id, r.text.trim()]))
  const results = (input.results ?? [])
    .filter((r) => r.views > 0 && r.account_median && r.account_median > 0)
    .flatMap((r) => r.knowledge_ids.filter((id) => textById.has(id)).map((id) => ({ id, text: textById.get(id)!, lift: r.views / r.account_median! })))
    .sort((a, b) => b.lift - a.lift)

  const unusedStories = stories.filter((s) => !s.used).length
  return {
    stories,
    unusedStories,
    beliefs: byStrength(BELIEF_KINDS),
    methods: byStrength(new Set(['framework'])),
    offers,
    results,
    powerWords: powerWordsFrom(input.vocab),
    audiencePhrases: audiencePhrasesFrom(input.reddit),
    runningLow: unusedStories < LOW_STORY_RUNWAY,
  }
}

/** Her best N stories for one script, never one a recent script used. */
export function pickStories(m: HerMemory, n = 3): MemoryStory[] {
  return m.stories.filter((s) => !s.usedRecently).slice(0, n)
}

/**
 * Gap-filler check on a finished script: audience phrases may appear only in
 * hook or bridge lines, at most MAX_AUDIENCE_PHRASES times. Returns the
 * line indexes that break the rule (empty = fine).
 */
export function gapFillerViolations(
  lines: readonly { text: string; role: string }[],
  phrases: readonly string[],
): number[] {
  const bad: number[] = []
  let count = 0
  const keys = phrases.map((p) => norm(p).split(' ').slice(0, 5).join(' ')).filter((k) => k.split(' ').length >= 3)
  lines.forEach((l, i) => {
    const t = norm(l.text)
    if (!keys.some((k) => t.includes(k))) return
    count++
    if (!(l.role === 'hook' || l.role === 'bridge') || count > MAX_AUDIENCE_PHRASES) bad.push(i)
  })
  return bad
}

/** What to ask when she runs low: a pillar with no story yet comes first. */
export function storyPrompt(m: HerMemory, pillars: readonly string[]): { ask: true; about: string } | null {
  if (!m.runningLow) return null
  const has = (p: string) => m.stories.some((s) => norm(s.text).includes(norm(p).split(' ')[0] ?? ''))
  const gap = pillars.find((p) => p.trim() && !has(p))
  return { ask: true, about: gap ?? pillars[0] ?? 'her work' }
}

/** Minimal client shape both supabase-js (worker) and the edge client satisfy. */
// deno-lint-ignore no-explicit-any
type Db = { from: (t: string) => any }

/** One fetch for every reader. Fails open (empty lists) so a read error never stops a script. */
export async function loadHerMemoryRows(db: Db, voiceId: string): Promise<Pick<MemoryInput, 'knowledge' | 'passages'>> {
  const [k, p] = await Promise.all([
    db.from('creator_knowledge')
      .select('id, kind, text, source, confidence, times_seen, used_count, last_used_at, creator_confirmed_at, creator_excluded_at, superseded_at, sensitive, product_entity_id, topic_key, created_at')
      .eq('voice_id', voiceId).is('superseded_at', null).is('creator_excluded_at', null).limit(800),
    db.from('story_passages').select('id, text, kind, complete, source_url, start_sec, created_at')
      .eq('voice_id', voiceId).eq('kind', 'story').limit(200),
  ]).catch(() => [{ data: [] }, { data: [] }])
  return { knowledge: (k?.data ?? []) as KnowledgeRow[], passages: (p?.data ?? []) as PassageRow[] }
}
