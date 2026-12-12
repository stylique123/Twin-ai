// CREATE EDGES on the throwaway backend (full-loop-check), suite 3.
// The Create-side functions that are not the write itself:
//   answer-beat-ask: answering a beat's question fills the line, saves her
//     answer to her knowledge (source 'asked'), a skip saves nothing, and
//     nobody can answer on someone else's script.
//   scan-questions: the after-scan questions are built only from HER scanned
//     lines, are never re-asked once answered, and the call writes nothing.
// No Gemini in answer-beat-ask; scan-questions makes at most one small call.
import { admin, check, chk, seedCreator, signIn, fn, count, finish } from './lib.mjs'

async function answerBeatAsk() {
  console.log('== answer-beat-ask')
  const s = await seedCreator({ tag: 'beatask' })
  const token = await signIn(s.email)
  const other = await seedCreator({ tag: 'beatask-other' })
  const otherToken = await signIn(other.email)
  const script = [
    { section: 'hook', line: 'Nobody tells you what the first sale feels like.' },
    { section: 'story', line: '', ask: 'Who bought your very first bag?', line_scaffold: 'The first bag I ever sold went to {answer}.', ask_state: 'unanswered' },
    { section: 'payoff', line: '', ask: 'What did you change after the first market?', line_scaffold: 'After that market I changed {answer}.', ask_state: 'unanswered' },
  ]
  const gen = chk('generation', await admin.from('generations').insert({
    user_id: s.owner, brand_voice_id: s.voiceId, reference_note: 'full-loop beat ask', blueprint: { script },
  }).select('id').single())
  const k0 = await count('creator_knowledge', 'owner_id', s.owner)

  const stranger = await fn('answer-beat-ask', otherToken, { generation_id: gen.id, beat_index: 1, answer: 'a stranger' })
  check('someone else cannot answer on her script', stranger.status === 404, `${stranger.status} ${stranger.text.slice(0, 160)}`)
  const extra = await fn('answer-beat-ask', token, { generation_id: gen.id, beat_index: 1, answer: 'x', sneaky: true })
  check('unknown fields are refused', extra.status === 400, `${extra.status}`)
  const noAsk = await fn('answer-beat-ask', token, { generation_id: gen.id, beat_index: 0, answer: 'x' })
  check('a beat with no question is refused', noAsk.status === 400, `${noAsk.status}`)

  const answer = 'my neighbour Rosa, who still buys one every Saturday'
  const a = await fn('answer-beat-ask', token, { generation_id: gen.id, beat_index: 1, answer })
  check('answering returns the filled line', a.status === 200 && a.json?.ask_state === 'answered' && String(a.json?.line).includes('Rosa') && !String(a.json?.line).includes('{answer}'), `${a.status} ${a.text.slice(0, 200)}`)
  const after = chk('generation after', await admin.from('generations').select('blueprint').eq('id', gen.id).single()).blueprint.script
  check('the script on file now carries her line', after[1]?.ask_state === 'answered' && after[1]?.line === a.json?.line, JSON.stringify(after[1]))
  check('the other beats are untouched', after[0].line === script[0].line && after[2].ask_state === 'unanswered', JSON.stringify([after[0], after[2]]))
  const saved = chk('saved answer', await admin.from('creator_knowledge').select('source, source_ref, text').eq('owner_id', s.owner).eq('source_ref', `beat_ask:${gen.id}:1`))
  check('her answer is saved to her knowledge, once, as asked', saved.length === 1 && saved[0].source === 'asked' && saved[0].text.includes('Rosa'), JSON.stringify(saved))

  const skip = await fn('answer-beat-ask', token, { generation_id: gen.id, beat_index: 2, answer: null })
  check('a skip is accepted', skip.status === 200 && skip.json?.ask_state === 'skipped', `${skip.status} ${skip.text.slice(0, 200)}`)
  check('a skip saves nothing to her knowledge', (await count('creator_knowledge', 'owner_id', s.owner)) === k0 + 1)
  check('nothing landed on the other creator', (await count('creator_knowledge', 'owner_id', other.owner)) === other.fx.stories.length)
}

async function scanQuestions() {
  console.log('== scan-questions')
  const s = await seedCreator({ tag: 'scanq' })
  const token = await signIn(s.email)
  const noUser = await fn('scan-questions', null, { voice_id: s.voiceId })
  check('a signed-out call is refused', noUser.status === 401, `${noUser.status}`)

  // Before any scan: only her typed answers exist (source 'asked'), so there is
  // nothing to build from and no model call is needed.
  const empty = await fn('scan-questions', token, { voice_id: s.voiceId })
  check('before a scan: no questions (the screen keeps the bank three)', empty.status === 200 && Array.isArray(empty.json?.questions) && empty.json.questions.length === 0, `${empty.status} ${empty.text.slice(0, 200)}`)

  // The scan lands her lines from her own videos.
  const ts = new Date().toISOString()
  const scanned = chk('scanned lines', await admin.from('creator_knowledge').insert(s.fx.stories.map((st) => ({
    owner_id: s.owner, voice_id: s.voiceId, brand_id: s.brandId, kind: st.kind, text: st.text,
    basis: 'observed', source: 'transcript', confidence: 0.8, times_seen: 1, sensitive: false, fact_scope: 'account', last_observed_at: ts,
  }))).select('id, text'))
  const before = { k: await count('creator_knowledge', 'owner_id', s.owner), put: await count('creator_questions_put', 'owner_id', s.owner), gens: await count('generations', 'user_id', s.owner) }

  const r = await fn('scan-questions', token, { voice_id: s.voiceId })
  const qs = Array.isArray(r.json?.questions) ? r.json.questions : null
  check('after a scan: a list comes back', r.status === 200 && qs !== null, `${r.status} ${r.text.slice(0, 200)}`)
  console.log(`    scan questions built: ${qs?.length ?? 0}${r.json?.reason ? ` (reason ${r.json.reason})` : ''}`)
  check('never exactly one question (0 = keep the bank three, else 2+)', qs !== null && qs.length !== 1, qs?.length)
  const byId = new Map(scanned.map((x) => [x.id, x.text]))
  for (const q of qs ?? []) {
    const m = /^scan_([a-f0-9]{12})_(more|result|why)$/.exec(q.id ?? '')
    const row = m ? scanned.find((x) => x.id.replace(/-/g, '').slice(0, 12) === m[1]) : null
    check(`question ${q.id} is built from one of HER scanned lines`, !!row && byId.get(row.id).startsWith(String(q.from ?? '').slice(0, 40)) && String(q.ask ?? '').trim().length > 0, JSON.stringify(q).slice(0, 240))
  }
  const after = { k: await count('creator_knowledge', 'owner_id', s.owner), put: await count('creator_questions_put', 'owner_id', s.owner), gens: await count('generations', 'user_id', s.owner) }
  check('scan-questions writes nothing', JSON.stringify(before) === JSON.stringify(after), `${JSON.stringify(before)} -> ${JSON.stringify(after)}`)

  // Answered once = never asked again. Mark every possible scan question for
  // her lines as answered; nothing is left to ask, so no model call is made.
  const all = scanned.flatMap((x) => ['more', 'result', 'why'].map((p) => `scan_${x.id.replace(/[^a-f0-9]/gi, '').slice(0, 12).toLowerCase()}_${p}`))
  chk('answered', await admin.from('creator_questions_put').insert(all.map((question_id) => ({ owner_id: s.owner, question_id, outcome: 'answered' }))))
  const again = await fn('scan-questions', token, { voice_id: s.voiceId })
  check('an answered scan question is never asked again', again.status === 200 && Array.isArray(again.json?.questions) && again.json.questions.length === 0, `${again.status} ${again.text.slice(0, 200)}`)
}

async function main() {
  await answerBeatAsk()
  await scanQuestions()
  finish('CREATE EDGES')
}
main().catch((e) => { console.error(e); process.exit(1) })
