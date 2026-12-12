import { db, publishEarlyLook, type Job } from '../db.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { downloadReference } from '../media.js'
import { parseRoute } from '../downloadRoute.js'
import { earlyLook } from '../earlyLook.js'
import { earlyLookStep } from '../earlyLookStep.js'
import { transcribeFromUrl, readReferenceVideoFacts, scrapeProfile } from '../media.js'
import { env } from '../env.js'
import {
  workerReferenceMetrics, EMPTY_WORKER_REFERENCE_METRICS,
  type WorkerReferenceMetrics,
} from '../referenceMetrics.js'
import { deriveStructure } from '../structure.js'
import { writeCachedTranscript } from '../transcriptCache.js'
import { classifyTranscriptFailure } from '../transcriptFailure.js'
import { refuseReference, judgeFit, type ReferenceRefusal } from '../generated/referenceGate.js'
import type { ReferenceVideoFacts } from '../media.js'

// Normalized cache key for a reference URL: host (minus www) + path, plus the
// YouTube ?v= id (which lives in the query). Drops other query/hash noise so the
// same video pasted by different users hits the cache. Must match ingest-reference.
function urlKey(raw: string): string {
  try {
    const u = new URL(raw)
    const host = u.hostname.toLowerCase().replace(/^www\./, '')
    const v = u.searchParams.get('v')
    const path = u.pathname.replace(/\/+$/, '').toLowerCase()
    return host + path + (v ? `?v=${v.toLowerCase()}` : '')
  } catch {
    return raw.toLowerCase().trim()
  }
}

// Handles `ingest` and `transcribe` jobs.
// payload: { url: string, platform?: string }
// Result: persists a transcripts row (+ derived structure for `ingest`) and returns its id.
export async function handleTranscribe(job: Job): Promise<Record<string, unknown>> {
  const url = String((job.payload as Record<string, unknown>).url ?? '').trim()
  if (!url) throw new Error('payload.url is required')
  const platform = (job.payload as Record<string, unknown>).platform as string | undefined

  // ⚠️ THE REFERENCE GATE (owner, 12 Dec): a pasted or gallery reference is used
  // only when it is ≤90 s, a talking head and in English. Each refusal is a
  // FINISHED job with `refused: <reason>` (not a failure): the Create screen
  // shows that reason's screen (script/referenceGate.ts, phone canvas 3.13–3.20).
  //
  // ⚖️ CHEAPEST FIRST. What we already know about this URL and the free
  // metadata read come before any download; the early look (one small Gemini
  // call on a 360p triage file) comes before transcription; language and speech
  // are checked before the structure call. An unknown answer never refuses.
  //
  // `transcribe` is retired and nothing enqueues it, so only `ingest` is gated.
  let facts: ReferenceVideoFacts | null = null
  if (job.type === 'ingest') {
    const known = await knownReferenceSignals(url)
    facts = await readReferenceVideoFacts(url)
    const early = refuseReference({ ...known, durationSec: facts.durationSec ?? known.durationSec })
    if (early) return refused(early, facts.durationSec ?? known.durationSec)

    const dir = await mkdtemp(join(tmpdir(), 'twinai-triage-'))
    try {
      const look = await earlyLookStep(join(dir, 'triage.mp4'), {
        // ⚖️ `triage`, NOT `video`: 360p, because a check whose entire purpose
        // is to be early must not wait on a 720p master to arrive.
        download: async (outPath) => {
          await downloadReference(url, parseRoute(undefined), { medium: 'triage', outPath, timeoutMs: 45_000 })
        },
        look: earlyLook,
        persist: (r) => publishEarlyLook(job.id, r),
      })
      if (refuseReference({ earlyFit: judgeFit(look).verdict })) return refused('not_talking_head', facts.durationSec)
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  }

  let t: Awaited<ReturnType<typeof transcribeFromUrl>>
  try {
    t = await transcribeFromUrl(url)
  } catch (err) {
    // A private/deleted video and a video with nobody talking are answers about
    // the video, not failures of ours: each has its own screen.
    if (job.type === 'ingest') {
      const kind = classifyTranscriptFailure(err)
      if (kind === 'unavailable') return refused('private', facts?.durationSec ?? null)
      if (kind === 'no_speech') return refused('no_speech', facts?.durationSec ?? null)
    }
    throw err
  }
  if (job.type === 'ingest') {
    const late = refuseReference({ durationSec: t.duration_sec, language: t.language, words: t.words.length })
    if (late) return refused(late, t.duration_sec, t.language)
  }

  // ⚠️⚠️ WHAT THE VIDEO DID, CAPTURED WHERE IT IS STILL KNOWABLE. Measured in
  // production 2026-09-12: 125 references in `transcripts`, every one carrying
  // the words and not one carrying a view count. Creators paste the videos they
  // wish they had made — a taste-filtered sample no scraper can produce — and
  // Layer D forgot every one of them the moment it was used.
  //
  // ⚖️ THE FREE METADATA READ NOW RUNS FIRST, at the reference gate (it gives
  // the length that refuses a >90 s video before any download), and its answer
  // is reused here rather than read twice. It cannot throw.
  const metrics: WorkerReferenceMetrics = job.type === 'ingest'
    ? await measureReference(facts, platform)
    : EMPTY_WORKER_REFERENCE_METRICS

  // For reference ingestion, derive the real structure now (best-effort: a
  // structure failure must not lose the transcript we already paid to produce).
  // We also surface the failure reason into the job result so it's diagnosable
  // from the DB — not just the worker host's local logs.
  let structure: unknown = null
  let structureError: string | null = null
  if (job.type === 'ingest') {
    try {
      structure = await deriveStructure(t)
    } catch (err) {
      structureError = err instanceof Error ? err.message : String(err)
      console.error('deriveStructure failed:', structureError)
    }
  }

  const { data, error } = await db
    .from('transcripts')
    .insert({
      owner_id: job.owner_id,
      source_url: url,
      url_key: urlKey(url),
      platform: platform ?? null,
      language: t.language,
      duration_sec: t.duration_sec,
      text: t.text,
      words: t.words,
      segments: t.segments,
      structure,
      // ⚠️ WHOSE VOICE THIS IS, RECORDED WHERE IT IS STILL KNOWN (0135). This
      // function is the only place that can tell: `ingest` is a reference being
      // analysed, `transcribe` is one of the creator's own posts picked by the
      // DNA scan. One line later the rows are identical, and a voice compiler
      // reading the wrong ones would teach the writer a stranger's cadence under
      // a label that says to weight it above every other signal.
      subject: job.type === 'ingest' ? 'reference' : 'own',
      // ⚠️ NULL, NOT 0, ALL THE WAY DOWN — and the database refuses a 0 anyway
      // (0201). 0 is how the scraped corpus spells "captured nothing", and 945
      // gallery rows already prove what reading it as a quantity does to a
      // median.
      views: metrics.views,
      creator_audience: metrics.creatorAudience,
      creator_handle: metrics.creatorHandle,
      relative_lift: metrics.relativeLift,
      relative_basis: metrics.relativeBasis,
    })
    .select('id')
    .single()
  if (error) throw error

  // ── THE PASTE AND THE VISUAL PASS HAD NEVER EXCHANGED A URL ───────────────
  //
  // ⚠️ MEASURED ON PRODUCTION 2026-09-14, NOT REASONED: 891 `visual_profile`
  // rows exist and every one of them is a `gallery_items` row we scraped. Of
  // 134 `ingest` jobs across 77 distinct pasted URLs, ZERO requested frames —
  // because `frames` is an `assess_reference` payload key and this file
  // enqueues nothing. A creator pasting the video she wishes she had made is
  // the one signal no scraper can produce, and the pass that would look at it
  // has never been aimed at a single one.
  //
  // ⚖️ THE CACHE WRITE IS THE PREREQUISITE, AND IT WAS THE ACTUAL BLOCKER.
  // `readCachedTranscript` keys `reference_transcripts` on the RAW url; this
  // file writes `transcripts` keyed on `url_key`. Different tables. So before
  // today a `framesOnly` job on a pasted reference would find no cached
  // transcript and refuse — correctly, by its own design. Writing the cache
  // here is what makes the second job cheap rather than a second acquisition.
  //
  // ⚖️ AND IT IS BEST-EFFORT FOR THE SAME REASON IT IS THERE: a failed cache
  // write costs one repeated download later; a cache write that threw would
  // cost the transcript we just paid to produce.
  //
  // ⚖️ TWO JOBS AND NOT ONE, FROM THE PRICE AND NOT FROM PREFERENCE. Frames
  // need pixels either way — this path pulls 360p triage and bestaudio, so
  // neither of its downloads can be re-read as stills. Extracting frames here
  // would not remove a download, it would ADD pixel cost to the one path a
  // creator sits and watches. `framesOnly` already skips the audio ladder,
  // whisper and the text call, so both designs cost exactly one video
  // download; only this one spends it after she has her transcript.
  if (job.type === 'ingest') {
    await writeCachedTranscript(url, t)
    try {
      const { error: qErr } = await db.from('jobs').insert({
        owner_id: job.owner_id,
        type: 'assess_reference',
        status: 'queued',
        // Never retry: a retry re-spends the video download to re-derive an
        // enrichment the creator is not blocked on. Same rule as `build_voice`
        // and `sample_own_account` in scrapeDna.
        max_attempts: 1,
        // ⚠️ EXACTLY `true`, BOTH OF THEM. `frames` gates the spend and
        // `framesOnly` gates the refusal on a cache miss; a truthy-but-not-true
        // value enables neither, which is the rule `parseRoute` follows for the
        // paid rungs.
        payload: { url, platform: platform ?? null, frames: true, framesOnly: true },
      })
      if (qErr) console.warn(JSON.stringify({ event: 'reference_frames_unqueued', url, reason: qErr.message }))
    } catch (err) {
      // ⚖️ A VISUAL PASS THAT COULD NOT BE QUEUED MUST NOT COST THE PASTE. The
      // transcript is the deliverable; the frames are an upgrade on top of it.
      console.warn(JSON.stringify({ event: 'reference_frames_unqueued', url,
        reason: err instanceof Error ? err.message : String(err) }))
    }
  }

  return {
    transcript_id: data.id,
    language: t.language,
    words: t.words.length,
    // DECLARED BY THE CLIENT ALL ALONG AND NEVER EMITTED. `IngestJob.result`
    // (packages/shared/src/api.ts) has carried an optional `duration_sec` since
    // it was written; nothing ever set it, so every reader saw `undefined` and
    // had no way to tell that from a reference with no duration.
    //
    // It matters now because reference validation needs exactly two facts —
    // how long it is and how much is said in it — and a caller that cannot see
    // the first cannot distinguish "a twelve-minute podcast" from "we did not
    // measure", which is the one distinction that whole check is built around.
    duration_sec: t.duration_sec,
    structured: structure !== null,
    structure_error: structureError,
  }
}

/**
 * The two reads behind one reference's numbers.
 *
 * ⚠️ THE FREE READ ALWAYS RUNS; THE PAID ONE IS A SWITCH. The video's own views,
 * the uploader's follower count and the uploader's name come from a metadata
 * call that costs nothing. The uploader's OTHER videos — the only way to know
 * whether this one beat their normal — is a billed Actor run per pasted link on
 * YouTube and Instagram, so it waits behind `REFERENCE_SIBLING_SCRAPE`.
 *
 * ⚖️ AND A FAILED SIBLING READ KEEPS THE FREE FACTS. `workerReferenceMetrics`
 * already refuses a lift it cannot attribute or cannot base on enough videos, so
 * there is no branch here deciding when a median is safe — one floor, in one
 * place, is why it cannot be quietly opted out of.
 */
async function measureReference(
  read: ReferenceVideoFacts | null, platform: string | undefined,
): Promise<WorkerReferenceMetrics> {
  // Read once, at the gate, and reused here.
  const facts = read ?? { views: null, creatorAudience: null, creatorHandle: null, durationSec: null }
  let siblingReaches: number[] = []
  if (env.referenceSiblingScrape && facts.creatorHandle !== null && platform) {
    try {
      const { posts } = await scrapeProfile(facts.creatorHandle, platform, env.referenceSiblingLimit)
      // ⚠️ `plays` IS ALREADY THREE-STATE IN ScrapedPost, and that is why the
      // nulls are dropped rather than defaulted. A post whose play count the
      // source omitted is not a post nobody watched.
      siblingReaches = posts.map((p) => p.plays).filter((v): v is number => v !== null)
    } catch (err) {
      console.warn(JSON.stringify({
        event: 'reference_siblings_unread',
        reason: err instanceof Error ? err.message : String(err),
      }))
    }
  }
  return workerReferenceMetrics({ ...facts, siblingReaches })
}

/** A finished ingest that Twin will not use, and why (the screen reads `refused`). */
function refused(reason: ReferenceRefusal, durationSec?: number | null, language?: string | null): Record<string, unknown> {
  console.log(JSON.stringify({ event: 'reference_refused', reason, duration_sec: durationSec ?? null }))
  return { refused: reason, duration_sec: durationSec ?? null, language: language ?? null }
}

/**
 * What Twin already knows about this exact URL, free: the visual pass
 * (reference_content_profiles), the gallery's own flag and its deep read.
 * Any read that fails just knows nothing.
 */
async function knownReferenceSignals(url: string): Promise<{
  primaryMode: string | null; requiresScreenRecording: boolean | null; deepRead: string | null; durationSec: number | null
}> {
  const out = { primaryMode: null as string | null, requiresScreenRecording: null as boolean | null, deepRead: null as string | null, durationSec: null as number | null }
  try {
    const { data: r } = await db.from('reference_content_profiles')
      .select('visual_profile, duration_sec').eq('url', url).not('visual_profile', 'is', null).limit(1).maybeSingle()
    const pm = (r?.visual_profile as { primaryMode?: { value?: unknown } } | null)?.primaryMode?.value
    if (typeof pm === 'string') out.primaryMode = pm
    const ds = Number(r?.duration_sec)
    if (r?.duration_sec != null && Number.isFinite(ds) && ds > 0) out.durationSec = ds
    const { data: g } = await db.from('gallery_items')
      .select('id, requires_screen_recording').eq('url', url).limit(1).maybeSingle()
    if (g) {
      out.requiresScreenRecording = g.requires_screen_recording === true
      const { data: d } = await db.from('corpus_deep_reads').select('status').eq('gallery_item_id', g.id).limit(1).maybeSingle()
      if (typeof d?.status === 'string') out.deepRead = d.status
    }
  } catch (err) {
    console.warn(JSON.stringify({ event: 'reference_signals_unread', reason: err instanceof Error ? err.message : String(err) }))
  }
  return out
}
