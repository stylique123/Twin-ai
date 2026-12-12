// ROLE MODELS, the writer's one read (owner, 11 Dec; thread "Shape her creator
// identity from a role model"). Every place that picks her niche playbook calls
// `withHerRoleModels(admin, ownerId, pickedRow)` right after pickPlaybook, so the
// directions, hooks, questions and scene setup all see the same blend. The rules
// (her niche outweighs; different niche = pace and set only; 2 models blend only
// when they agree) live in roleModelMerge.ts. Structure only: no words.
//
// Fails open: no table yet, a slow read or no role model returns the row unchanged.

import { withRoleModels, type PlaybookLike, type RoleModelRow } from './roleModelMerge.ts'

// deno-lint-ignore no-explicit-any
type Admin = any

const cache = new Map<string, Promise<RoleModelRow[]>>()

/** Her ready role models (at most 2), read once per request id + owner. 1.2 s cap. */
export function herRoleModels(admin: Admin, ownerId: string, requestKey = ''): Promise<RoleModelRow[]> {
  const k = `${requestKey}|${ownerId}`
  const hit = cache.get(k)
  if (hit) return hit
  const p = (async () => {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 1200)
    try {
      const { data, error } = await admin.from('creator_role_models')
        .select('raw, handle, status, match, videos_read, playbook')
        .eq('owner_id', ownerId).eq('status', 'ready').limit(2).abortSignal(ctrl.signal)
      return error ? [] : ((data ?? []) as RoleModelRow[])
    } catch { return [] } finally { clearTimeout(t) }
  })()
  cache.set(k, p)
  if (cache.size > 200) cache.delete(cache.keys().next().value as string)
  return p
}

/** The picked niche playbook row with her role models folded in, plus one log line. */
export async function withHerRoleModels<T extends PlaybookLike>(admin: Admin, ownerId: string, picked: T | null, where: string, requestKey = ''): Promise<T | PlaybookLike | null> {
  const rms = await herRoleModels(admin, ownerId, requestKey)
  if (rms.length === 0) return picked
  const r = withRoleModels(picked, rms)
  console.log(JSON.stringify({ event: 'role_model_used', where, models: r.models.length, fields: r.used.map((u) => `${u.field}:${u.how}`), niche_playbook: !!picked }))
  return r.row ? ({ ...(picked ?? {}), ...r.row } as T) : picked
}
