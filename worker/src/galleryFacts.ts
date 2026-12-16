// GALLERY FACTS: every public gallery row gets its length (and language when
// the platform says it) read, on a timer, with no download and no Gemini.
//
// ⚖️ WHY THIS IS A SWEEP AND NOT A BACKFILL. The owner's rule (16 Dec) is that
// the gallery shows only videos she can easily recreate, every time, whichever
// path put the row there. gallery_for_me (0338) shows a row only when its
// length is KNOWN and <= 90 s, so a row nobody has checked is invisible. This
// sweep is what makes a new row checkable without anyone asking: it reads the
// next public rows that have no facts yet (gallery_facts_next) and writes one
// gallery_facts row each, success or failure, so a dead link is not retried
// every tick (a failed read is kept with its reason and shows nothing).
import { db } from './db.js'
import { readReferenceVideoFacts } from './media.js'
import { redact, errorText } from './sanitizeError.js'

export const GALLERY_FACTS_INTERVAL_MS = 20_000
export const GALLERY_FACTS_BATCH = 12

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void

export interface GalleryFactsRow {
  gallery_item_id: string
  duration_sec: number | null
  language: string | null
  failure: string | null
}

/** One row of facts from one yt-dlp metadata read. No length is a failure, never a pass. */
export function factsRow(id: string, read: { durationSec: number | null; language?: string | null }): GalleryFactsRow {
  return {
    gallery_item_id: id,
    duration_sec: read.durationSec,
    language: read.language ?? null,
    failure: read.durationSec == null ? 'no_length' : null,
  }
}

let running = false
let last = 0

/** Detached and interval-gated, like the other sweeps: never blocks a job claim. */
export function kickGalleryFacts(log: Log): void {
  const now = Date.now()
  if (running || now - last < GALLERY_FACTS_INTERVAL_MS) return
  last = now
  running = true
  void runGalleryFacts(log).catch((err) => {
    log('error', 'gallery_facts_threw', { error: redact(errorText(err)) })
  }).finally(() => { running = false })
}

export async function runGalleryFacts(log: Log): Promise<number> {
  const { data, error } = await db.rpc('gallery_facts_next', { p_limit: GALLERY_FACTS_BATCH })
  if (error) {
    log('error', 'gallery_facts_read_failed', { error: redact(error.message) })
    return 0
  }
  const rows = (Array.isArray(data) ? data : []) as Array<{ id: string; url: string }>
  let written = 0
  let noLength = 0
  for (const r of rows) {
    const read = await readReferenceVideoFacts(r.url)
    const row = factsRow(r.id, read)
    if (row.failure) noLength += 1
    const { error: werr } = await db.from('gallery_facts').upsert(row, { onConflict: 'gallery_item_id' })
    if (werr) { log('error', 'gallery_facts_write_failed', { error: redact(werr.message) }); continue }
    written += 1
  }
  if (rows.length > 0) log('info', 'gallery_facts', { event: 'gallery_facts', read: rows.length, written, no_length: noLength })
  return written
}
