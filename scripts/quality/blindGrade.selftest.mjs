// Selftest for the one blind grader (no network): parsing blind.md, averaging, the summary table.
import { parseBlind, averageGrades, summarize } from './blindGrade.mjs'
import assert from 'node:assert'
const md = `# Blind\n\n## A1B2\n**Creator:** fern · **Goal:** sell · **Request:** Calm Cream launch\n1. Line one.\n2. Line two.\n\nHooks: H1 · H2\n\n## (not written) fern · asked\nnothing\n`
const p = parseBlind(md)
assert.equal(p.length, 1); assert.equal(p[0].goal, 'sell'); assert.equal(p[0].req, 'Calm Cream launch'); assert.deepEqual(p[0].hooks, ['H1', 'H2']); assert.equal(p[0].script, '1. Line one.\n2. Line two.')
// The target length is read from the header (the grader saw "?" before).
const pl = parseBlind('## X1\n**Creator:** fern · **Goal:** teach · **Length:** 90s · **Request:** how to\n1. A.\n')
assert.equal(pl[0].secs, '90'); assert.equal(pl[0].req, 'how to'); assert.equal(p[0].secs, null)
assert.equal(parseBlind('## X2\n**Goal:** teach · **Length:** same · **Request:** r\n1. A.\n')[0].secs, 'same')
const a = averageGrades([{ hook: 2, thread: 2, proof: 1, payoff: 1, flow: 1, score: 7, postable: true }, { hook: 1, thread: 2, proof: 1, payoff: 1, flow: 1, score: 6, postable: false }])
assert.equal(a.score, 6.5); assert.equal(a.postable, false)
const md2 = summarize([{ ...a, id: 'x', goal: 'sell', model: 'm' }])
assert.match(md2, /6.50 \/ 10/); console.log("blindGrade selftest ok")
