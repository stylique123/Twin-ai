// THE NICHE VOCABULARY, PRECOMPUTED BY THE WORKER (owner/coordinator 10 Dec).
//
// ⚠️ MEASURED 2026-12-10: 9 of 11 buckets in `niche_vocabulary` had 0 terms. The
// writer refreshed the cache itself from one gallery read, and PostgREST caps a
// read at 1,000 rows, so it computed "distinctive terms" from a 1,000-card slice
// of a 13.7k-card corpus. This pages through EVERY card and writes the same rows,
// with the same rule (the generated copy of packages/shared nicheVocabulary.ts
// and nicheBucket.ts), daily: the writer treats a row under 7 days old as fresh
// and never recomputes it.

import { db } from '../db.js'
import { nicheBucketOf } from '../generated/nicheBucket.js'
import { nicheVocabularies, type NicheCard } from '../generated/nicheVocabulary.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void
export const VOCAB_CHECK_MS = 24 * 60 * 60 * 1000
const PAGE = 1000
let lastCheck = 0

export interface Card { niche: string | null; creator: string | null; title: string | null }

/** Bucket every card and compute each bucket's terms. Pure, so it is tested. */
export function vocabularyRows(cards: readonly Card[], now = new Date().toISOString()) {
  const byBucket = new Map<string, NicheCard[]>()
  const creators = new Map<string, Set<string>>()
  for (const c of cards) {
    const b = nicheBucketOf(c.niche)
    if (b === null) continue
    const l = byBucket.get(b) ?? []
    l.push({ creator: c.creator, title: c.title }); byBucket.set(b, l)
    const who = typeof c.creator === 'string' ? c.creator.trim() : ''
    if (who !== '' && who !== '@') { const s = creators.get(b) ?? new Set(); s.add(who); creators.set(b, s) }
  }
  return [...nicheVocabularies(byBucket).entries()].map(([bucket, terms]) => ({
    bucket, terms, creators_in_bucket: creators.get(bucket)?.size ?? 0, computed_at: now,
  }))
}

export async function runVocabularyRefresh(log: Log): Promise<void> {
  if (Date.now() - lastCheck < VOCAB_CHECK_MS) return
  lastCheck = Date.now()
  const cards: Card[] = []
  for (let page = 0; page < 100; page++) {
    const { data, error } = await db.from('gallery_items').select('niche, creator, title').order('id').range(page * PAGE, page * PAGE + PAGE - 1)
    // ⚠️ A FAILED PAGE IS NOT A CORPUS: nothing is written, last week's terms stand.
    if (error) { log('error', 'vocabulary_read_failed', { error: error.message, page }); return }
    const got = (Array.isArray(data) ? data : []) as Card[]
    cards.push(...got)
    if (got.length < PAGE) break
  }
  const rows = vocabularyRows(cards)
  if (rows.length === 0) return
  const { error } = await db.from('niche_vocabulary').upsert(rows, { onConflict: 'bucket' })
  if (error) { log('error', 'vocabulary_write_failed', { error: error.message }); return }
  log('info', 'niche_vocabulary', { event: 'niche_vocabulary', cards: cards.length, buckets: rows.length, with_terms: rows.filter((r) => r.terms.length > 0).length })
}
