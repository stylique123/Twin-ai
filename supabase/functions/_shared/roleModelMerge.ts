// GENERATED FROM packages/shared/src/script/roleModelMerge.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// ROLE MODELS (owner, 11 Dec; thread "Shape her creator identity from a role model").
//
// She may name up to 2 creators she wants to be like (pre_script_brief.roleModels).
// The worker reads their best talking-head videos with the corpus deep read and
// stores what they add up to in creator_role_models.playbook, in the SAME shape as
// niche_playbooks.playbook. This module folds them into her niche playbook, so
// every reader of the playbook (directions, hooks, questions, scene setup) gets the
// blend through the one row it already reads. No second path.
//
// ⚖️ THE RULES THE OWNER WAS PROMISED:
//   1. Her facts and voice > this video's goal > her niche playbook > role model.
//      A playbook never carries words or facts, and her niche keeps the larger
//      weight (NICHE_WEIGHT) wherever it has something to say. The role model only
//      fills a gap outright when her niche has no read for that field.
//   2. Different niche: only what carries across. same = every structural field;
//      near (same broad bucket) = no hook or opening moves; far = pace and set only.
//   3. Non-talking-head role models never get a playbook (the worker drops them).
//   4. Two role models: a field is blended only when both agree on its top move;
//      otherwise the closer one (same > near > far, then more videos) is used.
// It has no imports so the edge copy is generated, never retyped.

export type RoleMatch = 'same' | 'near' | 'far'
export interface Share { id: string; share: number }

/** The parts of a niche_playbooks.playbook this module reads. */
export interface PlaybookShape {
  goal?: string | null
  videos?: number
  hook?: { median_sec?: number | null; moves?: Share[] }
  opening?: Share[]
  story?: { share?: number; median_at_sec?: number | null; median_at_pct?: number | null }
  proof?: { share?: number; median_at_pct?: number | null }
  cta?: { share?: number; median_at_sec?: number | null; median_at_pct?: number | null; types?: Share[] }
  close?: Share[]
  pace?: { median_wpm?: number | null; median_duration_sec?: number | null }
  beat_orders?: Array<{ order: string; share: number }>
  set?: Record<string, unknown> & { videos?: number }
  [k: string]: unknown
}

export interface RoleModelRow {
  raw: string
  handle?: string | null
  status: string
  match: RoleMatch | null
  videos_read: number
  playbook: PlaybookShape | null
}

export interface PlaybookLike { key: string; videos: number; playbook: PlaybookShape | null }

/** Her niche outweighs the role model wherever both say something. */
export const NICHE_WEIGHT = 0.65
/** A role model needs this many talking-head reads (same as a niche playbook). */
export const MIN_ROLE_MODEL_VIDEOS = 10
export const MAX_ROLE_MODELS = 2

export const ROLE_FIELDS = ['hook', 'opening', 'story', 'proof', 'cta', 'close', 'pace', 'beat_orders', 'set'] as const
export type RoleField = (typeof ROLE_FIELDS)[number]

const ALLOWED: Record<RoleMatch, readonly RoleField[]> = {
  same: ROLE_FIELDS,
  near: ['story', 'proof', 'cta', 'close', 'pace', 'beat_orders', 'set'],
  far: ['pace', 'set'],
}
const RANK: Record<RoleMatch, number> = { same: 0, near: 1, far: 2 }

/** Which fields a role model in this niche match may shape. */
export function allowedFields(match: RoleMatch | null | undefined): readonly RoleField[] {
  return match ? ALLOWED[match] ?? [] : []
}

// ── WHAT SHE TYPED → platform + handle ──────────────────────────────────────

export interface RoleModelTarget { platform: 'tiktok' | 'instagram' | 'youtube' | null; handle: string }

/** An @handle or a profile link. A bare handle has no platform (the worker
 *  uses her own scan's platform). Null when it is not a handle or a profile link
 *  (a single video link is not a profile). */
export function parseRoleModel(raw: unknown): RoleModelTarget | null {
  const t = String(raw ?? '').trim()
  if (!t || t.length > 80) return null
  const clean = (h: string) => h.replace(/^@+/, '').replace(/[/?#].*$/, '').trim()
  const ok = (h: string) => /^[A-Za-z0-9._-]{2,40}$/.test(h)
  if (/^(https?:\/\/)?([a-z0-9-]+\.)*(tiktok|instagram|youtube)\.com\//i.test(t) || /^(https?:\/\/)?youtu\.be\//i.test(t)) {
    const u = t.replace(/^https?:\/\//i, '')
    const host = u.split('/')[0].toLowerCase()
    const path = u.slice(host.length + 1)
    const seg = path.split('/').filter(Boolean)
    if (host.includes('tiktok')) {
      const h = clean(seg[0] ?? '')
      return seg[0]?.startsWith('@') && seg[1] !== 'video' && ok(h) ? { platform: 'tiktok', handle: h } : null
    }
    if (host.includes('instagram')) {
      const h = clean(seg[0] ?? '')
      return h && !['p', 'reel', 'reels', 'tv', 'stories', 'explore'].includes(h.toLowerCase()) && !seg[1] && ok(h) ? { platform: 'instagram', handle: h } : null
    }
    if (host.includes('youtu')) {
      if (seg[0]?.startsWith('@') && ok(clean(seg[0]))) return { platform: 'youtube', handle: clean(seg[0]) }
      if ((seg[0] === 'c' || seg[0] === 'user') && seg[1] && ok(clean(seg[1]))) return { platform: 'youtube', handle: clean(seg[1]) }
      return null
    }
    return null
  }
  if (/\s/.test(t) || /[/:]/.test(t)) return null
  const h = clean(t)
  return ok(h) ? { platform: null, handle: h } : null
}

// ── THE MERGE ───────────────────────────────────────────────────────────────

const usable = (m: RoleModelRow) =>
  m.status === 'ready' && !!m.playbook && !!m.match && (m.videos_read ?? 0) >= MIN_ROLE_MODEL_VIDEOS

function top(xs: readonly Share[] | undefined): string | null {
  if (!xs?.length) return null
  return [...xs].sort((a, b) => b.share - a.share)[0]?.id ?? null
}

function mixShares(a: readonly Share[] | undefined, b: readonly Share[] | undefined, wa: number): Share[] {
  const m = new Map<string, number>()
  for (const s of a ?? []) m.set(s.id, (m.get(s.id) ?? 0) + wa * (Number(s.share) || 0))
  for (const s of b ?? []) m.set(s.id, (m.get(s.id) ?? 0) + (1 - wa) * (Number(s.share) || 0))
  return [...m].map(([id, share]) => ({ id, share: Math.round(share * 100) / 100 })).filter((s) => s.share > 0).sort((x, y) => y.share - x.share)
}

function mixOrders(a: PlaybookShape['beat_orders'], b: PlaybookShape['beat_orders'], wa: number) {
  return mixShares(a?.map((o) => ({ id: o.order, share: o.share })), b?.map((o) => ({ id: o.order, share: o.share })), wa)
    .map((s) => ({ order: s.id, share: s.share }))
}

function mixNum(a: number | null | undefined, b: number | null | undefined, wa: number): number | null {
  const fa = typeof a === 'number' && Number.isFinite(a), fb = typeof b === 'number' && Number.isFinite(b)
  if (fa && fb) return Math.round((wa * (a as number) + (1 - wa) * (b as number)) * 100) / 100
  return fa ? (a as number) : fb ? (b as number) : null
}

/** The field's "top move", used to see whether two role models agree. */
function signature(p: PlaybookShape, f: RoleField): string | null {
  switch (f) {
    case 'hook': return top(p.hook?.moves)
    case 'opening': return top(p.opening)
    case 'close': return top(p.close)
    case 'cta': return top(p.cta?.types)
    case 'beat_orders': return top(p.beat_orders?.map((o) => ({ id: o.order, share: o.share })))
    case 'story': return p.story?.share == null ? null : p.story.share >= 0.5 ? 'story' : 'no_story'
    case 'proof': return p.proof?.share == null ? null : p.proof.share >= 0.5 ? 'proof' : 'no_proof'
    case 'pace': { const w = p.pace?.median_wpm; return w == null ? null : w >= 170 ? 'fast' : w >= 140 ? 'medium' : 'slow' }
    case 'set': { const s = p.set as Record<string, Share[] | undefined> | undefined; return s ? `${top(s.framing) ?? '-'}|${top(s.light) ?? '-'}` : null }
  }
}

function has(p: PlaybookShape | null | undefined, f: RoleField): boolean {
  if (!p) return false
  const v = (p as Record<string, unknown>)[f]
  if (v == null) return false
  if (Array.isArray(v)) return v.length > 0
  return signature(p, f) !== null
}

/** One field mixed: a is the stronger side (weight wa), b the weaker. */
function mixField(f: RoleField, a: PlaybookShape, b: PlaybookShape, wa: number): unknown {
  switch (f) {
    case 'opening': return mixShares(a.opening, b.opening, wa)
    case 'close': return mixShares(a.close, b.close, wa)
    case 'beat_orders': return mixOrders(a.beat_orders, b.beat_orders, wa)
    case 'hook': return { ...a.hook, median_sec: mixNum(a.hook?.median_sec, b.hook?.median_sec, wa), moves: mixShares(a.hook?.moves, b.hook?.moves, wa) }
    case 'story': return { share: mixNum(a.story?.share, b.story?.share, wa), median_at_sec: mixNum(a.story?.median_at_sec, b.story?.median_at_sec, wa), median_at_pct: mixNum(a.story?.median_at_pct, b.story?.median_at_pct, wa) }
    case 'proof': return { share: mixNum(a.proof?.share, b.proof?.share, wa), median_at_pct: mixNum(a.proof?.median_at_pct, b.proof?.median_at_pct, wa) }
    case 'cta': return { share: mixNum(a.cta?.share, b.cta?.share, wa), median_at_sec: mixNum(a.cta?.median_at_sec, b.cta?.median_at_sec, wa), median_at_pct: mixNum(a.cta?.median_at_pct, b.cta?.median_at_pct, wa), types: mixShares(a.cta?.types, b.cta?.types, wa) }
    case 'pace': return { median_wpm: mixNum(a.pace?.median_wpm, b.pace?.median_wpm, wa), median_duration_sec: mixNum(a.pace?.median_duration_sec, b.pace?.median_duration_sec, wa) }
    case 'set': {
      const sa = (a.set ?? {}) as Record<string, unknown>, sb = (b.set ?? {}) as Record<string, unknown>
      const out: Record<string, unknown> = { videos: Math.max(Number(sa.videos) || 0, Number(sb.videos) || 0) }
      for (const k of new Set([...Object.keys(sa), ...Object.keys(sb)])) {
        if (k === 'videos') continue
        if (Array.isArray(sa[k]) || Array.isArray(sb[k])) out[k] = mixShares(sa[k] as Share[] | undefined, sb[k] as Share[] | undefined, wa)
      }
      return out
    }
  }
}

/** What the role models say for one field, after the agree-or-closer rule. */
function roleView(f: RoleField, models: readonly RoleModelRow[]): PlaybookShape | null {
  const ok = models.filter((m) => allowedFields(m.match).includes(f) && has(m.playbook, f))
  if (ok.length === 0) return null
  if (ok.length === 1) return ok[0].playbook
  const [a, b] = ok
  const sa = signature(a.playbook as PlaybookShape, f), sb = signature(b.playbook as PlaybookShape, f)
  if (sa !== null && sa === sb) return { [f]: mixField(f, a.playbook as PlaybookShape, b.playbook as PlaybookShape, 0.5) } as PlaybookShape
  const closer = [...ok].sort((x, y) => RANK[x.match as RoleMatch] - RANK[y.match as RoleMatch] || (y.videos_read - x.videos_read))[0]
  return closer.playbook
}

export interface MergeResult {
  row: PlaybookLike | null
  /** Fields the role models shaped ('blend' = mixed with her niche; 'fill' = her niche had nothing). */
  used: Array<{ field: RoleField; how: 'blend' | 'fill' }>
  models: string[]
}

/** Her niche playbook row with her role models folded in. Unchanged when she has
 *  no usable role model. Goal stays her niche row's goal: a role model never
 *  decides what this video is for. */
export function withRoleModels(niche: PlaybookLike | null, roleModels: readonly RoleModelRow[] | null | undefined): MergeResult {
  const models = (roleModels ?? []).filter(usable).slice(0, MAX_ROLE_MODELS)
  if (models.length === 0) return { row: niche, used: [], models: [] }
  const base: PlaybookShape = { ...(niche?.playbook ?? {}) }
  const out: PlaybookShape = { ...base }
  const used: MergeResult['used'] = []
  for (const f of ROLE_FIELDS) {
    const r = roleView(f, models)
    if (!r || !has(r, f)) continue
    if (has(base, f)) {
      (out as Record<string, unknown>)[f] = mixField(f, base, r, NICHE_WEIGHT)
      used.push({ field: f, how: 'blend' })
    } else {
      (out as Record<string, unknown>)[f] = (r as Record<string, unknown>)[f]
      used.push({ field: f, how: 'fill' })
    }
  }
  if (used.length === 0) return { row: niche, used: [], models: [] }
  out.role_models = models.map((m) => m.handle || m.raw)
  const videos = niche?.videos ?? Math.max(...models.map((m) => m.videos_read))
  return { row: { key: niche?.key ?? 'role_model', videos, playbook: out }, used, models: models.map((m) => m.handle || m.raw) }
}

// ── WHAT SHE SEES ("Learning from @x: fast hooks, story first") ─────────────

const CLOSE_WORDS: Record<string, string> = {
  punchline: 'ends on a punchline', loop_back: 'ends where it started', question_to_viewer: 'ends on a question',
  summary: 'ends with a recap', cliffhanger: 'ends on a cliffhanger', cta: 'ends with an ask',
}
const OPEN_WORDS: Record<string, string> = {
  bold_claim: 'bold openers', question: 'opens with a question', story_cold_open: 'opens mid-story',
  result_first: 'shows the result first', problem_first: 'opens on the problem', list_promise: 'list openers', direct_callout: 'calls out the viewer',
}

/** Up to 3 plain phrases, at most 160 characters. Null without a playbook. */
export function roleModelSummary(p: PlaybookShape | null | undefined): string | null {
  if (!p) return null
  const bits: string[] = []
  const hs = p.hook?.median_sec
  if (typeof hs === 'number') bits.push(hs <= 2 ? 'fast hooks' : hs <= 4 ? 'quick hooks' : 'slow build-up')
  const o = top(p.opening)
  if (o && OPEN_WORDS[o]) bits.push(OPEN_WORDS[o])
  const st = p.story?.share
  if (typeof st === 'number' && st >= 0.5) bits.push((p.story?.median_at_pct ?? 100) <= 25 ? 'story first' : 'tells stories')
  const w = p.pace?.median_wpm
  if (typeof w === 'number' && w >= 170) bits.push('fast talker')
  const c = top(p.close)
  if (c && CLOSE_WORDS[c]) bits.push(CLOSE_WORDS[c])
  const s = bits.slice(0, 3).join(', ')
  return s ? s.slice(0, 160) : null
}
