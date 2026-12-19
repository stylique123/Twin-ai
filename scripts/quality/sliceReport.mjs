#!/usr/bin/env node
// SCORE EVERY SLICE (owner, 10 Dec: "score each goal and each length separately,
// so no weak combination hides behind the average"). Joins the one blind
// grader's grades (blindGrade.mjs → grades.json) with what each script was
// asked to be (goal, length, start, product, creator), and prints:
//   - the average per goal, per length, per start, with/without a product, per creator
//   - goal × length and goal × start cells
//   - the WEAKEST slices first (n ≥ 2), each with its weakest rubric part and the
//     grader's most common complaint, so fixes go to the weakest slice first
//   - requests that never became a script (asked / failed) per slice, because a
//     slice that always stops is weaker than its average says
//   - coverage gaps: v1 goals, lengths and starts with no script at all.
// The slices are the Create v1 choices (spec/create-flow-final.md): goals
// sell/leads/teach/story/conversation/decide, lengths 30/60/90/same, starts
// idea/reference/gallery/product.
//
// Two inputs:
//   live run (panel-export.yml, on the runner; key.json never leaves it):
//     node scripts/quality/sliceReport.mjs --grades=grades.json --key=key.json [--report=report.json] [--out=slices.md]
//   offline harness (/mnt/project-files/quality/harness, rows.json + grades-*.json from grade.mjs):
//     node scripts/quality/sliceReport.mjs --harness-rows=rows.json --grades=grades.json [--rows-all=out.json] [--out=slices.md]
//     (several --grades=a.json,b.json pool passes: each pass is one sample per script)
import { readFileSync, writeFileSync } from 'node:fs'

export const PARTS = ['hook', 'thread', 'proof', 'payoff', 'flow']
export const V1 = { goal: ['sell', 'leads', 'teach', 'story', 'conversation', 'decide'], secs: ['30', '60', '90', 'same'], start: ['idea', 'reference', 'gallery', 'product'] }

/** The v1 goal for a fixture/old goal (same map as panelRun.v1Body, without its decide/same spreading).
 * A goal that is already a v1 name stays as it ran (the offline harness can run leads without a product). */
export function v1Goal(old, hasProduct) {
  const g = String(old ?? '')
  if (V1.goal.includes(g)) return g
  if (g === 'sell') return 'sell'
  if (g === 'leads') return hasProduct ? 'leads' : 'teach'
  if (g === 'personal_brand' || g === 'entertain') return 'story'
  if (g === 'conversations') return 'conversation'
  return 'teach'
}
const snap = (s) => (s === 'same' ? 'same' : Number(s) <= 40 ? '30' : Number(s) <= 75 ? '60' : '90')

/** The slice of one panel row, from what Create sent (scenario.body). */
export function sliceOfBody(body = {}, creator = null) {
  const product = !!body.selected_product_id
  const start = ['idea', 'reference', 'gallery', 'product'].includes(body.start) ? body.start : body.door === 'reference' ? 'reference' : product ? 'product' : 'idea'
  const ts = body.target_seconds
  return { goal: v1Goal(body.goal, product), secs: ts == null || ts === '' ? '?' : snap(ts), start, product: product ? 'with product' : 'no product', creator: creator ?? '?' }
}

/** The slice of an offline-harness row (real.ts output joined to its fixture request). */
export function sliceOfHarness(row, req = {}) {
  const product = !!req.product
  const start = req.mode === 'reference' || req.door === 'reference' ? 'reference' : product ? 'product' : 'idea'
  return { goal: v1Goal(req.goal ?? row.goal, product), secs: snap(row.secs ?? 60), start, product: product ? 'with product' : 'no product', creator: row.creator ?? req.creator ?? '?' }
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '–')

/** Group graded items ({slice, score, postable, hook..flow, worst}) by a key function. */
export function groupBy(items, keyOf) {
  const m = new Map()
  for (const it of items) { const k = keyOf(it.slice); if (!m.has(k)) m.set(k, []); m.get(k).push(it) }
  return m
}

/** Stats of one slice: n, score, postable share, part means, weakest part, top complaint words. */
export function sliceStats(items) {
  const parts = Object.fromEntries(PARTS.map((p) => [p, mean(items.map((i) => i[p]).filter(Number.isFinite))]))
  const weakest = PARTS.filter((p) => Number.isFinite(parts[p])).sort((a, b) => parts[a] - parts[b])[0] ?? null
  return { n: items.length, score: mean(items.map((i) => i.score)), postable: items.filter((i) => i.postable).length, parts, weakest, complaint: topComplaint(items.flatMap((i) => i.worsts ?? [i.worst])) }
}

// The grader's "worst" sentence, bucketed into a few causes so a slice's main complaint is countable.
export const CAUSES = [
  ['too short', /too short|under ?\d+ words|barely \d+|just over \d+|only \d+ words|underdeveloped|thin\b|lacks? (the )?length/i],
  ['flat hook', /hook (is )?(flat|weak|generic|vague|buried)|weak hook|no hook|opening (is )?(flat|weak)|hook .*(repeat|retold|restat)/i],
  ['no proof/story', /no (specific )?(proof|story|example|result)|lacks? (a )?(specific|concrete|personal) (proof|story|example|moment|result)|generic/i],
  ['weak ending/CTA', /ending|ends abruptly|\bcta\b|call to action|no (clear )?(next step|price|offer)|just stops|payoff/i],
  ['repeats', /repeat|said twice|redundan|restat/i],
  ['misses the request', /ignores? the (prompt|request|question)|doesn't answer|does not answer|instead of (covering|explaining|answering)|rather than (a|an|explaining|answering)/i],
  ['off-thread', /unrelated|shift|off[- ]topic|two (stories|topics)|several|glued|doesn't fit|does not fit|tangent|jump|derail|wander/i],
  ['choppy flow', /choppy|fragment|disconnect|list of|garbled|awkward|clunky|abrupt|jarring|transition|backtrack|before .* (introduced|named)/i],
]
export function causeOf(text) {
  const t = String(text ?? '')
  for (const [name, re] of CAUSES) if (re.test(t)) return name
  return t ? 'other' : null
}
export function topComplaint(worsts) {
  const c = {}
  for (const w of worsts) { const k = causeOf(w); if (k) c[k] = (c[k] ?? 0) + 1 }
  const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]
  return top ? `${top[0]} (${top[1]}/${worsts.length})` : ''
}

/**
 * Pure. items: graded scripts with .slice; unwritten: [{slice, outcome}] (asked/failed requests).
 * Returns markdown.
 */
export function sliceReport(items, unwritten = [], { title = 'Score per slice', minN = 2, target = 7 } = {}) {
  const all = sliceStats(items)
  const dims = [
    ['goal', (s) => s.goal],
    ['length', (s) => s.secs],
    ['start', (s) => s.start],
    ['product', (s) => s.product],
    ['creator', (s) => s.creator],
    ['goal × length', (s) => `${s.goal} · ${s.secs}`],
    ['goal × start', (s) => `${s.goal} · ${s.start}`],
    ['goal × product', (s) => `${s.goal} · ${s.product}`],
  ]
  const un = (keyOf, k) => unwritten.filter((u) => keyOf(u.slice) === k)
  const out = [`## ${title}`, '', `All: **${f2(all.score)} / 10** over ${all.n} scripts, postable ${all.postable}. Target ${target}. Requests that never became a script: ${unwritten.length}.`, '']
  const cells = []
  for (const [name, keyOf] of dims) {
    const g = groupBy(items, keyOf)
    const keys = new Set([...g.keys(), ...unwritten.map((u) => keyOf(u.slice))])
    out.push(`### By ${name}`, '', '| slice | scripts | score | gap to 7 | postable | weakest part | main complaint | not written |', '|---|---|---|---|---|---|---|---|')
    const rows = [...keys].map((k) => ({ k, st: sliceStats(g.get(k) ?? []), un: un(keyOf, k) })).sort((a, b) => (Number.isFinite(a.st.score) ? a.st.score : -1) - (Number.isFinite(b.st.score) ? b.st.score : -1))
    for (const { k, st, un: u } of rows) {
      const nw = u.length ? `${u.length} (${Object.entries(u.reduce((m, x) => ((m[x.outcome] = (m[x.outcome] ?? 0) + 1), m), {})).map(([o, c]) => `${o} ${c}`).join(', ')})` : '0'
      out.push(`| ${k} | ${st.n} | ${f2(st.score)} | ${Number.isFinite(st.score) ? f2(target - st.score) : '–'} | ${st.n ? `${st.postable}/${st.n}` : '–'} | ${st.weakest ? `${st.weakest} ${f2(st.parts[st.weakest])}` : '–'} | ${st.complaint || '–'} | ${nw} |`)
      if (name !== 'creator') cells.push({ dim: name, k, ...st, notWritten: u.length })
    }
    out.push('')
  }
  // Weakest first: every slice with enough scripts, lowest score first.
  const weak = cells.filter((c) => c.n >= minN).sort((a, b) => a.score - b.score).slice(0, 12)
  out.splice(4, 0, '### Weakest slices (fix these first)', '', '| # | slice | scripts | score | weakest part | main complaint | not written |', '|---|---|---|---|---|---|---|',
    ...weak.map((c, i) => `| ${i + 1} | ${c.dim}: ${c.k} | ${c.n} | ${f2(c.score)} | ${c.weakest ? `${c.weakest} ${f2(c.parts[c.weakest])}` : '–'} | ${c.complaint || '–'} | ${c.notWritten} |`), '')
  // Coverage: v1 choices with no script at all (they can't be judged; the run must cover them).
  const seen = { goal: new Set(items.map((i) => i.slice.goal)), secs: new Set(items.map((i) => i.slice.secs)), start: new Set(items.map((i) => i.slice.start)) }
  const gaps = Object.entries(V1).flatMap(([d, vs]) => vs.filter((v) => !seen[d].has(v)).map((v) => `${d === 'secs' ? 'length' : d} ${v}`))
  out.splice(4, 0, `Not covered (no graded script): ${gaps.length ? gaps.join(', ') : 'none'}.`, '')
  return out.join('\n')
}

// ---------- CLI ----------
function opt(args, k) { return args.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=') ?? null }

/** Grades from blindGrade.mjs (array with id) or grade.mjs (object keyed batch:n). Several files = pooled samples. */
export function loadGrades(files) {
  const by = new Map()
  for (const f of files) {
    const j = JSON.parse(readFileSync(f, 'utf8'))
    const list = Array.isArray(j) ? j : Object.entries(j).map(([k, g]) => ({ ...g, id: g.id ?? k }))
    for (const g of list) { const k = String(g.id ?? `${g.batch}:${g.n}`); if (!by.has(k)) by.set(k, []); by.get(k).push(g) }
  }
  return by
}
const pool = (gs) => { const o = { ...gs[0] }; for (const p of [...PARTS, 'score']) o[p] = mean(gs.map((g) => g[p])); o.postable = gs.filter((g) => g.postable).length * 2 > gs.length; o.worsts = gs.map((g) => g.worst).filter(Boolean); return o }

async function main() {
  const args = process.argv.slice(2)
  const gradeFiles = (opt(args, 'grades') ?? '').split(',').filter(Boolean)
  if (!gradeFiles.length) { console.error('usage: sliceReport.mjs --grades=g.json[,g2.json] (--key=key.json [--report=report.json] | --harness-rows=rows.json [--rows-all=out.json]) [--out=slices.md]'); process.exit(2) }
  const grades = loadGrades(gradeFiles)
  let items = []
  let unwritten = []
  const keyFile = opt(args, 'key')
  const hRows = opt(args, 'harness-rows')
  if (keyFile) {
    const key = JSON.parse(readFileSync(keyFile, 'utf8'))
    for (const [id, gs] of grades) { const k = key[id]; if (k?.slice) items.push({ id, ...pool(gs), slice: k.slice }) }
    const rep = opt(args, 'report') ? JSON.parse(readFileSync(opt(args, 'report'), 'utf8')) : null
    unwritten = (rep?.unwritten_slices ?? []).map((u) => ({ slice: u.slice, outcome: u.outcome }))
  } else if (hRows) {
    const { loadPanelFixture } = await import('../ops/panelFixture.mjs')
    const fx = loadPanelFixture()
    // Several passes (comma list): one row per request (its slice depends only on the request).
    const byN = new Map()
    for (const f of hRows.split(',')) for (const r of JSON.parse(readFileSync(f, 'utf8'))) if (r.script_text && !byN.has(r.n)) byN.set(r.n, r)
    for (const r of byN.values()) {
      const gs = grades.get(`${r.batch}:${r.n}`)
      if (gs) items.push({ id: `${r.batch}:${r.n}`, ...pool(gs), slice: sliceOfHarness(r, fx.requests[r.n]) })
    }
    const allFile = opt(args, 'rows-all')
    if (allFile) for (const f of allFile.split(',')) for (const r of JSON.parse(readFileSync(f, 'utf8'))) if (!r.script_text) unwritten.push({ slice: sliceOfHarness({ creator: r.creator, goal: r.goal, secs: { sprint: 30, standard: 60, deep: 90 }[fx.requests[r.n]?.profile] ?? 60 }, fx.requests[r.n]), outcome: r.stop ? 'asked' : 'error' })
  } else { console.error('need --key or --harness-rows'); process.exit(2) }
  const md = sliceReport(items, unwritten, { title: opt(args, 'title') ?? 'Score per slice' })
  if (opt(args, 'out')) writeFileSync(opt(args, 'out'), md + '\n')
  console.log(md)
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
