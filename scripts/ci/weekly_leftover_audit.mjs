#!/usr/bin/env node
// WEEKLY FULL AUDIT (owner, 13 Dec 2026: "Re-run the full audit once a week and
// treat anything new as a bug"). Run by .github/workflows/weekly-leftover-audit.yml.
//
// Two parts:
//  1. Code: scripts/ci/reach_map.mjs --report, compared with the known list in
//     scripts/ci/reach_baseline.json. Anything not in the list is NEW.
//  2. Prod (read-only, optional): pg_stat counts per table, read with the same
//     read-only Management API query deploy-drift uses. A table that the reach
//     map calls dead but is still being written, or a table that has gained rows
//     with no reader, is NEW. A table with 0 rows ever that is not in the known
//     list is NEW (built, never used).
//
//   node scripts/ci/weekly_leftover_audit.mjs --report r.json [--prod pgstat.json] --out body.md
// Exit 0 always; the workflow opens or updates the issue from body.md and
// reads NEW_COUNT from the last line of stdout.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const arg = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null }
const report = JSON.parse(readFileSync(arg('--report'), 'utf8'))
const baseline = JSON.parse(readFileSync(new URL('./reach_baseline.json', import.meta.url), 'utf8'))
const known = new Set(baseline.keys)
const knownEmpty = new Set(baseline.prodEmptyTables || [])
const key = (i) => `${i.cls}|${i.unit}|${i.cls === 'switch' || i.cls === 'test-split' ? i.at.split(':')[0] : ''}`

const fresh = report.items.filter((i) => !known.has(key(i)))
const gone = [...known].filter((k) => !report.items.some((i) => key(i) === k))

let prodRows = []
const prodPath = arg('--prod')
if (prodPath && existsSync(prodPath)) {
  try {
    const raw = JSON.parse(readFileSync(prodPath, 'utf8'))
    prodRows = Array.isArray(raw) ? raw : raw.result || []
  } catch { prodRows = [] }
}
const prodNew = []
if (prodRows.length) {
  const dead = new Map(report.items.filter((i) => /^table-no-/.test(i.cls)).map((i) => [i.unit, i.cls]))
  for (const r of prodRows) {
    const t = r.relname
    if (Number(r.n_tup_ins) === 0 && Number(r.n_live_tup) === 0 && !knownEmpty.has(t)) prodNew.push(`\`${t}\`: 0 rows ever (built, never used)`)
    if (dead.get(t) === 'table-no-reader' && Number(r.n_live_tup) > 0 && !known.has(`table-no-reader|${t}|`)) prodNew.push(`\`${t}\`: ${r.n_live_tup} rows written, read by nothing`)
  }
}

const total = fresh.length + prodNew.length
const byCls = {}
for (const i of fresh) (byCls[i.cls] ||= []).push(i)
const lines = [
  `<!-- leftover-fingerprint: ${[...fresh.map(key), ...prodNew].sort().join(';').length}:${total} -->`,
  `## Weekly leftover audit`,
  '',
  total === 0
    ? 'Nothing new this week. Every leftover is on the known list with an owner.'
    : `**${total} new leftover(s).** Owner rule: one flow, replace don't add. Each one is a bug: wire it to a reader, delete the old copy, or remove the test-only switch.`,
  '',
  `Code: ${report.meta.srcFiles} source files, ${report.meta.reachedSrc} reached, ${report.meta.tables} tables, ${report.meta.sqlFunctions} SQL functions. Known list: ${known.size} (${gone.length} now gone, lower it with \`node scripts/ci/reach_map.mjs --update\`).`,
  '',
]
for (const [cls, items] of Object.entries(byCls)) {
  lines.push(`### ${cls} (${items.length})`)
  for (const i of items.slice(0, 40)) lines.push(`- \`${i.unit}\` at ${i.at}`)
  if (items.length > 40) lines.push(`- …and ${items.length - 40} more (see the run's artifact)`)
  lines.push('')
}
if (prodNew.length) { lines.push('### Production tables (read-only counts)'); for (const l of prodNew) lines.push(`- ${l}`); lines.push('') }
if (!prodRows.length) lines.push('_Production counts were not read this run (no token or the query failed)._')
writeFileSync(arg('--out'), lines.join('\n') + '\n')
console.log(`NEW_COUNT=${total}`)
