// CORE LOOP on the throwaway backend (full-loop-check). A REAL (non-test)
// creator: questions -> answer saved -> pick a direction -> write.
// Checks: questions and directions are free, the write charges exactly once,
// an answered question lands in creator_knowledge, a script comes back.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (all the
// local stack's own values, printed by `supabase status`; never real keys).
import { URL_, ANON, admin, check, chk, seedCreator as seed, signIn, credits, finish } from './lib.mjs'

async function call(token, body) {
  const t0 = Date.now()
  const res = await fetch(`${URL_}/functions/v1/generate-blueprint`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(240_000),
  })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch {}
  console.log(`    -> ${body.mode ?? 'write'} ${res.status} in ${Date.now() - t0} ms`)
  return { status: res.status, json, text }
}
const spends = async (owner) => chk('credit_events', await admin.from('credit_events').select('id, delta, reason').eq('user_id', owner)).filter((e) => Number(e.delta) < 0)

async function main() {
  console.log('== core loop: seed a real (non-test) creator')
  const s = await seed()
  const token = await signIn(s.email)
  const c0 = await credits(s.owner)
  check('creator starts with 50 credits', c0 === 50, c0)

  // The owner's flow (10 Dec): Questions -> Pick a direction -> Write.
  // Steps 1 and 2 are free; only the write is charged.
  const base = { selected_product_id: s.product.id, goal: 'sell', door: 'product', reference_note: s.product.name, idempotency_key: `loop-${s.owner}` }
  const answerAll = (qs) => {
    const answers = {}
    for (const q of qs) {
      if (q.field === 'selected_product') continue
      answers[q.field] = s.fx.answers?.story ?? 'A customer once brought back a bag because it smelled like toast.'
    }
    base.readiness_answers = { ...(base.readiness_answers ?? {}), ...answers }
  }
  const pending = (r) => Array.isArray(r.json?.questions) && r.json.questions.length > 0 &&
    (r.json?.flow_step === 'questions' || ['READINESS_INCOMPLETE', 'NEEDS_STORY'].includes(r.json?.code))

  console.log('== step 1: questions (free)')
  let asked = 0
  let r = await call(token, { ...base, flow_step: 'questions' })
  for (let round = 0; round < 4 && pending(r); round++) {
    asked += r.json.questions.length
    check(`questions round ${round + 1} is free`, (await credits(s.owner)) === c0)
    answerAll(r.json.questions)
    r = await call(token, { ...base, flow_step: 'questions' })
  }
  check('questions step ends with nothing left to ask', r.status === 200 && !pending(r), `${r.status} ${r.text.slice(0, 200)}`)
  check('at most 3 questions asked', asked <= 3, asked)

  console.log('== step 2: pick a direction (free)')
  const d = await call(token, { ...base, flow_step: 'directions' })
  const dirs = Array.isArray(d.json?.directions) ? d.json.directions : []
  check('directions come back', d.status === 200 && dirs.length > 0, `${d.status} ${d.text.slice(0, 200)}`)
  check('directions are free', (await credits(s.owner)) === c0)

  console.log('== step 3: write (charged once)')
  const body = { ...base }
  if (dirs[0]) body.angle = { kind: dirs[0].kind, gist: dirs[0].gist, offered: dirs.map((x) => x.kind) }
  else body.angle = 'twin_pick'
  r = await call(token, body)
  for (let round = 0; round < 3 && pending(r); round++) {
    asked += r.json.questions.length
    check(`late question round ${round + 1} is free`, (await credits(s.owner)) === c0)
    answerAll(r.json.questions); body.readiness_answers = base.readiness_answers
    r = await call(token, body)
  }
  console.log(`    questions asked: ${asked}`)
  const bp = r.json?.blueprint
  check('write returns a script', r.status === 200 && !!(r.json?.id) && !!bp, `${r.status} ${r.text.slice(0, 300)}`)
  // The real writer must have written it. When the model is down the edge
  // delivers a plan-built fallback (and charges for it), which would pass every
  // check above: a green core loop has to mean the writer actually ran.
  const degraded = chk('ops_events', await admin.from('ops_events').select('detail').eq('user_id', s.owner).eq('kind', 'writer_degraded'))
  check('the real writer wrote it (no writer_degraded fallback)', degraded.length === 0, JSON.stringify(degraded[0]?.detail ?? {}))
  const c1 = await credits(s.owner)
  const sp = await spends(s.owner)
  check('the write charged exactly once', sp.length === 1, JSON.stringify(sp))
  check('the balance moved by exactly that charge', c0 - c1 === -Number(sp[0]?.delta ?? NaN) && c1 < c0, `${c0} -> ${c1}, events ${JSON.stringify(sp)}`)
  if (asked > 0) {
    const saved = chk('saved answers', await admin.from('creator_knowledge').select('id').eq('owner_id', s.owner).neq('source', 'asked'))
    const all = chk('all knowledge', await admin.from('creator_knowledge').select('id').eq('owner_id', s.owner))
    check('an answered question was saved to her knowledge', all.length > s.fx.stories.length || saved.length > 0, `knowledge rows ${all.length}`)
  }

  console.log('== replay is not charged twice')
  const again = await call(token, body)
  check('replay returns the same script', again.status === 200 && again.json?.id === r.json?.id, `${again.status}`)
  check('replay did not charge', (await credits(s.owner)) === c1)

  finish('CORE LOOP')
}
main().catch((e) => { console.error(e); process.exit(1) })
