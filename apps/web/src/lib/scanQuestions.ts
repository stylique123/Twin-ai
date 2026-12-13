import type { CreatorQuestion } from '@twinai/shared'
import { supabase } from './supabase'

/** The questions after the scan, worded from her own posts (edge function `scan-questions`).
 *  0 to 3 questions; empty or null (nothing strong in her posts yet, a slow model, an error) means the step is
 *  skipped. Never a bank question (owner, 12 Dec). Never throws. */
export async function loadScanQuestions(voiceId: string | null, timeoutMs = 12000): Promise<CreatorQuestion[] | null> {
  try {
    const call = supabase.functions.invoke('scan-questions', { body: voiceId ? { voice_id: voiceId } : {} })
    const timeout = new Promise<null>((res) => setTimeout(() => res(null), timeoutMs))
    const r = await Promise.race([call, timeout])
    if (!r || r.error) return null
    const qs = (r.data as { questions?: unknown } | null)?.questions
    if (!Array.isArray(qs)) return null
    const out = qs.filter((q): q is { id: string; ask: string; kind: CreatorQuestion['kind']; hint: string; ref?: unknown; from?: unknown } =>
      !!q && typeof q.id === 'string' && /^scan_[a-z0-9]+_[a-z]+$/.test(q.id) && typeof q.ask === 'string' && typeof q.hint === 'string'
      && ['experience', 'claim', 'opinion', 'framework'].includes(String(q.kind)))
      .slice(0, 3)
      .map((q) => ({
        id: q.id, ask: q.ask, kind: q.kind, hint: q.hint,
        ...(typeof q.ref === 'string' ? { sourceRef: q.ref } : {}),
        ...(typeof q.from === 'string' && q.from.trim() ? { from: q.from.trim() } : {}),
      }))
    // ⚖️ 0 TO 3, NEVER A BANK QUESTION (owner, 12 Dec): an empty list means this step is skipped.
    return out
  } catch { return null }
}

// ⚖️ READ AHEAD, SO SHE NEVER WAITS (owner, 12 Dec: the questions after the scan must not add a wait). The scan
// screen starts this the moment her voice is ready, while she is still on the during-scan questions; the next
// step reuses the same promise.
const ahead = new Map<string, Promise<CreatorQuestion[] | null>>()
export function prefetchScanQuestions(voiceId: string | null): Promise<CreatorQuestion[] | null> {
  const k = voiceId ?? ''
  const hit = ahead.get(k)
  if (hit) return hit
  const p = loadScanQuestions(voiceId).then((v) => { if (!v || !v.length) ahead.delete(k); return v })
  ahead.set(k, p)
  return p
}
