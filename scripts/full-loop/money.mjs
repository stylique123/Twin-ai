// MONEY on the throwaway backend (full-loop-check), suite 4. Run against a
// functions serve whose Gemini key is deliberately INVALID (no model call can
// succeed, so this suite spends nothing on Gemini) and with test-only Stripe
// values: STRIPE_WEBHOOK_SECRET=$FL_STRIPE_SECRET, STRIPE_PRICE_PROFESSIONAL=$FL_STRIPE_PRICE.
//   Writer down: the edge hands over NO script (503) and refunds in full.
//   Billing: a Stripe test-signed webhook grants the plan's credits once; the
//     same event again grants nothing; a bad or stale signature grants nothing;
//     a price that matches no plan grants nothing.
import { createHmac, randomUUID } from 'node:crypto'
import { admin, check, chk, seedCreator, signIn, fn, credits, creditEvents, count, finish } from './lib.mjs'

const SECRET = process.env.FL_STRIPE_SECRET
const PRICE = process.env.FL_STRIPE_PRICE
if (!SECRET || !PRICE) throw new Error('FL_STRIPE_SECRET / FL_STRIPE_PRICE missing')
const PRO_CREDITS = 180 // PLAN_CREDITS_PROFESSIONAL default in billing-webhook

async function writeWithWriterDown(s, token, tag) {
  const body = {
    selected_product_id: s.product.id, goal: 'sell', door: 'product', reference_note: s.product.name,
    idempotency_key: `${tag}-${s.owner}`, angle: 'twin_pick', readiness_answers: {},
  }
  let r = await fn('generate-blueprint', token, body)
  // Free questions may come first; answer them from her fixture, as the core loop does.
  for (let round = 0; round < 3 && r.status === 409 && Array.isArray(r.json?.questions) && r.json.questions.length; round++) {
    for (const q of r.json.questions) if (q.field !== 'selected_product') body.readiness_answers[q.field] = s.fx.answers?.story ?? 'A regular told me her beans tasted flat after a week.'
    r = await fn('generate-blueprint', token, body)
  }
  const ev = await creditEvents(s.owner)
  const spent = ev.filter((e) => Number(e.delta) < 0)
  const back = ev.filter((e) => Number(e.delta) > 0 && e.reason !== 'signup_allocation')
  console.log(`    final ${r.status} ${r.json?.code ?? ''}; events ${JSON.stringify(ev.map((e) => `${e.reason}:${e.delta}`))}`)
  return { r, spent, back }
}

async function writerDown() {
  console.log('== the writer model is down: no script, every credit back, loud record')
  const s = await seedCreator({ tag: 'writerdown' })
  const token = await signIn(s.email)
  const c0 = await credits(s.owner)
  const { r, spent, back } = await writeWithWriterDown(s, token, 'writerdown')
  check('no script is handed over (the edge says the writer is unavailable)', !(r.status === 200 && r.json?.blueprint) && r.status >= 500, `${r.status} ${r.json?.code ?? ''}`)
  check('the write reached the charge (a credit was reserved)', spent.length === 1, 'the request stopped before spend_credits')
  check('the reserved credits came back in one matching refund', back.length === 1 && Number(back[0].delta) === -Number(spent[0]?.delta), JSON.stringify(back))
  check('her balance is exactly where it started', (await credits(s.owner)) === c0, `${c0} -> ${await credits(s.owner)}`)
  check('no refund_failed alarm', chk('rf', await admin.from('ops_events').select('id').eq('user_id', s.owner).eq('kind', 'refund_failed')).length === 0)
}

function stripeEvent(owner, { price = PRICE, id = `evt_fl_${randomUUID().replace(/-/g, '')}` } = {}) {
  return JSON.stringify({
    id, type: 'checkout.session.completed',
    data: { object: { id: `cs_fl_${randomUUID().slice(0, 8)}`, client_reference_id: owner, subscription: `sub_fl_${owner.slice(0, 8)}`, items: { data: [{ price: { id: price } }] } } },
  })
}
const sign = (raw, t = Math.floor(Date.now() / 1000), secret = SECRET) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`
const hook = (raw, sig) => fn('billing-webhook', null, null, { raw, query: '?provider=stripe', headers: { 'Stripe-Signature': sig } })
const profile = async (owner) => chk('profile', await admin.from('profiles').select('credits, plan').eq('id', owner).single())

async function billing() {
  console.log('== billing: a test-signed Stripe payment adds credits once')
  const s = await seedCreator({ tag: 'billing', credits: 20 })
  const raw = stripeEvent(s.owner)
  const eventId = JSON.parse(raw).id

  const bad = await hook(raw, sign(raw, undefined, 'whsec_wrong'))
  check('a wrong signature is refused', bad.status === 401, `${bad.status}`)
  const stale = await hook(raw, sign(raw, Math.floor(Date.now() / 1000) - 3600))
  check('a signature older than 5 minutes is refused', stale.status === 401, `${stale.status}`)
  check('refused calls grant nothing and log nothing', (await profile(s.owner)).credits === 20 && (await count('billing_events', 'external_event_id', eventId)) === 0)

  const ok = await hook(raw, sign(raw))
  const p1 = await profile(s.owner)
  check('the paid event is accepted', ok.status === 200 && ok.json?.ok === true && ok.json?.plan === 'professional', `${ok.status} ${ok.text.slice(0, 200)}`)
  check(`credits are topped up to the plan's ${PRO_CREDITS}`, p1.credits === PRO_CREDITS && p1.plan === 'professional', p1)
  const sub = chk('subscription', await admin.from('subscriptions').select('status, plan, provider').eq('user_id', s.owner).maybeSingle())
  check('her subscription is active on stripe', sub?.status === 'active' && sub?.plan === 'professional' && sub?.provider === 'stripe', sub)
  const logged = chk('billing_events', await admin.from('billing_events').select('processed, error').eq('external_event_id', eventId))
  check('the event is logged once and marked processed', logged.length === 1 && logged[0].processed === true, logged)

  // She spends some, then Stripe delivers the same event again (a retry).
  chk('spend', await admin.from('profiles').update({ credits: PRO_CREDITS - 30 }).eq('id', s.owner))
  const replay = await hook(raw, sign(raw))
  check('a replay of the same event is acknowledged as a duplicate', replay.status === 200 && replay.json?.duplicate === true, `${replay.status} ${replay.text.slice(0, 200)}`)
  check('the replay adds nothing', (await profile(s.owner)).credits === PRO_CREDITS - 30)
  check('still one logged event', (await count('billing_events', 'external_event_id', eventId)) === 1)

  console.log('== billing: a price that is not one of our plans grants nothing')
  const t = await seedCreator({ tag: 'billing-unknown', credits: 20 })
  const odd = stripeEvent(t.owner, { price: 'price_not_ours' })
  const r = await hook(odd, sign(odd))
  const pt = await profile(t.owner)
  check('accepted but no grant', r.status === 200 && pt.credits === 20 && pt.plan !== 'professional', `${r.status} ${JSON.stringify(pt)}`)
  const alarm = chk('ops_events', await admin.from('ops_events').select('severity').eq('user_id', t.owner).eq('kind', 'billing_plan_unverified'))
  check('and it raises a critical alarm', alarm.some((a) => a.severity === 'critical'), alarm)
}

async function topup() {
  console.log('== billing: a paid top-up pack adds credits once and never touches the plan')
  const s = await seedCreator({ tag: 'billing-topup', credits: 20 })
  const id = `evt_fl_${randomUUID().replace(/-/g, '')}`
  const raw = JSON.stringify({ id, type: 'checkout.session.completed', data: { object: { id: `cs_fl_${randomUUID().slice(0, 8)}`, payment_status: 'paid', client_reference_id: s.owner, metadata: { user_id: s.owner, sku: 'topup_10' } } } })
  const ok = await hook(raw, sign(raw))
  check('the top-up event is accepted', ok.status === 200 && ok.json?.topup === 'topup_10', `${ok.status} ${ok.text.slice(0, 200)}`)
  const p = await profile(s.owner)
  check('10 videos (100 credits) are added to what she had', p.credits === 120, p)
  check('her plan is unchanged', p.plan !== 'professional', p)
  check('no subscription row was created', chk('subscriptions', await admin.from('subscriptions').select('user_id').eq('user_id', s.owner)).length === 0)
  const replay = await hook(raw, sign(raw))
  check('a replay is a duplicate and adds nothing', replay.json?.duplicate === true && (await profile(s.owner)).credits === 120, `${replay.status}`)
  const unpaid = JSON.stringify({ id: `${id}b`, type: 'checkout.session.completed', data: { object: { id: 'cs_x', payment_status: 'unpaid', client_reference_id: s.owner, metadata: { user_id: s.owner, sku: 'topup_10' } } } })
  await hook(unpaid, sign(unpaid))
  check('an unpaid session adds nothing', (await profile(s.owner)).credits === 120)
}

async function main() {
  await billing()
  await topup()
  await writerDown()
  finish('MONEY')
}
main().catch((e) => { console.error(e); process.exit(1) })
