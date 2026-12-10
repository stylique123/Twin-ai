// Self-test for the panel answering mode (PANEL_ANSWER_MODE=fixture). No network, no database.
//   node scripts/ops/panelAnswers.selftest.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { panel14Answers, isFactsOnlyStop, fixtureAnswers, skipAnswers, panelAnswerMode, panelPlanB, panelQuestionUse, questionRecord, questionSummary, ANSWER_KEY_FOR_FIELD, PANEL_SKIP_ANSWER } from './panelRun.mjs'
import { panelQuestions } from './exportPanel.mjs'
import { panelSkipPath, panelFilterFromEnv } from './panelRun.mjs'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/fictional-panel.json', import.meta.url), 'utf8'))

// Every creator has a short first-person answer for each Need Check kind, no new numbers.
for (const c of fixture.creators) {
  for (const k of ['story', 'product_slot', 'niche', 'profile']) {
    const a = c.answers?.[k]
    assert.ok(typeof a === 'string' && a.length > 10 && a.length <= 240, `${c.key}.${k}`)
    assert.doesNotMatch(a, /\d/, `${c.key}.${k}: no numbers`)
  }
}

// Default stays skip.
assert.equal(panelAnswerMode({}), 'skip')
assert.equal(panelPlanB({}), false)
assert.equal(panelPlanB({ PANEL_PLAN_B: 'on' }), true)
assert.equal(panelAnswerMode({ PANEL_ANSWER_MODE: 'nonsense' }), 'skip')
assert.equal(panelAnswerMode({ PANEL_ANSWER_MODE: 'fixture' }), 'fixture')

const maya = fixture.creators.find((c) => c.key === 'mayas-coffee')
const qs = [
  { field: 'story', question: 'Tell me one moment' },
  { field: 'claims', question: 'What is it?' },
  { field: 'audience', question: 'Who is this for?' },
  { field: 'cta', question: 'What should viewers do?' },
  { field: 'selected_product', options: [{ value: 'p1' }, { value: 'none' }] },
]
const body = { selected_product_id: 'p1' }
const fx = fixtureAnswers(qs, body, maya.answers)
assert.equal(fx.readiness_answers.story, maya.answers.story)
assert.equal(fx.readiness_answers.claims, maya.answers.product_slot)
assert.equal(fx.readiness_answers.audience, maya.answers.profile)
assert.equal(fx.readiness_answers.cta, PANEL_SKIP_ANSWER, 'no answer → skip text')
assert.equal(fx.selected_product_id, 'p1')
assert.equal(ANSWER_KEY_FOR_FIELD.angle, 'niche')
// Skip mode unchanged.
const sk = skipAnswers(qs, body)
for (const f of ['story', 'claims', 'audience', 'cta']) assert.equal(sk.readiness_answers[f], PANEL_SKIP_ANSWER)
// No creator answers → all skip.
assert.deepEqual(fixtureAnswers(qs, body, undefined), sk)

// question_use: the answer words reaching the script; skip text is not an answer.
const lines = ['I started roasting and a customer once brought back a bag because it smelled like toast.']
const use = panelQuestionUse(fx.readiness_answers, lines)
assert.equal(use.answered, 3)
assert.deepEqual(use.used_keys, ['story'])
assert.equal(panelQuestionUse(sk.readiness_answers, lines).answered, 0)

const rec = questionRecord({ mode: 'fixture', fields: ['story', 'claims', 'audience', 'cta'], answers: fx.readiness_answers, lines, bp: { question_necessity: { asked: 2, avoided_invented: 1, avoided_general: 1, pieces: [{ kind: 'story' }] } } })
assert.equal(rec.questions_asked, 4)
assert.deepEqual(rec.fields_asked, ['story', 'claims', 'audience', 'cta'])
assert.deepEqual(rec.question_necessity, { asked: 2, avoided_invented: 1, avoided_general: 1 })
assert.equal(rec.question_use.used, 1)
assert.doesNotMatch(JSON.stringify(rec), /toast|roast/, 'record carries no answer text')

const none = questionRecord({ mode: 'skip', fields: [], answers: {}, lines, bp: null })
const sum = questionSummary([rec, none, null])
assert.deepEqual(sum, { scripts: 2, scripts_asked: 1, questions_asked: 4, fields_asked: { story: 1, claims: 1, audience: 1, cta: 1 }, necessity_asked: 2, necessity_avoided_invented: 1, necessity_avoided_general: 1, answered: 3, used: 1 })

// Export: stored record is reused; older skip rows are rebuilt.
assert.deepEqual(panelQuestions({ questions: rec }, {}), rec)
const old = panelQuestions({ answer_style: 'skip', body: { readiness_answers: { story: PANEL_SKIP_ANSWER } } }, { script: [{ line: 'x' }] })
assert.equal(old.questions_asked, 1)
assert.equal(old.question_use.answered, 0)

console.log('panelAnswers selftest ok')

// Plan v7.1 WP12: the angle loop's self-test rides this CI step.
await import('./panelAngleLoop.selftest.mjs')

// Panel 14: facts-only stops are answered from panel14-answers.json by question key.
const doc = { requests: { 'panel-21': { answers: { 'mn:fo:opinion:x': 'I think sources matter.', 'mn:fo:story:y': 'skip' } } } }
const p14 = panel14Answers([{ field: 'mn:fo:opinion:x' }, { field: 'mn:fo:story:y' }, { field: 'mn:fo:proof:z' }], { readiness_answers: { a: 'b' } }, 'panel-21', doc)
assert.deepEqual(p14.readiness_answers, { a: 'b', 'mn:fo:opinion:x': 'I think sources matter.', 'mn:fo:story:y': PANEL_SKIP_ANSWER, 'mn:fo:proof:z': PANEL_SKIP_ANSWER })
assert.equal(isFactsOnlyStop({ status: 409, json: { code: 'NEEDS_STORY', facts_only: true, questions: [] } }), true)
assert.equal(isFactsOnlyStop({ status: 409, json: { code: 'NEEDS_STORY', questions: [] } }), false)
assert.equal(isFactsOnlyStop({ status: 409, json: { code: 'READINESS_INCOMPLETE', facts_only: true, questions: [] } }), false)
// The real fixture loads and every request has answers.
assert.ok(Object.keys(panel14Answers([{ field: 'nope' }], {}, 'panel-01').readiness_answers).length === 1)
console.log('panel14 answers selftest: ok')

// compare-3: answers by kind from her fictional material; never profile or niche text.
{
  const { answerByKind, isProfileText, panel14Answers } = await import('./panelRun.mjs')
  const glow = { answers: { story: 'A story answer.', profile: 'I am a small skincare maker, and I speak to people.', niche: 'Sensitive skin.', product_slot: 'Calm Cream is gentle.' },
    stories: [{ kind: 'experience', text: 'My first batch separated in the jar overnight, and I threw out forty jars.' }, { kind: 'opinion', text: 'I think fragrance is for the shopper.' }, { kind: 'framework', text: 'When I read a label, I look for fragrance first.' }],
    products: [{ key: 'calm-cream', facts: [{ value: '$28 for a 50 ml jar' }, { value: 'Fragrance-free' }] }] }
  const req = { note: 'the batch I had to throw out' }
  assert.match(answerByKind({ kind: 'story', question: 'What happened with "the batch I had to throw out"?' }, glow, req), /forty jars/)
  assert.match(answerByKind({ kind: 'steps' }, glow, req), /label/)
  assert.match(answerByKind({ kind: 'opinion' }, glow, req), /shopper/)
  assert.match(answerByKind({ kind: 'product_fact' }, glow, { product: 'calm-cream' }), /\$28/)
  assert.equal(isProfileText('I am a small skincare maker, and I speak to people.', glow), true)
  // a fixture answer that is her profile text is replaced by a real answer of the right kind
  const doc = { requests: { r1: { answers: { 'mn:fo:story:x': 'I am a small skincare maker, and I speak to people.' } } } }
  const out = panel14Answers([{ field: 'mn:fo:story:x', kind: 'story' }], {}, 'r1', doc, glow, req)
  assert.match(out.readiness_answers['mn:fo:story:x'], /forty jars/)
  console.log('panelAnswers compare-3: ok')
}

// compare-3 proof fixes: a piece question is answered from THIS creator's fixture, for the quoted story.
{
  const { pieceAnswer, answerByKind: abk } = await import('./panelRun.mjs')
  const fx = JSON.parse((await import('node:fs')).readFileSync(new URL('./fixtures/fictional-panel.json', import.meta.url), 'utf8'))
  const glow = fx.creators.find((c) => c.key === 'glow-lab')
  const clay = fx.creators.find((c) => c.key === 'clay-kiln')
  const qGlow = { field: 'mn:fo:piece:abc:feeling', kind: 'story', question: 'In your story "My first batch separated in the jar overnight, and…", how did you feel in that moment?' }
  const qClay = { field: 'mn:fo:piece:def:feeling', kind: 'story', question: 'In your story "A buyer at a craft fair picked up a…", how did you feel in that moment?' }
  const a1 = pieceAnswer(qGlow, glow), a2 = pieceAnswer(qClay, clay)
  if (!a1 || !a2 || a1 === a2) throw new Error('piece answers must be per creator and per story')
  if (pieceAnswer(qGlow, clay) !== null) throw new Error('a story of another creator has no answer')
  if (abk(qClay, clay, null) !== a2) throw new Error('answerByKind routes piece questions to the fixture')
  console.log('panel answers selftest (piece answers per creator): ok')
}
{
  // Phase 2 run: the two writers alternate request by request; timeouts are counted apart from failures.
  const { writerVariants, isTimeoutStatus } = await import('./panelRun.mjs')
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  if (!same(writerVariants({}), [{ suffix: '', writer: 'default' }])) throw new Error('no setting: one batch, the flags decide')
  if (!same(writerVariants({ PANEL_WRITER: 'old' }), [{ suffix: '', writer: 'old' }])) throw new Error('old: one batch, old writer')
  if (!same(writerVariants({ PANEL_WRITER: 'alternate' }), [{ suffix: '-a', writer: 'old' }, { suffix: '-b', writer: 'default' }])) throw new Error('alternate: old first as -a, then the flags as -b')
  for (const st of [504, 502, 408, 0, 546]) if (!isTimeoutStatus(st)) throw new Error(`status ${st} is a timeout, not a writer failure`)
  for (const st of [200, 409, 500, 422]) if (isTimeoutStatus(st)) throw new Error(`status ${st} is not a timeout`)
  console.log('panel answers selftest (writer variants, timeouts): ok')
}
{
  // After a timeout the runner collects the script the function saved; the timeout still counts.
  const { collectSavedScript } = await import('./panelRun.mjs')
  const fake = (rowsByCall) => { let call = 0; const q = { select: () => q, eq: () => q, gte: () => q, order: () => q, limit: async () => ({ data: rowsByCall[Math.min(call++, rowsByCall.length - 1)] }) }; return { from: () => q, calls: () => call } }
  const noSleep = async () => {}
  const saved = { id: 'g1', blueprint: { script: [{ line: 'My first kiln load came out with every mug glued to the shelf.' }] } }
  const a = fake([[], [], [saved]])
  const got = await collectSavedScript(a, 'owner', Date.now(), { waitMs: 50_000, everyMs: 10_000, sleep: noSleep })
  if (got?.id !== 'g1' || a.calls() !== 3) throw new Error('the saved script is collected once it appears')
  const b = fake([[]])
  if (await collectSavedScript(b, 'owner', Date.now(), { waitMs: 30_000, everyMs: 10_000, sleep: noSleep }) !== null) throw new Error('nothing saved in time: null, the request stays a timeout')
  const c = fake([[{ id: 'g2', blueprint: { script: [] } }]])
  if (await collectSavedScript(c, 'owner', Date.now(), { waitMs: 10_000, everyMs: 10_000, sleep: noSleep }) !== null) throw new Error('a generation with no script is not a collected script')
  console.log('panel answers selftest (collect after timeout): ok')
}

// ── Final writer sets (owner, 4 Dec): the merged fixture, her own answers per request, and how a request ended.
{
  const { loadPanelFixture, mergePanelSets } = await import('./panelFixture.mjs')
  const { simAnswer, answerByKind, finalOutcome, finalOutcomeSummary, panelSelection } = await import('./panelRun.mjs')
  const merged = loadPanelFixture()
  // The base requests keep their numbers; the new ones follow.
  assert.equal(merged.requests.length, fixture.requests.length + 44)
  fixture.requests.forEach((r, n) => assert.equal(merged.requests[n].id, r.id))
  assert.equal(merged.requests[fixture.requests.length].id, 'panel-94')
  assert.deepEqual(panelSelection(merged, { range: '94-95' }), [93, 94])
  // Rich creators hold about 34 rows, thin ones under 10; Quiet Loom stays the 2-row extreme.
  const rowsOf = (c) => c.stories.length
  for (const k of merged.sets.rich) assert.ok(rowsOf(merged.creators.find((c) => c.key === k)) >= 30 && rowsOf(merged.creators.find((c) => c.key === k)) <= 38, `${k} is rich`)
  for (const k of merged.sets.thin) assert.ok(rowsOf(merged.creators.find((c) => c.key === k)) < 10, `${k} is thin`)
  assert.ok(merged.creators.some((c) => c.key === 'quiet-loom'))
  // A base creator is never replaced by the sets file.
  assert.equal(mergePanelSets(fixture, { creators: [{ key: 'mayas-coffee', stories: [] }], requests: [] }).creators.length, fixture.creators.length)
  // Her answer is the one written for THIS request and THIS question. FULL FLOW (owner, 10 Dec): with none
  // written, she still answers from her OWN material (a story of hers), never a skip and never invented.
  const thinC = merged.creators.find((c) => c.key === merged.sets.thin[0])
  const [note, mine] = Object.entries(thinC.sim_answers).find(([, v]) => typeof v.request === 'string')
  assert.equal(simAnswer({ field: 'mn:fo:request:x', kind: 'opinion', question: '?' }, thinC, { note }), mine.request)
  assert.equal(answerByKind({ field: 'mn:fo:request:x', kind: 'opinion', question: '?' }, thinC, { note }), mine.request)
  {
    const a = answerByKind({ field: 'mn:fo:story:x', kind: 'story', question: '?' }, thinC, { note: 'a note with no answers on file' })
    const hers = [...thinC.stories.map((s) => s.text), ...(thinC.piece_answers ?? []).flatMap((r) => Object.values(r).filter((v) => typeof v === 'string'))]
    assert.ok(hers.includes(a), 'answered from her own material')
    // Never the same answer twice in one request.
    assert.notEqual(answerByKind({ field: 'mn:fo:story:y', kind: 'story', question: '?' }, thinC, { note: 'a note with no answers on file' }, [a]), a)
  }
  // How a request ended: a script, a question waiting, or nothing (the gate is 0).
  const script = finalOutcome({ status: 200, json: {} }, { final_note: { short: true, under_bar: true, missing: ['x'] }, facts_only: { fallbacks: [{ reason: 'time_guard' }], from_plan: true, hooks: { options: 6, strong: 4 } } }, ['a line'])
  assert.deepEqual([script.result, script.short, script.missing, script.fallbacks, script.hooks.strong], ['script', true, 1, ['time_guard'], 4])
  const question = finalOutcome({ status: 409, json: { code: 'NEEDS_STORY', questions: [{ field: 'f', question: 'q' }] } }, null, [])
  assert.equal(question.result, 'question')
  const none = finalOutcome({ status: 504, json: null }, null, [])
  assert.equal(none.result, 'none')
  const sum = finalOutcomeSummary([{ ...script, questions_asked: 2, rounds: 1 }, question, none])
  assert.deepEqual([sum.requests, sum.scripts, sum.questions_waiting, sum.no_result, sum.short_with_note, sum.strong_hooks, sum.fallbacks.time_guard, sum.questions_asked], [3, 1, 1, 1, 1, 4, 1, 2])
  console.log('panel final sets: ok')
}

// The 12: the skip path is every 5th request, unless the run keeps a request off it.
assert.equal(panelSkipPath(29), true)
assert.equal(panelSkipPath(28), false)
assert.equal(panelSkipPath(29, panelFilterFromEnv({}, 'panel,panel-no-skip:30')), false)
assert.equal(panelSkipPath(94, panelFilterFromEnv({}, 'panel,panel-no-skip:30')), true)
assert.equal(panelSkipPath(94, panelFilterFromEnv({}, 'panel,panel-no-skip')), false)
assert.deepEqual(panelFilterFromEnv({}, 'panel,panel-range:30+63').noSkip, undefined)

// FULL FLOW (owner, 10 Dec): every question gets an answer from her own material; the record says what reached the script.
{
  const { fullFlowAnswer, qaRecord } = await import('./panelRun.mjs')
  const c = fixture.creators.find((x) => x.answers?.profile && (x.stories ?? []).length)
  const who = fullFlowAnswer({ field: 'mn:who_for', question: 'Who is this video for?' }, c, null, [])
  assert.equal(who, c.answers.profile, 'who-for gets her audience')
  for (const q of [{ field: 'x:1', question: 'What happened?' }, { field: 'x:2', question: 'What did it cost you?' }, { field: 'x:3', question: 'Anything else?' }]) {
    const a = fullFlowAnswer(q, c, null, [])
    assert.ok(a && a !== PANEL_SKIP_ANSWER, `answered: ${q.question}`)
  }
  const first = fullFlowAnswer({ field: 'x:1', question: 'What happened?' }, c, null, [])
  assert.notEqual(fullFlowAnswer({ field: 'x:2', question: 'What happened?' }, c, null, [first]), first, 'never repeats')
  // Readiness questions with no written answer are answered from her material too.
  const fa = fixtureAnswers([{ field: 'unknown_field_xyz', question: 'What happened?' }], {}, {}, c, null)
  assert.notEqual(fa.readiness_answers.unknown_field_xyz, PANEL_SKIP_ANSWER)
  const rec = qaRecord([{ question: 'Q1?', field: 'a', answer: 'I fired the kiln at dawn and the glaze cracked badly' }, { question: 'Q2?', field: 'b', answer: PANEL_SKIP_ANSWER }], ['I fired the kiln at dawn.', 'The glaze cracked badly.'])
  assert.deepEqual(rec.map((r) => [r.skipped, r.used_in_script]), [[false, true], [true, false]])
  assert.equal(rec[1].answer, null)
}
console.log('panel answers selftest (full flow): ok')
{
  const { pickDirection, panelFullFlowOn, panelFilterFromEnv: pf } = await import('./panelRun.mjs')
  assert.deepEqual(pickDirection([{ kind: 'a', gist: 'g1', needs: ['x'] }, { kind: 'b', gist: 'g2', needs: [] }]), { kind: 'b', gist: 'g2' })
  assert.deepEqual(pickDirection([{ kind: 'a', gist: 'g1', needs: ['x'] }]), { kind: 'a', gist: 'g1' })
  assert.equal(pickDirection([]), null)
  assert.equal(panelFullFlowOn(pf({}, 'panel')), true, 'full flow is the default')
  assert.equal(panelFullFlowOn(pf({}, 'panel,panel-old-flow')), false)
}
console.log('panel answers selftest (real-user steps): ok')
{
  const { v1Body } = await import('./panelRun.mjs')
  assert.deepEqual(v1Body({ goal: 'educate' }, { door: 'idea', target_seconds: 45 }, 1), { start: 'idea', goal: 'teach', target_seconds: 60 })
  assert.deepEqual(v1Body({ goal: 'leads' }, { door: 'reference', target_seconds: 90 }, 2), { start: 'reference', goal: 'teach', target_seconds: 'same' })
  assert.deepEqual(v1Body({ goal: 'sell' }, { door: 'product', selected_product_id: 'p', target_seconds: 30 }, 3), { start: 'product', goal: 'sell', target_seconds: 30 })
  assert.equal(v1Body({ goal: 'personal_brand' }, { door: 'idea', target_seconds: 60 }, 9).goal, 'decide')
}
console.log('panel answers selftest (v1 request shape): ok')
{
  const { storyPiece, fullFlowAnswer: ffa } = await import('./panelRun.mjs')
  const c = { stories: [{ text: 'In March I opened the shop with my sister. We sold forty mugs the first weekend. I felt sick with nerves the whole time.' }, { text: 'Another story where I felt proud of a mural.' }], piece_answers: [{ story: 'Another story', fictional: true, feeling: 'Proud, mostly.' }] }
  const q = (piece) => ({ field: `mn:fo:piece:s9:${piece}`, question: 'In your story "In March I opened the shop…", what happened?' })
  assert.equal(storyPiece(q('feeling'), c), 'I felt sick with nerves the whole time.')
  assert.equal(storyPiece(q('when'), c), 'In March I opened the shop with my sister.')
  assert.equal(storyPiece(q('number'), c), 'We sold forty mugs the first weekend.')
  assert.equal(storyPiece(q('lesson'), c), null, 'that story says no lesson: no answer from another story')
  assert.notEqual(ffa(q('feeling'), c, null, []), 'Proud, mostly.', 'never another story\'s piece')
}
console.log('panel answers selftest (story pieces): ok')
