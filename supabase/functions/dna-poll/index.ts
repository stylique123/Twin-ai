// Supabase Edge Function: dna-poll
// Reports a brand voice scan's state while the screen shows "building". The
// worker's scrape_dna job does the scan for every platform and flips the
// brand_voices row; this only reads it. (The old Apify-in-edge build_dna path,
// which this function used to advance, was removed 13 Dec, deep audit N18.)
//
// Deploy:  supabase functions deploy dna-poll
import { createClient } from 'jsr:@supabase/supabase-js@2.112.2'
import { cors, json } from '../_shared/dna.ts'
import { serviceKeyFrom } from '../_shared/serviceKey.ts'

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

  let body: { brand_voice_id?: string }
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

  // Already settled — nothing to advance.
  if (voice.status === 'ready') return json({ status: 'ready', profile: voice.profile })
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
      .eq('type', 'scrape_dna')
      .eq('owner_id', user.id)
      .contains('payload', { brand_voice_id: voiceId })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const cause = (lastJob?.result as { scan_cause?: unknown } | null)?.scan_cause
    return json({ status: 'failed', error: voice.error, ...(typeof cause === 'string' ? { cause } : {}) })
  }

  // The scan job for this voice (the worker's scrape_dna, every platform).
  const { data: job } = await admin
    .from('jobs')
    .select('id, type, attempts, payload')
    .eq('type', 'scrape_dna')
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

  // The worker's scrape_dna job builds the voice and flips the row (ready/failed),
  // which the early returns above report. Nothing is advanced here.
  return json({ status: 'building' })
})
