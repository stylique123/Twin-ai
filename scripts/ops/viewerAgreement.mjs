// PRACTICE VIEWER vs THE OWNER'S BLIND READ (Lane C, step 0: measuring only).
//
//   node scripts/ops/viewerAgreement.mjs --csv=<blind-scores.csv> --scripts=<scripts.json> [--csv=... --scripts=...]
//   node scripts/ops/viewerAgreement.mjs --selftest
//
// scripts.json: [{ id, lines: [..spoken lines..], material: [..her items..] }]
// The CSV's id column (id | script | script_id | blind_id) matches scripts.json ids;
// its score column is the first of craft | overall | score | rating.
// Prints COUNTS ONLY: n, Pearson r, mean absolute gap, bias, whether the gate
// (r >= 0.5 and gap <= 0.5) is met, and where it disagrees (by dimension).
// Never prints script text. Offline: no network, no model call.
//
// Reuse: judgeAgreement.agreement (r, bias), panelBlindPack.supportScore (trace),
// practiceViewer.viewerSheet (the sheet, bundled from the shared source).
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { agreement } from './judgeAgreement.mjs'
import { supportScore } from './panelBlindPack.mjs'

export const GATE = { r: 0.5, gap: 0.5 }

async function loadSheet() {
  const dir = mkdtempSync(join(tmpdir(), 'viewer-'))
  const out = join(dir, 'practiceViewer.bundle.mjs')
  const src = new URL('../../packages/shared/src/script/practiceViewer.ts', import.meta.url).pathname
  execFileSync('npx', ['esbuild', src, '--bundle', '--format=esm', '--platform=node', `--outfile=${out}`, '--log-level=warning'], { stdio: 'inherit' })
  return import(out)
}

export function parseCsv(text) {
  const rows = []
  let row = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c; continue }
    if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const [head = [], ...body] = rows.filter((r) => r.some((x) => x.trim()))
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])))
}

export function ownerScores(rows) {
  if (!rows.length) return new Map()
  const keys = Object.keys(rows[0])
  const idK = keys.find((k) => /^(id|script|script_id|blind_id)$/i.test(k))
  const scK = ['craft', 'overall', 'score', 'rating'].map((w) => keys.find((k) => k.toLowerCase().includes(w))).find(Boolean)
  if (!idK || !scK) throw new Error(`CSV needs an id column and a score column; found: ${keys.join(', ')}`)
  const m = new Map()
  for (const r of rows) {
    const v = r[scK] === '' ? NaN : Number(r[scK])
    if (r[idK] && Number.isFinite(v)) m.set(String(r[idK]), [...(m.get(String(r[idK])) ?? []), v])
  }
  // Read twice: the owner's score is the mean of her reads.
  return new Map([...m].map(([k, vs]) => [k, vs.reduce((a, b) => a + b, 0) / vs.length]))
}

/** Counts only. pairs: [{ owner, sheet }]. */
export function report(pairs) {
  const a = agreement(pairs.map((p) => [p.owner, p.sheet.raw]))
  const gap = pairs.length ? Math.round((pairs.reduce((s, p) => s + Math.abs(p.sheet.raw - p.owner), 0) / pairs.length) * 100) / 100 : null
  const off = pairs.filter((p) => Math.abs(p.sheet.raw - p.owner) >= 1)
  const lowest = (s) => ['hook', 'shape', 'ladder', 'trace'].reduce((m, k) => (s[k] < s[m] ? k : m), 'hook')
  const by = (xs) => xs.reduce((o, p) => ({ ...o, [lowest(p.sheet)]: (o[lowest(p.sheet)] ?? 0) + 1 }), {})
  return {
    n: a.n, r: a.r, gap, bias: a.bias,
    meets: a.r !== null && a.r >= GATE.r && gap !== null && gap <= GATE.gap,
    disagree: off.length,
    viewer_higher: off.filter((p) => p.sheet.raw > p.owner).length,
    viewer_lower: off.filter((p) => p.sheet.raw < p.owner).length,
    // For the disagreements: the sheet's weakest dimension (where it and the owner part ways).
    weakest_dimension_when_viewer_higher: by(off.filter((p) => p.sheet.raw > p.owner)),
    weakest_dimension_when_viewer_lower: by(off.filter((p) => p.sheet.raw < p.owner)),
  }
}

export function scorePairs(sheetFn, owner, scripts) {
  const out = []
  for (const s of scripts) {
    const o = owner.get(String(s.id))
    if (!Number.isFinite(o)) continue
    const lines = (s.lines ?? []).map(String)
    const support = lines.map((l) => supportScore(l, (s.material ?? []).map(String)))
    out.push({ owner: o, sheet: sheetFn({ lines, support }) })
  }
  return out
}

const argAll = (name) => process.argv.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3))

if (process.argv.includes('--selftest')) {
  const rows = parseCsv('id,craft\na,3\na,4\nb,2\n"c",5\n')
  const m = ownerScores(rows)
  if (m.get('a') !== 3.5 || m.get('b') !== 2 || m.get('c') !== 5) { console.error('FAIL csv', [...m]); process.exit(1) }
  const r = report([1, 2, 3, 4, 5].map((v) => ({ owner: v, sheet: { raw: v + 0.2, hook: 1, shape: 1, ladder: 1, trace: 1 } })))
  if (r.r !== 1 || r.gap !== 0.2 || !r.meets || r.disagree !== 0) { console.error('FAIL report', r); process.exit(1) }
  console.log('viewerAgreement selftest: OK')
} else if (argAll('csv').length) {
  const csvs = argAll('csv'), scriptsFiles = argAll('scripts')
  if (csvs.length !== scriptsFiles.length) { console.error('Give one --scripts per --csv, in the same order.'); process.exit(2) }
  const { viewerSheet } = await loadSheet()
  const all = []
  csvs.forEach((c, i) => {
    const pairs = scorePairs(viewerSheet, ownerScores(parseCsv(readFileSync(c, 'utf8'))), JSON.parse(readFileSync(scriptsFiles[i], 'utf8')))
    all.push(...pairs)
    console.log(JSON.stringify({ set: c.split('/').pop(), ...report(pairs) }))
  })
  if (csvs.length > 1) console.log(JSON.stringify({ set: 'pooled', ...report(all) }))
  const outArg = argAll('out')[0]
  if (outArg) writeFileSync(outArg, JSON.stringify(report(all)))
}
