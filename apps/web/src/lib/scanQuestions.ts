import type { CreatorQuestion } from '@twinai/shared'
import { supabase } from './supabase'

/** The questions after the scan, worded from her own posts (edge function `scan-questions`).
 *  Null when they cannot be built in time (no posts read yet, a slow model, an error): the screen then
 *  asks the bank three, as before. Never throws. */
export async function loadScanQuestions(voiceId: string | null, timeoutMs = 12000): Promise<CreatorQuestion[] | null> {
  try {
    const call = supabase.functions.invoke('scan-questions', { body: voiceId ? { voice_id: voiceId } : {} })
    const timeout = new Promise<null>((res) => setTimeout(() => res(null), timeoutMs))
    const r = await Promise.race([call, timeout])
    if (!r || r.error) return null
    const qs = (r.data as { questions?: unknown } | null)?.questions
    if (!Array.isArray(qs)) return null
    const out = qs.filter((q): q is { id: string; ask: string; kind: CreatorQuestion['kind']; hint: string } =>
      !!q && typeof q.id === 'string' && /^scan_[a-z0-9]+_[a-z]+$/.test(q.id) && typeof q.ask === 'string' && typeof q.hint === 'string'
      && ['experience', 'claim', 'opinion', 'framework'].includes(String(q.kind)))
      .map((q) => ({ id: q.id, ask: q.ask, kind: q.kind, hint: q.hint }))
    return out.length >= 2 ? out : null
  } catch { return null }
}
