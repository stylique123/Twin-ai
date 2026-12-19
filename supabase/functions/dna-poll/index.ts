// Supabase Edge Function: dna-poll
// Advances a build_dna job. The frontend calls this on an interval while a brand
// voice is "building". It is idempotent: it checks the Apify run, and the first
// time the scrape has SUCCEEDED it synthesizes the voice profile (Gemini) and
// flips the brand voice to "ready". Returns the current status either way.
//
// This is the serverless stand-in for the worker loop — no separate host needed
// for the text-only DNA build. (Video transcription stays a worker enhancement.)
//
// Deploy:  supabase functions deploy dna-poll

import { createClient } from 'jsr:@supabase/supabase-js@2.112.2'
import {
  cors,
  extractPosts,
  computeStats,
  extractImageUrls,
  extractProfileBio,
  extractVideoUrls,
  isPrivateProfile,
  json,
  pollApifyRun,
  postsOwnedBy,
  synthesizeVoice,
  type InlineImage,
  type Platform,
} from '../_shared/dna.ts'
import { serviceKeyFrom } from '../_shared/serviceKey.ts'

const MAX_ATTEMPTS = Number(Deno.env.get('DNA_MAX_POLLS') ?? '60')

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'

// Instagram/Facebook image CDNs sign their URLs to the IP that scraped them, so a
// direct fetch from THIS server IP gets a 403 — that's why IG palettes came back
// empty. Apify's residential proxy is the same egress that already reached IG to do
// the scrape, so re-fetching the thumbnail THROUGH it gets an IP the CDN accepts.
const IG_CDN = /(cdninstagram|fbcdn|scontent)/i

// A proxied HTTP client bound to the Apify residential proxy, or null when the proxy
// isn't configured (APIFY_PROXY_PASSWORD unset) or the edge runtime lacks
// Deno.createHttpClient. Callers fall back to a direct fetch / the honest empty path.
function apifyProxyClient(): { fetch: typeof fetch } | null {
  const pw = Deno.env.get('APIFY_PROXY_PASSWORD')
  // deno-lint-ignore no-explicit-any
  const create = (Deno as any).createHttpClient
  if (!pw || typeof create !== 'function') return null
  try {
    const client = create({
      proxy: { url: 'http://proxy.apify.com:8000', basicAuth: { username: 'groups-RESIDENTIAL', password: pw } },
    })
    // deno-lint-ignore no-explicit-any
    return { fetch: ((url: string, init?: RequestInit) => fetch(url, { ...(init ?? {}), client } as any)) as typeof fetch }
  } catch {
    return null
  }
}

// Download one thumbnail → base64 InlineImage, or null on any failure. `doFetch`
// lets the caller supply either a plain or proxied fetch.
async function fetchOneImage(url: string, doFetch: typeof fetch): Promise<InlineImage | null> {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 6000)
    const res = await doFetch(url, { signal: ctrl.signal, headers: { 'User-Agent': UA } })
    clearTimeout(t)
    if (!res.ok) return null
    const mimeType = res.headers.get('content-type') || 'image/jpeg'
    if (!mimeType.startsWith('image/')) return null
    const buf = new Uint8Array(await res.arrayBuffer())
    if (!buf.byteLength || buf.byteLength > 3_000_000) return null // thumbnails are small; skip huge originals
    let bin = ''
    for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i])
    return { mimeType, data: btoa(bin) }
  } catch {
    return null // never let a bad thumbnail fail the whole synthesis
  }
}

// Best-effort: fetch a few post thumbnails so the synth can read the real palette
// from the imagery (Gemini vision). Direct fetch first; for IG/FB CDN URLs that a
// server IP can't read, retry THROUGH the Apify residential proxy (same egress that
// scraped the account). Anything still unreadable is simply skipped — the caller
// then records the palette as "not captured" and prompts the creator in Settings.
async function fetchInlineImages(urls: string[], max = 4): Promise<InlineImage[]> {
  const out: InlineImage[] = []
  const proxy = apifyProxyClient()
  for (const url of urls.slice(0, max)) {
    let img = await fetchOneImage(url, fetch)
    // Retry via the residential proxy for the IG/FB CDNs that block direct server fetches.
    if (!img && proxy && IG_CDN.test(url)) img = await fetchOneImage(url, proxy.fetch)
    if (img) out.push(img)
  }
  return out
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

  // Bound client polling: each call hits the Apify status API and, on the ready
  // flip, a Gemini synthesis. Keep a tight loop from hammering the providers.
  const { data: allowed } = await admin.rpc('check_rate_limit', {
    p_user: user.id,
    p_action: 'dna_poll',
    p_max: 60,
    p_window_secs: 60,
  })
  if (allowed === false) {
    return json({ error: 'Polling too fast. Slow down and try again shortly.' }, 429)
  }

  let body: { brand_voice_id?: string; retry?: boolean }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  const voiceId = (body.brand_voice_id ?? '').trim()
  if (!voiceId) return json({ error: 'brand_voice_id is required' }, 400)

  // Load the voice (ownership enforced). Select only the columns we use — `select('*')`
  // pulled every column incl. the large profile JSON on every poll.
  const { data: voice } = await admin
    .from('brand_voices')
    .select('status, handle, platform, error, profile, brand_kit')
    .eq('id', voiceId)
    .eq('owner_id', user.id)
    .single()
  if (!voice) return json({ error: 'Brand voice not found' }, 404)

  // RETRY (19 Dec): the creator pressed "try again" on a failed or half-finished
  // scan. Queue one fresh scrape_dna for THIS voice (ownership already checked
  // above), at most 3 an hour, never while one is still open.
  if (body.retry === true) {
    const { data: ok } = await admin.rpc('check_rate_limit', {
      p_user: user.id, p_action: 'dna_retry', p_max: 3, p_window_secs: 3600,
    })
    if (ok === false) return json({ error: 'Too many retries. Try again in a little while.' }, 429)
    const { data: open } = await admin
      .from('jobs').select('id').eq('owner_id', user.id)
      .in('type', ['build_dna', 'scrape_dna']).in('status', ['queued', 'running'])
      .contains('payload', { brand_voice_id: voiceId }).limit(1).maybeSingle()
    if (!open) {
      await admin.from('brand_voices').update({ status: 'building', error: null }).eq('id', voiceId).eq('status', 'failed')
      await admin.from('jobs').insert({
        owner_id: user.id, type: 'scrape_dna', status: 'queued', max_attempts: 3,
        payload: { brand_voice_id: voiceId, handle: voice.handle, platform: voice.platform, owner_id: user.id, reason: 'user_retry' },
      })
    }
    return json({ status: voice.status === 'failed' ? 'building' : voice.status, retried: !open })
  }

  // Already settled — nothing to advance.
  if (voice.status === 'ready') {
    // ⚠️ READY IS NOT "THE LAST SCAN WORKED" (19 Dec). 33 of 33 scans since 15 Dec
    // settled `done` with ok:false while the voice stayed ready on kept material,
    // and nothing told the creator. Say it, with the classified cause, so the
    // screen can show "your last scan didn't finish" and offer a retry.
    const { data: lastScan } = await admin
      .from('jobs')
      .select('result')
      .in('type', ['build_dna', 'scrape_dna'])
      .eq('owner_id', user.id)
      .contains('payload', { brand_voice_id: voiceId })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const r = lastScan?.result as { ok?: unknown; scan_cause?: unknown } | null
    if (r && r.ok === false) {
      return json({
        status: 'ready', profile: voice.profile,
        scan_notice: { kind: 'last_scan_failed', ...(typeof r.scan_cause === 'string' ? { cause: r.scan_cause } : {}) },
      })
    }
    return json({ status: 'ready', profile: voice.profile })
  }
  if (voice.status === 'failed') {
    // Self-heal legacy drift: a voice that carries a fully-built profile but was
    // stamped 'failed' by an earlier failed refresh is actually usable — repair it
    // so the creator can remix instead of being told to re-import DNA they have.
    const vpf = voice.profile as { niche?: unknown; tone?: unknown; summary?: unknown } | null
    if (vpf && (vpf.niche || vpf.tone || vpf.summary)) {
      await admin.from('brand_voices').update({ status: 'ready', error: null }).eq('id', voiceId)
      return json({ status: 'ready', profile: voice.profile })
    }
    // ⚠️ THE CAUSE WAS NEVER SENT. The worker records a classified
    // `scan_cause` on the job result, but this returned only `error`, so the
    // screen's `readScanFailure` fell back to UNKNOWN ("we are not sure why
    // yet") for every failure — including a 2026-10-26 YouTube scan whose read
    // succeeded and whose voice synthesis hit a Gemini quota. A code only; the
    // screen owns the wording and coerces anything unrecognised to UNKNOWN.
    const { data: lastJob } = await admin
      .from('jobs')
      .select('result')
      .in('type', ['build_dna', 'scrape_dna'])
      .eq('owner_id', user.id)
      .contains('payload', { brand_voice_id: voiceId })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const cause = (lastJob?.result as { scan_cause?: unknown } | null)?.scan_cause
    return json({ status: 'failed', error: voice.error, ...(typeof cause === 'string' ? { cause } : {}) })
  }

  // One lookup for whichever DNA job exists: Apify `build_dna` (Instagram/YouTube)
  // or worker `scrape_dna` (TikTok). Avoids a second round-trip on the TikTok path.
  const { data: job } = await admin
    .from('jobs')
    .select('id, type, attempts, payload')
    .in('type', ['build_dna', 'scrape_dna'])
    .eq('owner_id', user.id)
    .contains('payload', { brand_voice_id: voiceId })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  // A voice is USABLE the moment it has real profile content — niche/tone/summary.
  // If a *refresh* of an already-built voice fails, we must NOT downgrade it to
  // 'failed' (that's what broke remixing while the DNA still showed in Settings).
  // Keep the existing voice ready; the refresh simply didn't add anything.
  const vp0 = voice.profile as { niche?: unknown; tone?: unknown; summary?: unknown } | null
  const hasUsableProfile = !!(vp0 && (vp0.niche || vp0.tone || vp0.summary))

  if (!job) {
    if (hasUsableProfile) {
      await admin.from('brand_voices').update({ status: 'ready', error: null }).eq('id', voiceId)
      return json({ status: 'ready', profile: voice.profile }, 200)
    }
    await admin.from('brand_voices').update({ status: 'failed', error: 'Lost the scan job.' }).eq('id', voiceId)
    return json({ status: 'failed', error: 'Lost the scan job.' }, 200)
  }

  // Worker-built DNA (TikTok via yt-dlp) has no Apify run to poll — the worker
  // updates the row directly (ready/failed), which the early returns above report.
  if (job.type === 'scrape_dna') return json({ status: 'building' })

  const fail = async (msg: string) => {
    await admin.from('jobs').update({ status: 'failed', error: msg }).eq('id', job.id)
    // Preserve a previously-built voice: a failed refresh keeps the good profile
    // ready rather than bricking the creator's ability to remix.
    if (hasUsableProfile) {
      await admin.from('brand_voices').update({ status: 'ready', error: null }).eq('id', voiceId)
      return json({ status: 'ready', profile: voice.profile })
    }
    await admin.from('brand_voices').update({ status: 'failed', error: msg }).eq('id', voiceId)
    return json({ status: 'failed', error: msg })
  }

  if (job.attempts >= MAX_ATTEMPTS) {
    return await fail('Scan took too long. Head back and try again — a public account with recent posts reads fastest.')
  }

  try {
    const { status, items } = await pollApifyRun(job.payload.apify_run_id as string)
    await admin.from('jobs').update({ attempts: job.attempts + 1 }).eq('id', job.id)

    if (status === 'RUNNING') return json({ status: 'building' })
    // A transient Apify hiccup (FAILED/TIMED-OUT/ABORTED) shouldn't kill the scan — keep
    // polling (attempts is bumped above); the MAX_ATTEMPTS guard ends it if it never recovers.
    if (status !== 'SUCCEEDED') return json({ status: 'building' })

    // Scrape done. A PRIVATE account can't be read; the actor returns OTHER
    // profiles' posts (Instagram) or none — refuse rather than build a voice from
    // content that isn't theirs. IG stamps `private`, TikTok `authorMeta.privateAccount`.
    const allItems = items ?? []
    if (isPrivateProfile(allItems)) {
      return await fail(
        `@${voice.handle} is private, so we can't read its posts — and we won't build a voice from ` +
          `anyone else's. Make it public for a moment, or pick a public account to build from.`,
      )
    }
    // Backstop on every platform: only ever synthesize from posts the requested
    // handle actually OWNS, so related/tagged profiles can never leak into the voice.
    const ownItems = postsOwnedBy(allItems, voice.handle)

    // If nothing readable remains, the account is private, empty, or mistyped. Do
    // NOT fabricate a voice from nothing — fail honestly instead.
    const posts = extractPosts(ownItems)
    if (posts.length === 0) {
      return await fail(
        `We couldn't read any public posts from @${voice.handle}. If that account is private or empty, ` +
          `make it public for a moment or try a different public account — ` +
          `we won't guess a voice we can't actually see.`,
      )
    }
    const bio = extractProfileBio(ownItems)

    // Atomically claim the synthesis so two concurrent polls (interval + a manual
    // refresh) can't both pay for a Gemini call: only the poll that flips the job
    // running->synthesizing proceeds; the other reports building. A stuck claim
    // self-heals via the MAX_ATTEMPTS check above.
    const { data: claim } = await admin
      .from('jobs')
      .update({ status: 'synthesizing' })
      .eq('id', job.id)
      .eq('status', 'running')
      .select('id')
      .maybeSingle()
    if (!claim) return json({ status: 'building' })

    // Read the real brand palette from the creator's actual post imagery (Gemini
    // vision) instead of guessing from captions. Best-effort — skipped images just
    // fall back to caption-only color inference.
    const inlineImages = await fetchInlineImages(extractImageUrls(ownItems, 4))
    const profile = await synthesizeVoice(voice.handle, voice.platform as Platform, posts, bio, inlineImages)
    const stats = computeStats(ownItems, posts)

    // Auto-fill the brand palette from the colors read off the imagery — but NEVER
    // clobber a palette the creator hand-picked ('manual'). A previously auto-learned
    // palette (or a legacy one with no source) IS refreshed, so re-scanning fixes an
    // earlier wrong guess. Only valid #RRGGBB values are kept.
    const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : undefined)
    const bc = (profile as { brand_colors?: { primary?: unknown; secondary?: unknown; highlight?: unknown } } | null)?.brand_colors
    const inferred = bc ? Object.fromEntries(Object.entries({ primary: hex(bc.primary), secondary: hex(bc.secondary), highlight: hex(bc.highlight) }).filter(([, v]) => v)) : {}
    const existingKit = (voice.brand_kit as { palette?: Record<string, string>; palette_source?: string } | null) ?? null
    const hadPalette = !!(existingKit?.palette && Object.values(existingKit.palette).some((v) => typeof v === 'string' && v))
    // Honest palette write:
    //  • manual → never touch (the creator's hand-picked colors are sacred)
    //  • read real colors this scan → store them as 'auto'
    //  • read nothing AND had nothing before → flag 'pending' so Settings can say
    //    "we couldn't read your colors — set them here" (never fabricate a default)
    //  • read nothing but already had colors → leave the prior palette alone
    let brandKitPatch: { brand_kit?: Record<string, unknown> } = {}
    if (existingKit?.palette_source !== 'manual') {
      if (Object.keys(inferred).length) {
        brandKitPatch = { brand_kit: { ...existingKit, palette: inferred, palette_source: 'auto' } }
      } else if (!hadPalette) {
        brandKitPatch = { brand_kit: { ...existingKit, palette_source: 'pending' } }
      }
    }

    await admin
      .from('brand_voices')
      .update({ status: 'ready', profile, stats, error: null, ...brandKitPatch })
      .eq('id', voiceId)
    await admin
      .from('jobs')
      .update({ status: 'done', result: { posts_used: posts.length } })
      .eq('id', job.id)

    // Cache this synthesis so other users scanning the same handle skip the paid
    // scrape + synth. Written to the service-role `dna_cache` (never the
    // user-writable brand_voices.profile). Best-effort — never block the response.
    await admin
      .from('dna_cache')
      .upsert(
        { handle: voice.handle, platform: voice.platform, profile, created_at: new Date().toISOString() },
        { onConflict: 'handle,platform' },
      )

    // Data layer: a voice was built (activation funnel).
    await admin
      .from('analytics_events')
      .insert({ user_id: user.id, event: 'voice_built', time_saved_minutes: 15, props: { brand_voice_id: voiceId, platform: voice.platform } })
      .then(() => {}, () => {})

    // The caption voice is live now. Enqueue an audio upgrade: the worker
    // transcribes the creator's top videos and re-synthesizes from their actual
    // SPOKEN voice. Best-effort — if no worker is running, the caption voice
    // stays usable and this job simply waits.
    try {
      const urls = extractVideoUrls(ownItems, 5)
      if (urls.length) {
        await admin.from('jobs').insert({
          owner_id: user.id,
          type: 'build_voice',
          status: 'queued',
          // best-effort upgrade — NEVER retry: each retry re-runs up to 5 paid Apify
          // transcript calls, so a default 5 attempts could mean 25 paid calls (#10).
          max_attempts: 1,
          // Captions ride along so the worker can mine what the whole channel is
          // ABOUT, not only the five videos it can afford to transcribe. Free:
          // these were already scraped for the DNA synthesis above.
          payload: { brand_voice_id: voiceId, handle: voice.handle, platform: voice.platform, urls,
            captions: ownItems.map((it: Record<string, unknown>) =>
              String(it.text ?? it.caption ?? it.title ?? '')).filter((t: string) => t.trim() !== '').slice(0, 120) },
        })
      }
    } catch (e) {
      console.error('dna-poll: could not enqueue build_voice', e)
    }

    return json({ status: 'ready', profile })
  } catch (err) {
    console.error('dna-poll error:', err)
    // Reset the job status back to 'running' so that a subsequent poll can retry the synthesis.
    // This protects against transient Gemini API overloads or Deno edge network timeouts.
    try {
      await admin.from('jobs').update({ status: 'running' }).eq('id', job.id)
    } catch (dbErr) {
      console.error('Failed to reset job status to running:', dbErr)
    }
    // Return building so the frontend keeps polling and retrying instead of showing a hard failure.
    return json({ status: 'building' })
  }
})
