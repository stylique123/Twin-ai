// Self-test for the single-arm panel blind pack. No network, no database.
import assert from 'node:assert/strict'
import { questionSource, questionCounts, buildBlindPack, buildMixedPack, batchesOf, answersUsed, craftDimensions, traceSummary, outcomeOf, buildTrace, lineOrigin, supportScore, fixtureItems, storedLayers } from './panelBlindPack.mjs'

let seed = 7
const rand = (n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (seed = (seed * 1103515245 + 12345) & 0xff); return b }
const row = (n, extra = {}) => ({ n, status: 200, code: null, generation_id: `g${n}`, script_text: `1. Line one for ${n}\n2. Line two`, hooks: ['h'], scenario: { group: 'panel', label: `panel-${n}`, creator: 'clay-kiln', body: { goal: 'sell', reference_note: `request ${n}` } }, ...extra })
const rows = [
  row(1), row(2), row(3),
  row(4, { status: 409, code: 'NEEDS_STORY', script_text: null }),
  row(5, { status: 500, script_text: null }),
  { n: 9, status: 200, script_text: 'x', scenario: { group: 'paired' } }, // not panel: ignored
]
const bps = { g1: { invention_gate: { after: { I: 2 } }, check_status: 'checked', panel_final_pass: { pressure: 1, filler: 1 } }, g2: { invention_gate: { before: { I: 0 } }, check_status: 'checked' }, g3: {} }
const p = buildBlindPack(rows, bps, (lines) => lines.length + 2, rand)

assert.equal(outcomeOf(rows[3]), 'asked')
assert.equal(p.report.rows, 5)
assert.equal(p.report.scripts, 3)
assert.equal(p.report.asked, 1)
assert.deepEqual(p.report.failures, [{ reason: 'http_500' }])
assert.equal(p.report.invented_lines, 2)
assert.equal(p.report.scripts_with_invented, 1)
assert.equal(p.report.invented_unknown, 1)
assert.equal(p.report.craft_prescore_mean, 4)
assert.deepEqual(p.report.final_pass, { pressure: 1, filler: 1 })
assert.equal(p.report.headline.requests, 5)
assert.equal(p.report.headline.asked, 1)
assert.match(p.report.headline.invented, /^1 of 3 scripts \(2 lines/)
// Blind: the creator slug is shown above each script (to check facts against
// her material); label, n and generation id are not. All of them are in the key.
assert.equal((p.blind.match(/\*\*Creator:\*\* clay-kiln · \*\*Goal:\*\* sell · \*\*Request:\*\* request \d/g) ?? []).length, 3)
assert.doesNotMatch(p.blind, /panel-\d|#\d|\bg\d\b/)
assert.ok(Object.keys(p.key).every((id) => /^S-[0-9A-F]{6}$/.test(id) && p.blind.includes(`## ${id}`)))
assert.equal(Object.keys(p.key).length, 3)
assert.ok(Object.values(p.key).every((k) => k.creator === 'clay-kiln' && /^panel-\d$/.test(k.label)))
// The report carries no ids that map back to the key.
assert.doesNotMatch(JSON.stringify(p.report), /S-[0-9A-F]{6}|g\d|clay-kiln/)
// Trace (read-only): where each shipped line came from, and what was handed.
assert.equal(lineOrigin('I sold 400 mugs.', null), 'no_draft')
assert.equal(lineOrigin('Hand-thrown and fired twice.', ['Hand-thrown and fired twice.']), 'first_draft')
assert.equal(lineOrigin('I pulled a hamstring sprinting for a bus.', ['Warm up first.', 'Then lift.']), 'added_later')
const tr = buildTrace([row(1)], { g1: { script: [{ line: 'Line one for 1' }, { line: 'A brand new line' }], writer_raw: { lines: [{ line: 'Line one for 1' }] }, writer_supply: { knowledge_ids: ['k1', 'k2'], product_fact_ids: ['p1'], answer_keys: [] }, word_budget: { action: 'lengthened', added: ['k9'] } } }, { g1: 'u1' }, { u1: { total: 9 } })
assert.equal(tr.length, 1)
assert.deepEqual(tr[0].lines.map((l) => l.origin), ['first_draft', 'added_later'])
assert.deepEqual(tr[0].handed, { knowledge: 2, product_facts: 1, answers: 0, note: false })
assert.equal(tr[0].stored.total, 9)
assert.equal(tr[0].word_budget.action, 'lengthened')
// Line-level support against the fixture: her own line scores 1, a new line low.
const coach = { stories: [{ text: 'I skipped warm-ups for a year and pulled a hamstring sprinting for a bus.' }], answers: {}, products: [] }
assert.equal(supportScore('I skipped warm-ups for a year and pulled a hamstring sprinting for a bus.', fixtureItems(coach)), 1)
assert.ok(supportScore('Two of them simply swapped digits and fabricated totals.', fixtureItems(coach)) < 0.3)
assert.equal(supportScore('Hi.', []), null)
const tr2 = buildTrace([row(1)], { g1: { script: [{ line: 'I skipped warm-ups for a year.' }] } }, {}, {}, { 'clay-kiln': coach })
assert.equal(typeof tr2[0].lines[0].support, 'number')
// Layers: handed (from the facts-only record) next to stored.
assert.deepEqual(storedLayers([{ kind: 'experience' }, { kind: 'opinion' }, { kind: 'fact', basis: 'inferred' }, { kind: 'fact', sensitive: true }], [{ knowledge: [{}, {}] }], { sample_hooks: ['a', 'b'], niche: 'x' }), { fact: 3, style: 2, background: 3 })
const tr3 = buildTrace([row(1)], { g1: { facts_only: { layers_handed: { fact: 9, style: 3, background: 4 } } } }, { g1: 'u1' }, { u1: { layers: { fact: 11, style: 3, background: 6 } } })
assert.deepEqual(tr3[0].layers, { handed: { fact: 9, style: 3, background: 4 }, stored: { fact: 11, style: 3, background: 6 } })
// Panel 14: a shipped script under 3 spoken lines is flagged thin.
const thinRow = buildTrace([row(1)], { g1: { script: [{ line: 'One two three four.' }, { line: 'Five six seven.' }, { line: 'Bye.' }] } })
assert.equal(thinRow[0].thin, true)
assert.equal(thinRow[0].spoken_lines, 2)
const fullRow = buildTrace([row(1)], { g1: { script: [{ line: 'One two three.' }, { line: 'Four five six.' }, { line: 'Seven eight nine.' }] } })
assert.equal(fullRow[0].thin, false)
// Panel 14: facts-only questions are told apart from the older readiness ones.
assert.equal(questionSource('For "how I started weaving": what actually happened? One real moment…'), 'facts_only')
assert.equal(questionSource('What is the one fact about Tide Mug this video should say: what it is, what it does, or what it costs?'), 'facts_only')
assert.equal(questionSource('What was missing that made you build it?'), 'readiness')
assert.equal(questionSource('Which one is this video about?'), 'readiness')
assert.deepEqual(questionCounts([{ scenario: { asked_questions: ['For "x": what is your own view, and what made you think that?', 'Which one is this video about?'] } }, { scenario: {} }]), { facts_only: 1, readiness: 1, requests_with_readiness: 1 })
const tq = buildTrace([row(1, { scenario: { ...row(1).scenario, asked_questions: ['For "a": what are the exact steps you follow, in order?', 'Who is this video for?'] } })], { g1: { script: [] } })
assert.deepEqual(tq[0].questions.map((q) => q.source), ['facts_only', 'readiness'])
// Mixed pack (owner, 18 Nov): new and old writer in one blind pack; only the key says which.
assert.deepEqual(batchesOf('panel-15-new+panel-15-old'), ['panel-15-new', 'panel-15-old'])
assert.deepEqual(batchesOf('panel-14-p2'), ['panel-14-p2'])
const mixRows = [row(1, { batch: 'new', generation_id: 'n1' }), row(2, { batch: 'new', generation_id: 'n2' }), row(1, { batch: 'old', generation_id: 'o1' }), row(2, { batch: 'old', generation_id: 'o2', status: 409, code: 'NEEDS_STORY', script_text: null })]
const mix = buildMixedPack(mixRows, {}, () => null, rand)
assert.equal(Object.keys(mix.key).length, 3)
assert.deepEqual(Object.values(mix.key).map((k) => k.batch).sort(), ['new', 'new', 'old'])
assert.ok(!/\bnew\b|\bold\b/.test(mix.blind), 'the blind pack never names the batch')
assert.equal(mix.report.new.scripts, 2)
assert.equal(mix.report.old.scripts, 1)
assert.equal(mix.report.old.asked, 1)
// compare-2: answers used by the final script, and craft by dimension.
const au = answersUsed({ readiness_answers: { audience: 'Nothing specific, keep it general.' }, mn_answers: { 'mn:fo:story:x': 'The first scarf took a whole winter and I unpicked it twice.' } }, ['The first scarf took a whole winter.', 'I unpicked it twice.'])
assert.deepEqual(au.map((a) => [a.key, a.skipped, a.used]), [['audience', true, false], ['mn:fo:story:x', false, true]])
assert.equal(answersUsed({ mn_answers: { k: 'A customer emailed a photo of her empty jar.' } }, ['Patch test first.'])[0].used, false)
assert.deepEqual(craftDimensions({ craft: 5, criteria: { hook: 0.8, length_flow: 0.6, middle: 0.4, voice: 0.7, cta: 1 } }), { craft: 5, hook: 0.8, flow: 0.5, voice: 0.7, ending: 1 })
assert.equal(craftDimensions(null), null)
const tc = buildTrace([row(1, { scenario: { ...row(1).scenario, asked_questions: ['For "a": what happened?'], body: { mn_answers: { k: 'Line one happened' } } } })], { g1: { script: [{ line: 'Line one happened' }] } }, {}, {}, {}, () => ({ craft: 4, criteria: { hook: 1, length_flow: 1, middle: 1, voice: 1, cta: 1 } }))
assert.equal(tc[0].craft.hook, 1)
assert.equal(tc[0].answers_used[0].used, true)
assert.deepEqual(traceSummary(tc).answers, { given: 1, used: 1, skipped: 0 })
assert.equal(traceSummary(tc).craft_mean.voice, 1)
// compare-3: true stops and optional questions counted separately.
const cmp = buildBlindPack([row(1, { scenario: { ...row(1).scenario, optional_question: 'What happened with "x"?' } }), row(2, { status: 409, code: 'NEEDS_STORY', script_text: null })], {}, () => null, rand)
assert.equal(cmp.report.true_stops, 1)
assert.equal(cmp.report.optional_questions, 1)
assert.equal(cmp.report.scripts, 1)
console.log('panelBlindPack selftest: ok')

// Owner 10 Dec: "product shown and filmable", counted in code from the blueprint.
{
  const { productShotCheck } = await import('./productShotScore.mjs')
  const good = { script: [{ line: 'a', camera: 'front', action_posing: 'Lean in toward the lens.' }, { line: 'b', camera: 'back', action_posing: 'Flip to the back camera. Close to the lens, open the jar.' }] }
  assert.deepEqual(productShotCheck(good, true), { product: true, shown: true, filmable: true, ok: true, why: [] })
  const selfieOnBack = { script: [{ line: 'a', camera: 'back', action_posing: 'Hold the tin steady at chest height.' }] }
  assert.equal(productShotCheck(selfieOnBack, true).filmable, false)
  const neverShown = { script: [{ line: 'a', camera: 'front', action_posing: 'Nod once.' }] }
  assert.deepEqual(productShotCheck(neverShown, true).why, ['product never shown'])
  assert.equal(productShotCheck(neverShown, false).ok, true)
  assert.equal(productShotCheck({ ...neverShown, product_shots: { kind: 'talk_only' } }, true).ok, true)
  assert.equal(productShotCheck({ script: [{ line: 'a', camera: 'back', action_posing: 'Insert b-roll of the shop.' }] }, false).ok, false)
  const pk = buildBlindPack([row(1, { scenario: { ...row(1).scenario, body: { ...row(1).scenario.body, selected_product_id: 'p1' } } })], { [row(1).generation_id]: good }, () => null, rand)
  assert.deepEqual(pk.report.product_shots, { scripts: 1, ok: 1, filmable: 1, product_scripts: 1, product_shown: 1 })
  assert.match(pk.blind, /Product shown and filmable \(code check\): yes/)
  assert.match(pk.blind, /2\. \[BACK\] Flip to the back camera/)
}
{
  const { fullShotCounts } = await import('./productShotScore.mjs')
  const full = { line: 'a', camera: 'front', device: 'front_camera', action_posing: 'x', gesture: 'y', in_frame: 'z', set_up_first: 'w' }
  assert.deepEqual(fullShotCounts([{ script: [full, { line: 'b', camera: 'front' }, { line: '' }] }]), { scripts: 1, beats: 2, full: 1, share: 0.5 })
}
console.log('product shot score selftest ok')

// FULL FLOW (owner, 10 Dec): questions and answers go in qa.md under the same blind id, never in blind.md.
{
  const qa = [{ question: 'What happened that day?', field: 'f', answer: 'The kiln cracked.', skipped: false, used_in_script: true }]
  const pk = buildBlindPack([row(1, { scenario: { ...row(1).scenario, qa } }), row(2, { status: 409, code: 'NEEDS_STORY', script_text: null, scenario: { ...row(2).scenario, qa } })], {}, () => null, rand)
  assert.doesNotMatch(pk.blind, /What happened that day/)
  const id = pk.blind.match(/## (S-[0-9A-F]+)/)[1]
  assert.match(pk.qa, new RegExp(`## ${id}`))
  assert.match(pk.qa, /\(not written\) clay-kiln · asked/)
  assert.match(pk.qa, /A: The kiln cracked\.\n   In the script: yes/)
  assert.deepEqual(pk.report.qa, { rows_with_questions: 2, rows_1_to_3: 2, questions: 2, answered: 2, skipped: 0, used_in_script: 2 })
}
console.log('panelBlindPack qa selftest ok')
