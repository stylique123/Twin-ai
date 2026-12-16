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

import { storyStrength as textStrength, MAX_AUDIENCE_PHRASES } from './finalWriter.ts'
export { MAX_AUDIENCE_PHRASES }
export const MAX_POWER_WORDS = 6
export const LOW_STORY_RUNWAY = 5
const RECENT_USE_DAYS = 21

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

export interface MemoryInput {
  knowledge: readonly KnowledgeRow[]
  passages?: readonly PassageRow[]
  results?: readonly ResultRow[]
  vocab?: readonly VocabTerm[]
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

/** Strength of one story. Her confirmed words and her answers count most. */
export function rowStrength(r: KnowledgeRow, now: Date = new Date()): number {
  const conf = Number(r.confidence ?? 0.5)
  let s = (Number.isFinite(conf) ? conf : 0.5) * 2
  if (r.creator_confirmed_at) s += 2
  if (r.source === 'asked') s += 1
  s += Math.min(3, Math.log2(1 + Math.max(0, r.times_seen ?? 0)))
  // The story itself: the writer's one scorer (feeling, turn, result, a number; rambling counts against).
  s += textStrength(r.text).score * 0.5
  const w = words(r.text)
  if (w < 6) s -= 1.5
  if (daysSince(r.last_used_at, now) < RECENT_USE_DAYS) s -= 4
  else if ((r.used_count ?? 0) > 0) s -= 1
  return Math.round(s * 100) / 100
}

function passageStrength(p: PassageRow): number {
  return 2.5 + (p.complete ? 1.5 : 0) + textStrength(p.text).score * 0.5
}

/** Drops a passage that repeats a story she already has (same first words). */
function isDuplicate(text: string, seen: readonly string[]): boolean {
  const n = norm(text).split(' ').slice(0, 8).join(' ')
  return n.length > 0 && seen.some((s) => s.startsWith(n) || n.startsWith(s.split(' ').slice(0, 8).join(' ')))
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
      strength: rowStrength(r, now),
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
    .sort((a, b) => rowStrength(b, now) - rowStrength(a, now) || a.id.localeCompare(b.id))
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

// ── HER NICHE'S PLAYBOOK (folded in from the old separate readers, 15 Dec) ──
//
// The winners' playbook (table niche_playbooks, worker learning loop) is structure only: which openings and hook
// moves the best videos in her niche use for this goal. It is read here, ONCE per step, with ONE key order and ONE
// pick, by the questions, directions and write steps. It never supplies a fact about her.

export interface PlaybookRow { key: string; videos: number; playbook: { opening?: Array<{ id: string; share: number }>; hook?: { moves?: Array<{ id: string; share: number }> } } | null }
export type NichePlaybook = PlaybookRow & { label?: string | null }
/** Her niche labels as the edge resolves them (raw labels; never prompted or logged). nicheKey = nicheKeyOf(lookupNiche). */
export interface PlaybookLabels { lookupKey: string; nicheKey: string; lookupBucket: string | null }

/** Lookup order for one niche: niche#goal, niche, bucket:<b>#goal, bucket:<b>. */
export function playbookKeys(nicheKey: string | null | undefined, goal: string | null | undefined, bucket?: string | null): string[] {
  const n = String(nicheKey ?? '').trim()
  const g = String(goal ?? '').trim()
  const b = String(bucket ?? '').trim()
  const out: string[] = []
  if (n && g) out.push(`${n}#${g}`)
  if (n) out.push(n)
  if (b && g) out.push(`bucket:${b}#${g}`)
  if (b) out.push(`bucket:${b}`)
  return out
}

/** Her full key order: sub-niche#goal, sub-niche, niche#goal, niche, bucket:<b>#goal, bucket:<b>. Every step uses this. */
export function nichePlaybookKeys(labels: PlaybookLabels, goal: string | null | undefined): string[] {
  const g = goal ? String(goal) : null
  return [...new Set([...playbookKeys(labels.lookupKey, g, null), ...playbookKeys(labels.nicheKey, g, labels.lookupBucket)])].filter(Boolean)
}

/** The first key with a real playbook (10+ read videos) wins. */
export function pickPlaybook<T extends PlaybookRow>(rows: readonly T[] | null | undefined, keys: readonly string[]): T | null {
  for (const k of keys) {
    const r = (rows ?? []).find((x) => x && x.key === k && x.videos >= 10 && !!x.playbook)
    if (r) return r
  }
  return null
}

/** One read of niche_playbooks for the given keys. Fail-open: no table, no row, a slow read (timeoutMs) or an error is null. */
export async function readNichePlaybook(db: Db, keys: readonly string[], timeoutMs = 1500): Promise<NichePlaybook | null> {
  if (!keys.length) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const { data } = await db.from('niche_playbooks').select('key, videos, playbook, label').in('key', [...keys]).abortSignal(ctrl.signal)
    return pickPlaybook((data ?? []) as NichePlaybook[], keys)
  } catch { return null } finally { clearTimeout(timer) }
}

/**
 * GAP-FILLERS STAY IN HOOK AND BRIDGE LINES (second brain, owner 12 Dec; spec/second-brain-plan.md §4). Her audience's
 * phrases (Reddit, learning-loop pains) may shape the hook or a fact-free bridge line, at most MAX_AUDIENCE_PHRASES per
 * script. On the DELIVERED script: the first beat (or a beat marked hook) is the hook; a beat none of whose sentences
 * traces to her material is a bridge; anything else is her content. A sentence that carries an audience phrase where it
 * may not is cut (an emptied beat is dropped), never rewritten. Pure; the caller re-syncs the shot list.
 */
export function cutGapFillerViolations<T extends { line?: unknown; section?: unknown }>(
  beats: readonly T[],
  traced: ReadonlyArray<{ beat: number; sentence: string; from: readonly unknown[] }>,
  phrases: readonly string[],
): { beats: T[]; cut: Array<{ beat: number; reason: 'gap_filler_outside_hook_bridge'; sentence: string }> } {
  if (!phrases.length || !beats.length) return { beats: [...beats], cut: [] }
  const role = (b: T, i: number): string => {
    if (i === 0 || String(b.section ?? '').toLowerCase() === 'hook') return 'hook'
    const mine = traced.filter((t) => t.beat === i)
    return mine.length > 0 && mine.every((t) => t.from.length === 0) ? 'bridge' : String(b.section ?? 'body')
  }
  // Sentence by sentence, in order, so the cap counts uses across the whole script.
  const rows: Array<{ beat: number; text: string; role: string }> = []
  beats.forEach((b, i) => {
    const line = typeof b.line === 'string' ? b.line : ''
    for (const sentence of line.split(/(?<=[.!?])\s+/).filter((x) => x.trim())) rows.push({ beat: i, text: sentence, role: role(b, i) })
  })
  const bad = new Set(gapFillerViolations(rows, phrases))
  if (!bad.size) return { beats: [...beats], cut: [] }
  const cut = [...bad].map((k) => ({ beat: rows[k].beat, reason: 'gap_filler_outside_hook_bridge' as const, sentence: rows[k].text }))
  const out = beats.map((b, i) => {
    const drop = new Set(cut.filter((c) => c.beat === i).map((c) => c.sentence))
    if (!drop.size || typeof b.line !== 'string') return b
    return { ...b, line: rows.filter((r) => r.beat === i && !drop.has(r.text)).map((r) => r.text).join(' ').trim() }
  }).filter((b) => !(typeof b.line === 'string' && !b.line.trim()))
  return { beats: out, cut }
}
