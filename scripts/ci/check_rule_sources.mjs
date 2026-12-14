#!/usr/bin/env node
// ONE SOURCE PER WRITER RULE (owner, 14 Dec: "replace, don't add"; clash map A1/A2, prompt clash C16).
//
// A rule or a limit typed in two places drifts: the writer was told one length,
// the check measured another, and a dead second copy of the prompt rules said
// the opposite of the live one. Each check below names the ONE source, and every
// other copy is either gone or held to it here. A later clash fix adds its check
// to CHECKS (PR #1524 adds post limits / upload rules the same way).
//
//   node scripts/ci/check_rule_sources.mjs            run all checks
//   node scripts/ci/check_rule_sources.mjs --selftest prove each check can fail
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = process.cwd()
const read = (p) => readFileSync(join(ROOT, p), 'utf8')

function walk(dir, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    if (name === 'node_modules' || name === '__tests__' || name.startsWith('.')) continue
    const p = join(dir, name)
    const st = statSync(join(ROOT, p))
    if (st.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx|mjs)$/.test(name) && !/\.(test|spec)\.(ts|tsx|mjs)$/.test(name)) out.push(p)
  }
  return out
}
/** Writer code: shared source, edge functions (generated mirrors excluded: the generator holds them), web. */
const writerFiles = () => [
  ...walk('packages/shared/src'),
  ...walk('supabase/functions').filter((p) => !p.startsWith('supabase/functions/_shared/')),
  ...walk('apps/web/src'),
]

// ── A2. THE PICKABLE LENGTHS ─────────────────────────────────────────────────
// Source: PICKABLE_SECONDS in packages/shared/src/script/durationContract.ts.
// Allowed copies: the edge inline twin (its parity test holds it) and the
// createFlowV1 request check (mirrored to the edge by the generator). Any other
// literal list of lengths is a second source.
const PICK_SOURCE = 'packages/shared/src/script/durationContract.ts'
const PICK_COPIES = new Set([
  'supabase/functions/generate-blueprint/index.ts',
  'packages/shared/src/script/createFlowV1.ts',
])
function pickable(files, src) {
  const m = src(PICK_SOURCE).match(/export const PICKABLE_SECONDS = \[([\d,\s]+)\] as const/)
  if (!m) return [`${PICK_SOURCE}: PICKABLE_SECONDS not found`]
  const want = m[1].replace(/\s/g, '')
  const errs = []
  const LIST = /\[\s*(\d{2})\s*,\s*(\d{2})\s*,\s*(\d{2})\s*\]/g
  for (const f of files) {
    if (f === PICK_SOURCE) continue
    const text = src(f)
    for (const x of text.matchAll(LIST)) {
      const got = `${x[1]},${x[2]},${x[3]}`
      // Only lists of video lengths: start at 15-45 s, rise, end at 60-120 s.
      const [a, b, c] = [x[1], x[2], x[3]].map(Number)
      if (!(a >= 15 && a <= 45 && b > a && c > b && c >= 60 && c <= 120)) continue
      const line = text.slice(0, x.index).split('\n').length
      if (!PICK_COPIES.has(f)) errs.push(`${f}:${line}: a second list of lengths [${got}]. Import PICKABLE_SECONDS from durationContract.`)
      else if (got !== want) errs.push(`${f}:${line}: lengths [${got}] differ from PICKABLE_SECONDS [${want}].`)
    }
  }
  return errs
}

// ── A1. ONE WORD BAND AND ONE LENGTH PICKER ──────────────────────────────────
// Source: packages/shared/src/script/beatBudgets.ts: SCRIPT_WORDS_PER_MINUTE,
// WORD_BAND_FLOOR / WORD_BAND_CEIL, wordBand(), bandSeconds() (owner, 14 Dec;
// winner = the band the live final writer is told). Before, one 60 s script had
// five word ranges (writer 119-154, QC 90-145, fallback brief 150 wpm ±20%,
// after-check 2 words/s, pacing 50-160) and three seconds→profile pickers.
const BAND_SOURCE = 'packages/shared/src/script/beatBudgets.ts'
const BAND_COPIES = [
  [/\bFINAL_WORDS_PER_SECOND\b/, 'a words-per-second rate (use wordBand)'],
  [/\b(?:DURATION_)?TOLERANCE(?:_INLINE)?\s*=\s*0?\.\d/, 'a second length tolerance (use WORD_BAND_FLOOR/CEIL)'],
  [/\b(?:floor|min|minWords)\s*:\s*\d{2,3}\s*,\s*(?:max|maxWords)\s*:\s*\d{2,3}\s*,\s*target\s*:\s*\d{2,3}/, 'a literal word range table (use wordBand)'],
  [/\bwords\s*:\s*(?:70|140|210)\s*,\s*seconds\s*:/, 'literal profile word counts (use wordBand)'],
  [/\(\s*\w+\s*\/\s*60\s*\)\s*\*\s*(?:NATURAL_WPM_INLINE|WPM_PRESETS\[\w+\])/, 'a script word budget from the teleprompter rate (use wordBand)'],
  [/<=\s*\(?\s*software\s*\?\s*35\s*:\s*40\s*\)?|\b(?:n|s|sec)\s*<=\s*35\s*\?\s*'sprint'/, 'a second seconds→length picker (use bandSeconds)'],
]
function band(files, src) {
  const errs = []
  if (!/export function wordBand\(/.test(src(BAND_SOURCE)) || !/export function bandSeconds\(/.test(src(BAND_SOURCE))) errs.push(`${BAND_SOURCE}: wordBand / bandSeconds missing`)
  for (const f of files) {
    if (f === BAND_SOURCE) continue
    const text = src(f)
    for (const [re, what] of BAND_COPIES) {
      const m = re.exec(text)
      if (m) errs.push(`${f}:${text.slice(0, m.index).split('\n').length}: ${what}.`)
    }
  }
  return errs
}

// ── C16. ONE SET OF WRITER RULES IN THE BEAT PLAN ───────────────────────────
// Source: renderWidePlan in finalWriter.ts (the live plan: the edge always
// widens first). renderBeatPlan only delegates to it; the old non-wide rule set
// ("12 words or fewer" hook options, "to make it long enough") never returns.
const FW = 'packages/shared/src/script/finalWriter.ts'
function beatPlanRules(_files, src) {
  const text = src(FW)
  const i = text.indexOf('export function renderBeatPlan(')
  if (i < 0) return [`${FW}: renderBeatPlan not found`]
  const body = text.slice(i, text.indexOf('\n}\n', i))
  const errs = []
  if (/'[^'\n]*(?:HOW TO WRITE IT|LINE 1 IS THE HOOK|LENGTH:)/.test(body)) errs.push(`${FW}: renderBeatPlan carries its own writer rules again; it must only return renderWidePlan(plan).`)
  if (/12 words or fewer/.test(text)) errs.push(`${FW}: "12 words or fewer" is back; hook options follow the one rule (6 to 14 words).`)
  return errs
}

const CHECKS = [
  ['A2 pickable lengths', pickable],
  ['A1 one word band, one length picker', band],
  ['C16 one beat-plan rule set', beatPlanRules],
]

function run(files, src) {
  let bad = 0
  for (const [name, fn] of CHECKS) {
    const errs = fn(files, src)
    if (errs.length) { bad += errs.length; console.error(`✗ ${name}\n  ${errs.join('\n  ')}`) }
    else console.log(`✓ ${name}`)
  }
  return bad
}

if (process.argv.includes('--selftest')) {
  // Each check must fail on a planted second copy.
  const real = (p) => read(p)
  const planted = {
    'packages/shared/src/x/lengths.ts': 'export const L = [30, 60, 90]',
    'packages/shared/src/x/band.ts': 'export const T = { sprint: { floor: 55, max: 80, target: 65 } }',
  }
  const src = (p) => planted[p] ?? (p === FW ? real(FW).replace('export function renderBeatPlan(plan: BeatPlan): string {', "export function renderBeatPlan(plan: BeatPlan): string {\n  return ['LENGTH: x'].join('')") : real(p))
  const files = Object.keys(planted)
  const fails = CHECKS.map(([name, fn]) => [name, fn(files, src).length])
  const missed = fails.filter(([, n]) => n === 0)
  if (missed.length) { console.error(`selftest: these checks did not catch a planted copy: ${missed.map(([n]) => n).join(', ')}`); process.exit(1) }
  console.log(`selftest ok: ${CHECKS.length} checks each caught a planted copy`)
  process.exit(0)
}

const bad = run(writerFiles(), read)
if (bad) { console.error(`\n${bad} rule source problem(s). See the comment on each check in ${relative(ROOT, process.argv[1])}.`); process.exit(1) }
