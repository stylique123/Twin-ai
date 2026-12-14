// Shared helpers for the full-loop suites (throwaway local stack only).
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY — the local
// stack's own values from `supabase status`; never real keys.
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { productKnowledge } from '../ops/seedFictionalPanel.mjs'

export const URL_ = process.env.SUPABASE_URL
export const ANON = process.env.SUPABASE_ANON_KEY
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!URL_ || !ANON || !SERVICE) throw new Error('missing local stack env')
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_)) throw new Error('full-loop suites run only against the local throwaway stack')

export const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } })

let failures = 0
export const check = (name, ok, detail) => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail ?? '')}`}`)
  if (!ok) failures++
}
export const chk = (label, r) => { if (r.error) throw new Error(`${label}: ${r.error.message}`); return r.data }
export const finish = (suite) => {
  console.log(`\n${suite}: ${failures === 0 ? 'PASSED' : `FAILED (${failures})`}`)
  process.exit(failures === 0 ? 0 : 1)
}

export const fixture = () => JSON.parse(readFileSync(new URL('../ops/fixtures/fictional-panel.json', import.meta.url), 'utf8')).creators[0]

/** A real (non-test) creator: confirmed brand, ready voice, her stories, one confirmed product. */
/** stories=false: no typed stories (e.g. before her scan lands). relationship: the product's tie to her. */
export async function seedCreator({ credits = 50, tag = 'loop', stories = true, relationship = null } = {}) {
  const fx = fixture()
  const email = `${tag}+${Date.now()}-${randomUUID().slice(0, 8)}@loop.invalid`
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, password: randomUUID() + randomUUID() })
  if (error) throw new Error(`createUser: ${error.message}`)
  const owner = data.user.id
  const now = Date.now(); const ts = new Date(now).toISOString()
  chk('profile', await admin.from('profiles').update({ display_name: fx.display_name, credits, onboarded: true }).eq('id', owner))
  const brand = chk('brand', await admin.from('brands').insert({ owner_id: owner, name: fx.brand.name, description: fx.brand.description, confirmed: true, forbidden_claims: fx.brand.forbidden_claims ?? [] }).select('id').single())
  const voice = chk('voice', await admin.from('brand_voices').insert({ owner_id: owner, handle: fx.handle, platform: 'tiktok', label: fx.brand.name, profile: fx.voice, status: 'ready', is_default: true, ownership: 'own' }).select('id').single())
  if (stories) chk('knowledge', await admin.from('creator_knowledge').insert(fx.stories.map((s) => ({
    owner_id: owner, voice_id: voice.id, brand_id: brand.id, kind: s.kind, text: s.text,
    basis: 'stated', source: 'asked', confidence: 1, times_seen: 1, sensitive: false, fact_scope: 'account',
    creator_confirmed_at: ts, privacy_checked_at: ts, last_observed_at: ts,
  }))))
  const p = fx.products[0]
  const prod = chk('product', await admin.from('product_entities').insert({
    owner_id: owner, voice_id: voice.id, brand_id: brand.id, name: p.name, type: p.type, relationship: relationship ?? p.relationship,
    offer: p.offer, source: 'user_answer', user_confirmed: true, personal_use: 'CONFIRMED', showability: p.type === 'PHYSICAL_PRODUCT' ? 'ALWAYS' : 'SOMETIMES',
    availability: 'in_stock', knowledge: productKnowledge(fx.key, p, now), knowledge_extracted_at: ts,
  }).select('id').single())
  return { owner, email, voiceId: voice.id, brandId: brand.id, product: { id: prod.id, name: p.name }, fx }
}

export async function signIn(email) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  if (error) throw new Error(`generateLink: ${error.message}`)
  const c = createClient(URL_, ANON, { auth: { persistSession: false } })
  const { data: s, error: e2 } = await c.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' })
  if (e2) throw new Error(`verifyOtp: ${e2.message}`)
  return s.session.access_token
}

/** POST an edge function. token=null sends the anon key only (no user). */
export async function fn(name, token, body, { headers = {}, raw = null, timeoutMs = 240_000, query = '' } = {}) {
  const t0 = Date.now()
  const res = await fetch(`${URL_}/functions/v1/${name}${query}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token ?? ANON}`, apikey: ANON, 'content-type': 'application/json', ...headers },
    body: raw ?? JSON.stringify(body ?? {}), signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch {}
  console.log(`    -> ${name}${body?.mode || body?.flow_step ? ` ${body.flow_step ?? body.mode}` : ''} ${res.status} in ${Date.now() - t0} ms`)
  return { status: res.status, json, text }
}

export const credits = async (owner) => chk('credits', await admin.from('profiles').select('credits').eq('id', owner).single()).credits
export const creditEvents = async (owner) => chk('credit_events', await admin.from('credit_events').select('id, delta, reason').eq('user_id', owner))
export const count = async (table, col, val) => {
  const r = await admin.from(table).select('id', { count: 'exact', head: true }).eq(col, val)
  if (r.error) throw new Error(`${table} count: ${r.error.message}`)
  return r.count
}
