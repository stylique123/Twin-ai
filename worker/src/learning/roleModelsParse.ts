// ROLE MODELS, the pure parts (tested in roleModels.test.ts). See roleModels.ts.

import { parseRoleModel, roleModelSummary, MIN_ROLE_MODEL_VIDEOS, type RoleMatch } from '../generated/roleModelMerge.js'
import { buildPlaybook, type PlaybookInput } from './deepReadParse.js'
import { summariseSet, setFromLook } from './setRead.js'

/** Their best videos to look at, and the most to deep-read. */
export const ROLE_MODEL_POSTS = 15
export const ROLE_MODEL_READS = 12
/** Each creator's read stops once it has cost this much. */
export const ROLE_MODEL_CAP_USD = 0.05
/** Re-read a role model this often (they change too). */
export const ROLE_MODEL_REREAD_DAYS = 30

/** The names in her brief: trimmed, deduped (case-insensitive), at most 2. */
export function briefRoleModels(brief: unknown): string[] {
  const v = (brief as { roleModels?: unknown } | null)?.roleModels
  if (!Array.isArray(v)) return []
  const seen = new Set<string>(); const out: string[] = []
  for (const x of v) {
    const t = typeof x === 'string' ? x.trim() : ''
    if (!t || t.length > 80 || seen.has(t.toLowerCase())) continue
    seen.add(t.toLowerCase()); out.push(t)
    if (out.length === 2) break
  }
  return out
}

/** Platform + handle for a name she typed. A bare @handle uses her own account's platform. */
export function targetOf(raw: string, herPlatform: string | null | undefined): { platform: string; handle: string } | null {
  const t = parseRoleModel(raw)
  if (!t) return null
  const p = t.platform ?? (['tiktok', 'instagram', 'youtube'].includes(String(herPlatform)) ? String(herPlatform) : 'tiktok')
  return { platform: p, handle: t.handle }
}

/** Their videos, best first, by plays; unread counts last (null is "not read", not 0). */
export function bestPosts<T extends { url: string; plays: number | null }>(posts: readonly T[], n = ROLE_MODEL_POSTS): T[] {
  return [...posts].filter((p) => !!p.url).sort((a, b) => (b.plays ?? -1) - (a.plays ?? -1)).slice(0, n)
}

export const MATCH_SYSTEM = `You compare two short-form video creators' niches.
Answer only from the captions given. If they do not settle it, answer "far".`

export function matchPrompt(herNiche: string, captions: readonly string[]): string {
  const cs = captions.map((c) => c.replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean).slice(0, 12)
  return `Her niche: "${herNiche.slice(0, 120)}".
Captions from another creator's best videos:
${cs.map((c, i) => `${i + 1}. ${c}`).join('\n')}

1. In 2 to 6 words, what is this creator's niche?
2. How close is it to hers? "same" = same topic and audience; "near" = same broad field (e.g. skincare vs makeup); "far" = different field.`
}

export const MATCH_SCHEMA = {
  type: 'OBJECT',
  properties: { niche: { type: 'STRING' }, match: { type: 'STRING', enum: ['same', 'near', 'far'] } },
  required: ['niche', 'match'],
}

export function readMatch(raw: unknown): { niche: string | null; match: RoleMatch } {
  const r = (raw ?? {}) as { niche?: unknown; match?: unknown }
  const m = r.match === 'same' || r.match === 'near' ? r.match : 'far'
  const n = typeof r.niche === 'string' && r.niche.trim() ? r.niche.trim().slice(0, 120) : null
  return { niche: n, match: m }
}

/** The finished row from the reads the sink kept. Same shape as niche_playbooks. */
export function finishRead(reads: ReadonlyArray<Record<string, unknown>>): {
  status: 'ready' | 'not_enough'; videos_read: number; playbook: unknown; summary: string | null
} {
  const done = reads.filter((r) => r.status === 'done') as unknown as PlaybookInput[]
  const pb = done.length >= MIN_ROLE_MODEL_VIDEOS ? buildPlaybook(done, null) : null
  if (!pb) return { status: 'not_enough', videos_read: done.length, playbook: null, summary: null }
  const set = summariseSet(reads.filter((r) => r.status === 'done').map((r) => setFromLook(r.look)))
  const playbook = set ? { ...pb, set } : pb
  return { status: 'ready', videos_read: done.length, playbook, summary: roleModelSummary(playbook as never) }
}
