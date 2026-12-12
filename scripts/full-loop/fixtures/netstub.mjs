// netstub: preload for the worker in full-loop-check. Usage:
//   node --import <abs>/scripts/full-loop/fixtures/netstub.mjs dist/index.js
// Wraps globalThis.fetch so the worker's jobs run end to end with NO live
// vendor call and NO spend:
//   api.apify.com                      -> recorded-shape datasets built from the
//                                         fictional-panel fixture creator
//   generativelanguage.googleapis.com  -> schema-shaped JSON (filled from the
//                                         creator's own fixture sentences)
//   127.0.0.1 / localhost              -> passed through (the throwaway stack)
//   anything else                      -> 404, and logged as "blocked"
// Every intercepted call is appended to $NETSTUB_LOG (jsonl) so the suite can
// count calls per vendor and fail if anything tried to leave the runner.
import { appendFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const FX = JSON.parse(readFileSync(new URL('../../ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')).creators[0]
const LOG = process.env.NETSTUB_LOG || '/tmp/netstub.jsonl'
const realFetch = globalThis.fetch.bind(globalThis)
const SENTENCES = FX.stories.map((s) => s.text)
const NICHE = (FX.voice && (FX.voice.niche || FX.voice.sub_niche)) || 'specialty coffee roasting'

const log = (o) => { try { appendFileSync(LOG, JSON.stringify({ t: Date.now(), ...o }) + '\n') } catch { /* never breaks a job */ } }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// ---------- Apify -------------------------------------------------------------
export const REELS = SENTENCES.map((text, i) => ({
  url: `https://www.instagram.com/reel/NETSTUB${String(i).padStart(3, '0')}/`,
  text,
}))
const ACTOR_IG_PROFILE = process.env.APIFY_INSTAGRAM_PROFILE_ACTOR || 'shu8hvrXbJbY3Eb9W'
const ACTOR_IG_TRANSCRIPT = process.env.APIFY_INSTAGRAM_ACTOR || 'S9A11NvceWaGorwwh'
const ACTOR_REDDIT = process.env.APIFY_REDDIT_ACTOR || 'trudax~reddit-scraper-lite'

function igProfile() {
  return REELS.map((r, i) => ({
    url: r.url, caption: `${r.text} #coffee #roasting`, likesCount: 900 - i * 50, videoPlayCount: 12000 - i * 900,
    type: 'Video', ownerUsername: FX.handle, ownerFullName: FX.display_name,
    timestamp: new Date(Date.now() - (i + 1) * 86_400_000).toISOString(),
  }))
}
function igTranscript(videoUrl) {
  const r = REELS.find((x) => x.url === videoUrl)
  if (!r) return [{ errMsg: 'netstub: unknown reel' }]
  const words = `${r.text} And that is exactly why I roast the way I do now.`
  return [{ text: words, duration: 24, segments: [{ start: 0, end: 12, text: r.text }, { start: 12, end: 24, text: 'And that is exactly why I roast the way I do now.' }] }]
}
function redditRows() {
  const rows = []
  const titles = [
    'Why do my coffee beans taste flat after a week?', 'Is light roast actually sour or am I brewing it wrong?',
    'Best way to store whole bean coffee at home', 'Started roasting with a popcorn popper, any tips?',
    'Does freezing coffee beans ruin them?', 'How long after roast date should I brew?',
  ]
  titles.forEach((title, i) => {
    rows.push({ dataType: 'post', id: `t3_ns${i}`, parsedId: `ns${i}`, title, body: `${title} I keep wasting money on bags that go stale.`, parsedCommunityName: 'Coffee', communityName: 'r/Coffee', upVotes: 400 - i * 30, numberOfComments: 40, url: `https://www.reddit.com/r/Coffee/comments/ns${i}/x/` })
    rows.push({ dataType: 'comment', id: `t1_c${i}`, postId: `ns${i}`, parentId: `t3_ns${i}`, body: 'Keep them in an airtight jar away from light, never the fridge.', upVotes: 50 })
  })
  return rows
}
let runSeq = 0
const runs = new Map()
async function apify(url, init) {
  const u = new URL(url)
  const body = init?.body ? JSON.parse(String(init.body)) : {}
  let m = u.pathname.match(/^\/v2\/acts\/([^/]+)\/(run-sync-get-dataset-items|runs)$/)
  const rowsFor = (actor) => {
    if (actor === ACTOR_IG_PROFILE) return igProfile()
    if (actor === ACTOR_IG_TRANSCRIPT) return igTranscript(body.videoUrl)
    if (actor === ACTOR_REDDIT) return redditRows()
    return null
  }
  if (m) {
    const rows = rowsFor(m[1])
    log({ vendor: 'apify', actor: m[1], mode: m[2], rows: rows ? rows.length : null })
    if (!rows) return json({ error: { type: 'netstub', message: `no fixture for actor ${m[1]}` } }, 404)
    if (m[2] === 'run-sync-get-dataset-items') return json(rows)
    const id = `nsrun${++runSeq}`; runs.set(id, rows)
    return json({ data: { id, status: 'SUCCEEDED', defaultDatasetId: id } }, 201)
  }
  if ((m = u.pathname.match(/^\/v2\/actor-runs\/([^/]+)(\/abort)?$/))) return json({ data: { id: m[1], status: 'SUCCEEDED', defaultDatasetId: m[1] } })
  if ((m = u.pathname.match(/^\/v2\/datasets\/([^/]+)\/items$/))) return json(runs.get(m[1]) ?? [])
  log({ vendor: 'apify', unmatched: u.pathname })
  return json({ error: { type: 'netstub', message: 'unmatched apify path' } }, 404)
}

// ---------- Gemini ------------------------------------------------------------
const HINTS = {
  basis: 'stated', times_seen: '2', confidence: '0.9', private: 'no', cost: '', consensus: '',
  subreddits: ['Coffee', 'roasting', 'espresso'], weight: 5, threads: 3,
  niche: NICHE, sub_niche: NICHE, language: 'en',
  primary: '#6B3E26', secondary: '#F2E3C6', highlight: '#FFD23F',
}
function sentencePicker(prompt) {
  const inPrompt = SENTENCES.filter((s) => prompt.includes(s.slice(0, 40)))
  const pool = inPrompt.length ? inPrompt : SENTENCES
  let i = 0
  return () => pool[i++ % pool.length]
}
function fake(schema, name, ctx) {
  if (!schema || typeof schema !== 'object') return ctx.next()
  if (name && name in HINTS) {
    const h = HINTS[name]
    const t = String(schema.type ?? '').toLowerCase()
    if (t === 'number' || t === 'integer') return Number(h) || 1
    if (t === 'array' && !Array.isArray(h)) return [h]
    return h
  }
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[(ctx.e++) % schema.enum.length]
  const t = String(schema.type ?? (schema.properties ? 'object' : 'string')).toLowerCase()
  if (t === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(schema.properties ?? {})) out[k] = fake(v, k, ctx)
    return out
  }
  if (t === 'array') return [0, 1, 2].map(() => fake(schema.items, name === 'items' ? null : null, ctx))
  if (t === 'number' || t === 'integer') return /score|rating/i.test(name ?? '') ? 7 : 1
  if (t === 'boolean') return /talking|filmable|ok|pass|grounded|supported|is_/i.test(name ?? '')
  if (/url|source_video/i.test(name ?? '')) return ctx.url ?? '1'
  if (/kind|type|category/i.test(name ?? '')) return 'experience'
  return ctx.next()
}
function gemini(url, init) {
  const u = new URL(url)
  const body = init?.body ? JSON.parse(String(init.body)) : {}
  const system = body?.systemInstruction?.parts?.[0]?.text ?? ''
  const prompt = (body?.contents?.[0]?.parts ?? []).map((p) => p.text ?? '').join('\n')
  const usageMetadata = { promptTokenCount: 10, candidatesTokenCount: 10, thoughtsTokenCount: 0 }
  if (u.pathname.endsWith(':embedContent')) {
    const h = createHash('sha256').update(JSON.stringify(body)).digest()
    log({ vendor: 'gemini', kind: 'embed' })
    return json({ embedding: { values: Array.from({ length: 768 }, (_, i) => (h[i % 32] - 128) / 128) } })
  }
  const kind = system.replace(/\s+/g, ' ').slice(0, 60)
  const schema = body?.generationConfig?.responseSchema
  let text
  if (body.tools) {
    text = '[]'
    log({ vendor: 'gemini', kind: 'grounded', system: kind })
  } else if (schema) {
    const ctx = { next: sentencePicker(prompt), e: 0, url: (prompt.match(/https:\/\/www\.instagram\.com\/reel\/[A-Z0-9]+\//) ?? [])[0] }
    text = JSON.stringify(fake(schema, null, ctx))
    log({ vendor: 'gemini', kind: 'json', system: kind })
  } else {
    text = JSON.stringify({ ok: true })
    log({ vendor: 'gemini', kind: 'free', system: kind })
  }
  return json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata })
}

globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  let host = ''
  try { host = new URL(url).hostname } catch { return realFetch(input, init) }
  if (host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === 'kong') return realFetch(input, init)
  if (host === 'api.apify.com') return apify(url, init)
  if (host === 'generativelanguage.googleapis.com') return gemini(url, init)
  log({ vendor: 'blocked', host })
  return new Response('netstub: external host blocked in full-loop-check', { status: 404 })
}
log({ vendor: 'netstub', event: 'loaded', pid: process.pid })
