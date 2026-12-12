// Selftest for the per-slice report (no network).
import assert from 'node:assert'
import { v1Goal, sliceOfBody, sliceOfHarness, causeOf, sliceReport, sliceStats } from './sliceReport.mjs'
assert.equal(v1Goal('educate', false), 'teach'); assert.equal(v1Goal('personal_brand', false), 'story'); assert.equal(v1Goal('conversations', false), 'conversation'); assert.equal(v1Goal('entertain', false), 'story'); assert.equal(v1Goal('decide', false), 'decide')
assert.deepEqual(sliceOfBody({ start: 'reference', goal: 'teach', target_seconds: 'same' }, 'fern'), { goal: 'teach', secs: 'same', start: 'reference', product: 'no product', creator: 'fern' })
assert.deepEqual(sliceOfBody({ door: 'product', goal: 'sell', target_seconds: 45, selected_product_id: 'p1' }, 'fern'), { goal: 'sell', secs: '60', start: 'product', product: 'with product', creator: 'fern' })
assert.equal(sliceOfHarness({ secs: '90', creator: 'x' }, { goal: 'educate', mode: 'reference' }).start, 'reference')
assert.equal(causeOf('At barely 50 words, it is far too short'), 'too short')
assert.equal(causeOf('It completely ignores the prompt about the update'), 'misses the request')
assert.equal(causeOf('The script jumps between labels and routines'), 'off-thread')
const it = (goal, secs, score, worst) => ({ slice: { goal, secs, start: 'idea', product: 'no product', creator: 'c' }, score, postable: score >= 7, hook: 1, thread: 1, proof: 1, payoff: 1, flow: score > 6 ? 2 : 0, worst })
const items = [it('teach', '90', 4, 'far too short'), it('teach', '90', 5, 'too short'), it('sell', '30', 8, ''), it('sell', '30', 9, '')]
const st = sliceStats(items.slice(0, 2)); assert.equal(st.score, 4.5); assert.equal(st.weakest, 'flow'); assert.match(st.complaint, /too short \(2\/2\)/)
const md = sliceReport(items, [{ slice: items[0].slice, outcome: 'asked' }])
assert.match(md, /\| 1 \| goal: teach \| 2 \| 4\.50 \|/)
assert.match(md, /Not covered \(no graded script\): goal leads, goal story, goal conversation, goal decide, length 60, length same, start reference, start gallery, start product/)
assert.match(md, /\| teach \| 2 \| 4\.50 \| 2\.50 \| 0\/2 \| flow 0\.00 \| too short \(2\/2\) \| 1 \(asked 1\) \|/)
console.log('sliceReport selftest ok')
