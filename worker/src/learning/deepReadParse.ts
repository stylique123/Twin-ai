// THE DEEP READ — one top corpus video, read A to Z from its real transcript
// (owner, 2026-12-10): how it opens, the hook, where the story lands, when the
// CTA comes, how it closes, and the title's shape. Then the PLAYBOOK: what the
// best ~100 videos of a niche do, as counts and timings.
//
// ⚖️ STRUCTURE ONLY, NEVER THEIR CONTENT. Every field is a closed vocabulary or
// a time. The one free-text field (`goal` per beat) is asked as a retention
// purpose ("make them wait for the number"), not a summary, and is clamped.
// Facts in a script still come only from the creator.
//
// Pure: prompt, schema, normalisation, playbook. The runner does the I/O.

import { HOOK_MOVE_IDS } from '../nicheBrain/reader.js'
import { PURPOSE_GOALS } from '../generated/factPurpose.js'

/** The writer's eight video goals (packages/shared factPurpose PURPOSE_GOALS, generated). */
export const GOALS = PURPOSE_GOALS

/** Bump to make the runner re-read every top video with a better reader. */
export const DEEP_READ_VERSION = 1

export const FORMATS = ['talking_head', 'interview_or_podcast', 'tv_or_film_clip', 'voiceover_broll', 'skit_or_acting', 'music_or_no_speech', 'other'] as const
export const OPENINGS = ['bold_claim', 'question', 'story_cold_open', 'result_first', 'problem_first', 'list_promise', 'direct_callout', 'other'] as const
export const CTA_TYPES = ['follow', 'comment', 'link_or_dm', 'buy', 'save_or_share', 'watch_next', 'none'] as const
export const CLOSES = ['cta', 'punchline', 'loop_back', 'question_to_viewer', 'summary', 'cliffhanger', 'abrupt', 'other'] as const
export const BEAT_MOVES = ['hook', 'context', 'story', 'proof', 'lesson', 'steps', 'objection', 'reveal', 'cta', 'close', 'other'] as const
export const TITLE_SHAPES = ['question', 'how_to', 'number_list', 'statement', 'story_tease', 'hashtags_only', 'other'] as const

const S = { type: 'STRING' }
const N = { type: 'NUMBER' }
const B = { type: 'BOOLEAN' }
const E = (v: readonly string[]) => ({ type: 'STRING', enum: [...v] })

export const DEEP_READ_SCHEMA = {
  type: 'OBJECT',
  properties: {
    format: E(FORMATS),
    spoken_english: B,
    goal: E(PURPOSE_GOALS),
    opening: E(OPENINGS),
    hook_move: E(HOOK_MOVE_IDS),
    hook_sec: N,
    has_story: B,
    story_at_sec: N,
    proof_at_sec: N,
    cta_type: E(CTA_TYPES),
    cta_at_sec: N,
    close: E(CLOSES),
    title_shape: E(TITLE_SHAPES),
    beats: { type: 'ARRAY', items: { type: 'OBJECT', properties: { at_sec: N, move: E(BEAT_MOVES), goal: S }, required: ['at_sec', 'move', 'goal'] } },
  },
  required: ['format', 'spoken_english', 'goal', 'opening', 'hook_move', 'hook_sec', 'has_story', 'story_at_sec', 'proof_at_sec', 'cta_type', 'cta_at_sec', 'close', 'title_shape', 'beats'],
}

export const DEEP_READ_SYSTEM = [
  'You read ONE short-form video from its real timestamped transcript and its title, and return its STRUCTURE.',
  'Never repeat its content, names, numbers or claims. Describe moves and timing only.',
  'format: judge from the transcript and title. "talking_head" = one person speaking to the camera in their own words.',
  'A TV or film clip, an interview, a voiceover over footage, a skit, or music is NOT talking_head.',
  'spoken_english: true only when the speech is mainly in English.',
  'goal: what the video is built to get from the viewer: sell (buy a product), leads (DM, link, sign up), educate (teach how), authority (prove expertise), personal_brand (her story and who she is), conversations (comments, debate), entertain, followers (follow for more). Pick the main one.',
  'opening: how the first sentence works. hook_move: the hook move it uses. hook_sec: when the hook resolves.',
  'has_story / story_at_sec: does a story (something that happened) start, and when; -1 when none.',
  'proof_at_sec: when the first proof (a result, a demo, a number) lands; -1 when none.',
  'cta_type / cta_at_sec: what the viewer is asked to do and when; "none" and -1 when nothing is asked.',
  'close: how the last line works. title_shape: the shape of the TITLE text.',
  'beats: up to 10, in order, each with at_sec, the move, and goal = the retention purpose in under 12 words (e.g. "make them wait for the answer"), never what was said.',
].join('\n')

export interface TimedSegment { start: number; text: string }

export function deepReadPrompt(title: string | null, durationSec: number | null, wpm: number | null, segments: readonly TimedSegment[]): string {
  const timed = segments.slice(0, 90).map((s) => `[${Number(s.start).toFixed(1)}s] ${String(s.text).trim()}`).join('\n').slice(0, 6000)
  return [
    `TITLE: ${String(title ?? '').replace(/\s+/g, ' ').slice(0, 300) || '(none)'}`,
    `DURATION: ${durationSec ?? 'unknown'}s`,
    wpm ? `MEASURED words/min: ${wpm}` : '',
    'TRANSCRIPT (timestamped):',
    timed || '(no speech detected)',
  ].filter(Boolean).join('\n')
}

export interface DeepRead {
  format: string
  goal: string | null
  opening: string | null
  hook_move: string | null
  hook_sec: number | null
  has_story: boolean
  story_at_sec: number | null
  proof_at_sec: number | null
  cta_type: string
  cta_at_sec: number | null
  close: string | null
  title_shape: string | null
  beats: Array<{ at_sec: number; move: string; goal: string }>
}

const pick = <T extends string>(v: unknown, list: readonly T[]): T | null =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null

/** A time inside the video, or null. -1 (the model's "none") and junk are null. */
function at(v: unknown, dur: number | null): number | null {
  const n = typeof v === 'number' ? v : Number.NaN
  if (!Number.isFinite(n) || n < 0) return null
  if (dur !== null && dur > 0 && n > dur + 1) return null
  return Math.round(n * 10) / 10
}

/** Twin's creators script in English, so a playbook learns only from English
 *  speech. Anything but an explicit true counts as not English. */
export function spokenEnglish(raw: unknown): boolean {
  return !!raw && typeof raw === 'object' && (raw as Record<string, unknown>).spoken_english === true
}

/** Anything the model returns is untrusted: clamp every field, drop the rest. */
export function normalizeDeepRead(raw: unknown, durationSec: number | null): DeepRead | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const format = pick(r.format, FORMATS)
  if (!format) return null
  const dur = typeof durationSec === 'number' && durationSec > 0 ? durationSec : null
  const cta = pick(r.cta_type, CTA_TYPES) ?? 'none'
  const beats = (Array.isArray(r.beats) ? r.beats : [])
    .map((b) => {
      const o = (b ?? {}) as Record<string, unknown>
      const t = at(o.at_sec, dur)
      const move = pick(o.move, BEAT_MOVES)
      if (t === null || !move) return null
      return { at_sec: t, move, goal: String(o.goal ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) }
    })
    .filter((b): b is { at_sec: number; move: (typeof BEAT_MOVES)[number]; goal: string } => b !== null)
    .sort((a, b) => a.at_sec - b.at_sec)
    .slice(0, 12)
  const storyAt = at(r.story_at_sec, dur)
  return {
    format,
    goal: pick(r.goal, PURPOSE_GOALS),
    opening: pick(r.opening, OPENINGS),
    hook_move: pick(r.hook_move, HOOK_MOVE_IDS),
    hook_sec: at(r.hook_sec, dur),
    has_story: r.has_story === true && storyAt !== null,
    story_at_sec: r.has_story === true ? storyAt : null,
    proof_at_sec: at(r.proof_at_sec, dur),
    cta_type: cta,
    cta_at_sec: cta === 'none' ? null : at(r.cta_at_sec, dur),
    close: pick(r.close, CLOSES),
    title_shape: pick(r.title_shape, TITLE_SHAPES),
    beats,
  }
}

/** Measured words per minute from word timings, or null. */
export function measuredWpm(words: ReadonlyArray<{ start: number; end: number }> | undefined): number | null {
  const w = words ?? []
  if (w.length <= 5) return null
  const span = w[w.length - 1].end - w[0].start
  return span > 1 ? Math.round((w.length / span) * 60) : null
}

// ── THE PLAYBOOK ────────────────────────────────────────────────────────────

export interface PlaybookInput extends DeepRead { duration_sec: number | null; words_per_min: number | null }

export interface Share { id: string; share: number }
export interface Playbook {
  version: 2
  /** The goal this playbook is for, or null for the whole niche (all goals). */
  goal: string | null
  videos: number
  /** Goal mix of the videos (only meaningful when goal is null). */
  goals: Share[]
  hook: { median_sec: number | null; moves: Share[] }
  opening: Share[]
  story: { share: number; median_at_sec: number | null; median_at_pct: number | null }
  proof: { share: number; median_at_pct: number | null }
  cta: { share: number; median_at_sec: number | null; median_at_pct: number | null; types: Share[] }
  close: Share[]
  pace: { median_wpm: number | null; median_duration_sec: number | null }
  title_shapes: Share[]
  beat_orders: Array<{ order: string; share: number }>
}

/** A playbook needs this many read videos before it says anything. */
export const MIN_PLAYBOOK_VIDEOS = 10

function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (v.length === 0) return null
  const m = Math.floor(v.length / 2)
  const r = v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
  return Math.round(r * 100) / 100
}

const r2 = (x: number) => Math.round(x * 100) / 100

function shares(values: Array<string | null>, n: number, top = 5): Share[] {
  const c = new Map<string, number>()
  for (const v of values) if (v) c.set(v, (c.get(v) ?? 0) + 1)
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, top).map(([id, k]) => ({ id, share: r2(k / n) }))
}

const pct = (t: number | null, d: number | null) => (t !== null && d && d > 0 ? Math.min(1, t / d) : Number.NaN)

/** The beat sequence with repeats and `other` collapsed: hook>story>lesson>cta. */
export function beatOrder(beats: ReadonlyArray<{ move: string }>): string {
  const out: string[] = []
  for (const b of beats) if (b.move !== 'other' && out[out.length - 1] !== b.move) out.push(b.move)
  return out.slice(0, 8).join('>')
}

/** What the best videos of one niche do. Only talking-head reads count; null
 *  under MIN_PLAYBOOK_VIDEOS, because a pattern of six is an anecdote. */
export function buildPlaybook(reads: readonly PlaybookInput[], goal: string | null = null): Playbook | null {
  const rs = reads.filter((r) => r.format === 'talking_head' && (goal === null || r.goal === goal))
  const n = rs.length
  if (n < MIN_PLAYBOOK_VIDEOS) return null
  const withStory = rs.filter((r) => r.has_story)
  const withProof = rs.filter((r) => r.proof_at_sec !== null)
  const withCta = rs.filter((r) => r.cta_type !== 'none')
  const orders = new Map<string, number>()
  for (const r of rs) { const o = beatOrder(r.beats); if (o) orders.set(o, (orders.get(o) ?? 0) + 1) }
  return {
    version: 2,
    goal,
    videos: n,
    goals: shares(rs.map((r) => r.goal), n, 8),
    hook: { median_sec: median(rs.map((r) => r.hook_sec ?? Number.NaN)), moves: shares(rs.map((r) => r.hook_move), n) },
    opening: shares(rs.map((r) => r.opening), n),
    story: {
      share: r2(withStory.length / n),
      median_at_sec: median(withStory.map((r) => r.story_at_sec ?? Number.NaN)),
      median_at_pct: median(withStory.map((r) => pct(r.story_at_sec, r.duration_sec))),
    },
    proof: { share: r2(withProof.length / n), median_at_pct: median(withProof.map((r) => pct(r.proof_at_sec, r.duration_sec))) },
    cta: {
      share: r2(withCta.length / n),
      median_at_sec: median(withCta.map((r) => r.cta_at_sec ?? Number.NaN)),
      median_at_pct: median(withCta.map((r) => pct(r.cta_at_sec, r.duration_sec))),
      types: shares(withCta.map((r) => r.cta_type), n),
    },
    close: shares(rs.map((r) => r.close), n),
    pace: { median_wpm: median(rs.map((r) => r.words_per_min ?? Number.NaN)), median_duration_sec: median(rs.map((r) => r.duration_sec ?? Number.NaN)) },
    title_shapes: shares(rs.map((r) => r.title_shape), n),
    beat_orders: [...orders.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([order, k]) => ({ order, share: r2(k / n) })),
  }
}
