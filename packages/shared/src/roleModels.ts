// "Creators you want to be like" (Idol, owner picks 1a 2a 3a, 11 Dec).
// One place for the words both screens show: the onboarding question and the
// My Twin card. Source of truth is brand_voices.pre_script_brief.roleModels;
// creator_role_models (migration 0327) only says how far the worker got.

export const ROLE_MODEL_MAX = 2
export const ROLE_MODEL_HINT = 'Paste their @handle or profile link. Twin learns their style (pacing, hooks, energy), never their words.'
export const ROLE_MODEL_PLACEHOLDER = '@handle or profile link'

export type RoleModelStatus = 'queued' | 'ready' | 'not_enough' | 'not_found' | 'unsupported' | 'failed'
export type RoleModelMatch = 'same' | 'near' | 'far'
export interface RoleModelRead {
  raw: string
  handle: string | null
  status: RoleModelStatus
  match: RoleModelMatch | null
  summary: string | null
}

/** "@samroasts" from "@samroasts", "samroasts" or a profile link. Never invents. */
export function roleModelLabel(raw: string, handle?: string | null): string {
  const h = (handle ?? '').trim().replace(/^@+/, '')
  if (h) return `@${h}`
  const s = raw.trim()
  const m = s.match(/(?:tiktok\.com|instagram\.com|youtube\.com)\/(?:@)?([^/?#\s]+)/i)
  const name = (m ? m[1] : s).replace(/^@+/, '')
  return name ? `@${name}` : s
}

/** The line under each row, by status (spec /mnt/project-files/idol/settings-screen.md). */
export function roleModelLine(r: Pick<RoleModelRead, 'raw' | 'handle' | 'status' | 'summary'>): string {
  const at = roleModelLabel(r.raw, r.handle)
  switch (r.status) {
    case 'ready': return r.summary?.trim() || `Learning from ${at}`
    case 'not_enough': return `${at} has too few talking-head videos to learn from.`
    case 'not_found':
    case 'unsupported': return `Couldn't find ${at}. Check the handle or paste their profile link.`
    case 'failed': return `Couldn't read ${at} yet. Twin will try again.`
    default: return `Reading ${at}'s best videos… (a few minutes)`
  }
}

export const ROLE_MODEL_FAR_NOTE = 'Different niche, so Twin only copies their pace and look.'

/** Brief strings joined with the worker's rows. A string with no row yet is queued. */
export function joinRoleModels(brief: readonly string[], rows: readonly RoleModelRead[]): RoleModelRead[] {
  return brief.map((raw) => rows.find((r) => r.raw.trim().toLowerCase() === raw.trim().toLowerCase())
    ?? { raw, handle: null, status: 'queued', match: null, summary: null })
}
