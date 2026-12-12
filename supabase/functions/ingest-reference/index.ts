// Supabase Edge Function: ingest-reference
// Enqueues a worker `ingest` job for a reference URL (the worker downloads audio,
// transcribes it, and derives the real structure). Returns the job id; the
// frontend watches the job until done, then passes the resulting transcript_id
// to generate-blueprint so the blueprint is built from the REAL video.
//
// Deploy: supabase functions deploy ingest-reference

import { createClient } from 'jsr:@supabase/supabase-js@2.112.2'
import { serviceKeyFrom } from '../_shared/serviceKey.ts'
import { refuseReference } from '../_shared/referenceGate.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

// Mirror the worker's SSRF allow-list — reject early, before enqueuing.
const ALLOWED = ['tiktok.com', 'instagram.com', 'youtube.com', 'youtu.be']
function allowedUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:') return false
    const h = u.hostname.toLowerCase()
    return ALLOWED.some((d) => h === d || h.endsWith('.' + d))
  } catch {
    return false
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = serviceKeyFrom(Deno.env)
  const authHeader = req.headers.get('Authorization') ?? ''

  const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  })
  const admin = createClient(supabaseUrl, serviceKey)

  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return json({ error: 'Not authenticated' }, 401)

  let body: { url?: string; platform?: string }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  const url = (body.url ?? '').trim()
  if (!url || url.length > 2048) return json({ error: 'A valid reference URL is required.' }, 400)
  if (!allowedUrl(url)) {
    return json({ error: 'For now we can analyze TikTok, Instagram, and YouTube links.' }, 400)
  }
  // ⚠️ THE URL WINS, AND ASKING THE CALLER LOST 44 OF 51 ROWS. This read only
  // `body.platform`, and the client never sent one — so production stored a NULL
  // platform on 44 of 51 reference transcripts, 34 of which carry "youtube" in
  // the source URL, and the studio showed the creator a chip reading "unknown"
  // beside a youtube.com link.
  //
  // ⚖️ A DERIVABLE FACT MUST NOT BE A PARAMETER. Anything a caller can omit,
  // some caller will omit. Deriving it HERE also repairs every existing client
  // without shipping one, which asking nicely would not.
  //
  // ⚖️ AND THE URL BEATS A CONTRADICTING CLAIM. A caller sending `tiktok` for a
  // youtube.com link is wrong, and storing that would put a platform on a row
  // the link itself refutes. The claim is consulted only when the URL yields
  // nothing — which is how `other` survives for a link we cannot classify.
  //
  // Mirrors `resolveReferencePlatform` in packages/shared/src/referencePlatform.ts;
  // held identical by `referencePlatformParity.test.ts`, which executes both.
  const platform = (() => {
    const HOSTS: ReadonlyArray<readonly [string, string]> = [
      ['tiktok.com', 'tiktok'],
      ['instagram.com', 'instagram'],
      ['youtube.com', 'youtube'],
      ['youtu.be', 'youtube'],
    ]
    let host = ''
    try { host = new URL(url).hostname.toLowerCase() } catch { host = '' }
    for (const [domain, p] of HOSTS) {
      // Host-anchored, never a substring: `evil.com/?q=youtube.com` must not match.
      if (host === domain || host.endsWith('.' + domain)) return p
    }
    const claimed = String(body.platform ?? '').trim().toLowerCase()
    if (['tiktok', 'instagram', 'youtube', 'other'].includes(claimed)) return claimed
    // ⚖️ NULL, NOT 'other'. "We could not tell" and "the creator said it is
    // something else" are different facts; only the second is an answer.
    return null
  })()

  // CACHE: if this exact reference was already transcribed + structured recently,
  // clone it into the caller's own row (server-side) and return a job that's
  // already done — skipping yt-dlp/Apify + whisper + the structure Gemini call.
  // Must match the worker's urlKey() normalization.
  const urlKey = (() => {
    try {
      const u = new URL(url)
      const host = u.hostname.toLowerCase().replace(/^www\./, '')
      const v = u.searchParams.get('v')
      const path = u.pathname.replace(/\/+$/, '').toLowerCase()
      return host + path + (v ? `?v=${v.toLowerCase()}` : '')
    } catch {
      return url.toLowerCase().trim()
    }
  })()
  // ⚠️ THE REFERENCE GATE ON THE CACHE PATH (owner, 12 Dec). A cached read
  // skips the worker, where the gate runs, so the cached copy is checked here
  // first: over 90 s, not English, almost no talking, or a video the visual
  // pass / gallery already knows is not a talking head is refused with the
  // same reason the worker would give (script/referenceGate.ts). Nothing is
  // cloned and no job is made for a refused video.
  {
    const { data: src } = await admin.from('transcripts')
      .select('duration_sec, language, words')
      .eq('url_key', urlKey).not('structure', 'is', null)
      .gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    const { data: prof } = await admin.from('reference_content_profiles')
      .select('visual_profile, duration_sec').eq('url', url).not('visual_profile', 'is', null).limit(1).maybeSingle()
    const { data: gal } = await admin.from('gallery_items')
      .select('id, requires_screen_recording').eq('url', url).limit(1).maybeSingle()
    const { data: deep } = gal
      ? await admin.from('corpus_deep_reads').select('status').eq('gallery_item_id', gal.id).limit(1).maybeSingle()
      : { data: null }
    const dur = src?.duration_sec ?? (prof?.duration_sec != null ? Number(prof.duration_sec) : null)
    const pm = (prof?.visual_profile as { primaryMode?: { value?: unknown } } | null)?.primaryMode?.value
    const refused = refuseReference({
      durationSec: typeof dur === 'number' && Number.isFinite(dur) ? dur : null,
      language: src?.language ?? null,
      words: Array.isArray(src?.words) ? src.words.length : null,
      primaryMode: typeof pm === 'string' ? pm : null,
      requiresScreenRecording: gal ? gal.requires_screen_recording === true : null,
      deepRead: typeof deep?.status === 'string' ? deep.status : null,
    })
    if (refused) {
      console.log(JSON.stringify({ event: 'reference_refused', where: 'cache', reason: refused }))
      return json({ job_id: null, status: 'refused', refused, duration_sec: typeof dur === 'number' ? dur : null })
    }
  }

  const { data: cachedId } = await admin.rpc('clone_cached_transcript', { p_url_key: urlKey, p_owner: user.id })
  if (cachedId) {
    const { data: doneJob } = await admin
      .from('jobs')
      .insert({ owner_id: user.id, type: 'ingest', status: 'done', payload: { url, platform }, result: { transcript_id: cachedId, cached: true } })
      .select('id')
      .single()
    // ── THE CACHE HIT NEVER REACHED THE WORKER, SO IT NEVER ASKED FOR FRAMES ──
    //
    // ⚠️ MEASURED ON PRODUCTION 2026-09-14: of 134 `ingest` jobs, 40 took this
    // branch — inserted `done` here and never claimed by the worker at all. The
    // frames enqueue added to `handleTranscribe` therefore covers 85 of 125
    // completed pastes and MISSES 30% of them, silently. A reference a second
    // creator pastes is not a lesser reference; it is the one two people chose.
    //
    // ⚖️ ENQUEUED HERE RATHER THAN MADE THE WORKER'S PROBLEM, because the
    // shortcut is the whole point of this branch: routing it through the worker
    // to ask one question would give back the yt-dlp, whisper and Gemini spend
    // this branch exists to skip.
    //
    // ⚖️ AND A LEGACY CACHE HIT WILL CORRECTLY REFUSE, not silently half-run.
    // `framesOnly` reads `reference_transcripts` (raw url); a transcript cloned
    // from a paste that predates that write has no such row, so the job records
    // `no_cached_transcript` and spends nothing. Every paste from now on writes
    // the cache first, so the refusal shrinks on its own rather than needing a
    // backfill nobody authorised.
    //
    // ⚖️ A DUPLICATE ENQUEUE COSTS A ROW, NOT A DOWNLOAD.
    // `shouldSkipAlreadyAssessed` already returns early once a `visual_profile`
    // is on the row, which is why no dedupe mirror belongs here.
    try {
      await admin.from('jobs').insert({
        owner_id: user.id,
        type: 'assess_reference',
        status: 'queued',
        // Never retry: a retry re-spends the video download for an enrichment
        // the creator is not blocked on.
        max_attempts: 1,
        // Exactly `true`, both: a truthy-but-not-true value enables neither the
        // spend nor the cache-miss refusal.
        payload: { url, platform: platform ?? null, frames: true, framesOnly: true },
      })
    } catch (err) {
      // The transcript is already cloned and returned. An enrichment that could
      // not be queued must not turn a served cache hit into an error.
      console.warn('reference_frames_unqueued', { url, reason: err instanceof Error ? err.message : String(err) })
    }
    return json({ job_id: doneJob?.id ?? null, status: 'done', transcript_id: cachedId, cached: true })
  }

  // Transcription is real compute — rate-limit ingest per user.
  const { data: allowed } = await admin.rpc('check_rate_limit', {
    p_user: user.id,
    p_action: 'ingest',
    p_max: 20,
    p_window_secs: 3600,
  })
  if (allowed === false) {
    return json({ error: "You've analyzed a lot of videos recently — give it a few minutes." }, 429)
  }

  const { data: job, error } = await admin
    .from('jobs')
    .insert({ owner_id: user.id, type: 'ingest', status: 'queued', payload: { url, platform } })
    .select('id')
    .single()
  if (error || !job) {
    console.error('ingest-reference: enqueue failed', error)
    return json({ error: 'Could not start analysis. Please try again.' }, 500)
  }

  return json({ job_id: job.id, status: 'queued' })
})
