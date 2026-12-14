// scan-questions: the questions after the scan, built from her own posts (owner, 10 Dec night: generic questions
// before the scan, realistic ones after it). Read-only: reads her voice and the knowledge the scan extracted with
// HER token (row-level security), writes nothing. Answers are saved by the same path as every onboarding answer
// (creator_knowledge, source 'asked', source_ref asked:<id>), which the writer reads on every script.
// Returns { questions: [] } when fewer than 2 safe questions can be built; the screen then keeps the bank three.
import { createClient } from 'jsr:@supabase/supabase-js@2.112.2'
import { scanQuestions, type ScanRow } from '../_shared/scanQuestions.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function gemini(apiKey: string, system: string, prompt: string, schema: unknown): Promise<string> {
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.8-flash'
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15000)
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, responseMimeType: 'application/json', responseSchema: schema, thinkingConfig: { thinkingBudget: 256 } },
      }),
    })
    if (!res.ok) throw new Error(`Gemini ${res.status}`)
    const data = await res.json()
    return (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('')
  } finally { clearTimeout(timer) }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return json({ error: 'Not authenticated' }, 401)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'Invalid JSON body', field: 'body' }, 400) }
  const voiceId = typeof body.voice_id === 'string' && UUID_RE.test(body.voice_id) ? body.voice_id : null
  const apiKey = Deno.env.get('GEMINI_API_KEY')
  if (!apiKey) return json({ questions: [], reason: 'no_model' })
  const t0 = Date.now()
  try {
    let voice = sb.from('brand_voices').select('id, profile').eq('owner_id', user.id)
    voice = voiceId ? voice.eq('id', voiceId) : voice.order('created_at', { ascending: false })
    const { data: v } = await voice.limit(1).maybeSingle()
    const profile = ((v as { profile?: Record<string, unknown> } | null)?.profile ?? {}) as Record<string, unknown>
    const niche = String(profile.sub_niche ?? profile.niche ?? '').trim() || null
    let rows = sb.from('creator_knowledge').select('id, kind, text, source, times_seen').eq('owner_id', user.id)
      .neq('source', 'asked').in('kind', ['experience', 'example', 'claim', 'fact', 'opinion', 'framework'])
      .is('superseded_at', null).not('sensitive', 'is', true)
    if (v && (v as { id?: string }).id) rows = rows.eq('voice_id', (v as { id: string }).id)
    const { data: kn } = await rows.order('times_seen', { ascending: false }).limit(60)
    // Never re-ask: her answered or skipped onboarding questions.
    const { data: put } = await sb.from('creator_questions_put').select('question_id').eq('owner_id', user.id).in('outcome', ['answered', 'skipped'])
    const r = await scanQuestions((kn ?? []) as ScanRow[], { niche }, (s, p, schema) => gemini(apiKey, s, p, schema), {
      alreadyAsked: ((put ?? []) as Array<{ question_id: string }>).map((x) => x.question_id),
    })
    console.log(JSON.stringify({ event: 'scan_questions', rows: (kn ?? []).length, ...r.log, shown: r.questions.length, ms: Date.now() - t0, niche: !!niche }))
    return json({ questions: r.questions })
  } catch (e) {
    console.log(JSON.stringify({ event: 'scan_questions', failed: true, why: String((e as Error)?.message ?? e).slice(0, 80) }))
    return json({ questions: [], reason: 'failed' })
  }
})
