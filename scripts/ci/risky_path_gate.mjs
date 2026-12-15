// risky-path-gate: a path-filtered merge gate that is NEVER pending.
//
// A PR that touches a risky path (migrations, editor edge functions, worker,
// staging workflows and harness) may merge only when a `staging-integration` run concluded
// `success` at the PR's exact head SHA. Anything else is a FAILURE with a
// message saying how to fix it -- never a pending/expected state.
// Since 12 Dec every changed path is risky (EVERY_PR); an empty diff passes.
//
//   node scripts/ci/risky_path_gate.mjs --selftest
//   node scripts/ci/risky_path_gate.mjs --files changed.txt [--runs runs.json]
//     prints JSON {conclusion, title, summary, risky:[...]} and exits 0 on
//     success, 1 on failure. Without --runs, a risky diff is judged against an
//     empty run list (i.e. fails).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// OWNER RULE, 12 Dec 2026 (replaces the 10 Dec "staging only where staging
// tests the change" rule): the whole creator loop is tested for EVERY PR.
// full-loop-check now covers Create, the writer, money, the worker jobs and a
// real browser run, so every changed file needs a green full-loop-check (or a
// staging-integration run) at the PR's exact head before it merges.
export const EVERY_PR = true
// Kept for the record and for the workflow's mirror --check: these were the
// only risky paths under the 10 Dec rule.
export const RISKY_PATTERNS = Object.freeze([
  /^supabase\/migrations\//,
  /^supabase\/functions\/(?:source-asset|start-editor-v2|editor-output|ci-bootstrap)\//,
  /^supabase\/functions\/_shared\/serviceKey\.ts$/, // imported by the editor functions
  /^worker\//,
  /^\.github\/workflows\/staging-[^/]*$/,
  /^scripts\/staging-integration\//,
  /^\.github\/workflows\/full-loop-check\.yml$/,
  /^scripts\/full-loop\//,
])

// A PR's full-loop-check runs THAT PR's copy of the check. So a PR that edits
// the fast check itself cannot vouch for itself with it: only a
// staging-integration run counts as evidence for these files.
export const FAST_CHECK_FILES = Object.freeze([
  /^\.github\/workflows\/full-loop-check\.yml$/,
  /^scripts\/full-loop\//,
])

// OWNER RULE, 10 Dec 2026: writer changes merge on CI green plus a prod check,
// with no staging run. The worker keeps a GENERATED copy of the shared writer
// (scripts/ci/generate_shared_pilot_core.mjs writes it from
// packages/shared/src/script/finalWriter.ts), so a writer change always touches
// worker/. That copy is not hand-written worker code: it is exempt here ONLY
// because the workflow re-runs the BASE branch's generator with --check on the
// head tree whenever an exempt mirror is in the diff, and fails if the copy is
// not byte-for-byte what the source generates. Any other worker file stays risky.
export const GENERATED_MIRRORS = Object.freeze([
  'worker/src/generated/finalWriter.ts',
])

// OWNER RULE (staging only where staging tests the change), 10 Dec 2026: a
// worker TEST file never runs on the worker; staging-integration does not run
// the worker's vitest suite, so a staging run there buys no evidence. CI runs
// these tests in the `worker` job. Only `*.test.ts` files directly under a
// __tests__ folder are exempt; fixtures and every other worker path stay risky.
export function isWorkerTest(path) {
  return /^worker\/src\/(?:[^/]+\/)*__tests__\/(?:[^/]+\/)*[^/]+\.test\.ts$/.test(String(path).trim().replace(/^\.\//, ''))
}

export function isGeneratedMirror(path) {
  return GENERATED_MIRRORS.includes(String(path).trim().replace(/^\.\//, ''))
}

export function isRisky(path) {
  const p = String(path).trim().replace(/^\.\//, '')
  if (p === '') return false
  if (EVERY_PR) return true
  return !isGeneratedMirror(p) && !isWorkerTest(p) && RISKY_PATTERNS.some((re) => re.test(p))
}

export function mirrorsIn(files) {
  return (Array.isArray(files) ? files : []).map((f) => String(f).trim()).filter(isGeneratedMirror)
}

export function riskyFiles(files) {
  return files.map((f) => String(f).trim()).filter(Boolean).filter(isRisky)
}

export const HOW_TO =
  'Fast path: full-loop-check runs on this PR by itself (about 10 min, a throwaway copy ' +
  'built from every migration, editor phases 1-8 included); when it is green at this head ' +
  'the gate passes. Slow path, still accepted: run staging-integration on this head: Actions -> staging-integration -> "Run workflow", ' +
  'choose this PR\'s branch (the ci-bootstrap credential gate only answers on main and ' +
  'rebuild/editor-v2-* refs, so the branch must be one of those), or push to a ' +
  'rebuild/editor-v2-* branch. When it succeeds, this gate re-evaluates automatically ' +
  '(workflow_run); or run the risky-path-gate workflow by hand with the PR number.'

/** Decision table. files: string[]; runs: Actions API workflow-runs objects (or null). */
export function decide({ files, runs, headSha }) {
  if (!Array.isArray(files)) {
    return { conclusion: 'failure', title: 'Could not enumerate changed files', summary: 'Failing closed: unknown diff.', risky: [] }
  }
  const risky = riskyFiles(files)
  if (risky.length === 0) {
    return { conclusion: 'success', title: 'Not risky', summary: `No risky paths among ${files.length} changed file(s).`, risky }
  }
  const editsFastCheck = files.some((f) => FAST_CHECK_FILES.some((re) => re.test(f)))
  const list = (Array.isArray(runs) ? runs : []).filter(
    (r) => r && (!headSha || r.head_sha === headSha)
      && !(editsFastCheck && r.name === 'full-loop-check'),
  )
  const ok = list.find((r) => r.status === 'completed' && r.conclusion === 'success')
  const head = `${risky.length} risky file(s): ${risky.slice(0, 20).join(', ')}${risky.length > 20 ? ', ...' : ''}`
  if (ok) {
    const which = ok.name || 'staging-integration'
    return { conclusion: 'success', title: `Risky, ${which} passed at this head`, summary: `${head}\nEvidence: ${ok.html_url || ok.id}`, risky }
  }
  const inflight = list.some((r) => r.status !== 'completed')
  const why = list.length === 0
    ? 'No full-loop-check or staging-integration run exists at this head.'
    : inflight
      ? 'A full-loop-check or staging-integration run at this head is still in progress (gate re-evaluates when it completes).'
      : `full-loop-check / staging-integration at this head concluded: ${[...new Set(list.map((r) => r.conclusion))].join(', ')}.`
  return { conclusion: 'failure', title: 'Risky paths need a green full-loop-check or staging-integration at this head', summary: `${head}\n${why}\n${HOW_TO}`, risky }
}

function selftest() {
  let n = 0
  const eq = (a, b, m) => { n++; if (a !== b) { console.error(`FAIL: ${m}: got ${a}, want ${b}`); process.exit(1) } }
  const cls = {
    'supabase/migrations/20260101_x.sql': true,
    'supabase/functions/source-asset/index.ts': true,
    'supabase/functions/start-editor-v2/index.ts': true,
    'supabase/functions/editor-output/index.ts': true,
    'supabase/functions/ci-bootstrap/index.ts': true,
    'supabase/functions/_shared/serviceKey.ts': true,
    'supabase/functions/_shared/postCalendar.ts': false,
    'worker/src/main.ts': true,
    'worker/src/generated/finalWriter.ts': false,
    './worker/src/generated/finalWriter.ts': false,
    'worker/src/generated/inventionGate.ts': true,
    'worker/src/generated/finalWriter.ts.bak': true,
    'worker/src/__tests__/the-angle-she-picks.test.ts': false,
    './worker/src/__tests__/every-fact-knows-what-it-is-for.test.ts': false,
    'worker/src/jobs/__tests__/voice.test.ts': false,
    'worker/src/__tests__/fixtures/panel.json': true,
    'worker/src/__tests__/helpers.ts': true,
    'worker/src/main.test.ts': true,
    'worker/src/jobs/voice.ts': true,
    'worker/package.json': true,
    '.github/workflows/staging-integration.yml': true,
    '.github/workflows/staging-cleanup.yml': true,
    'scripts/staging-integration/phase2.mjs': true,
    'supabase/functions/generate-blueprint/index.ts': false,
    'supabase/functions/billing-webhook/index.ts': false,
    'supabase/functions/social/index.ts': false,
    '.github/workflows/pr-checks.yml': false,
    'apps/web/src/pages/Billing.tsx': false,
    'docs/README.md': false,
    'scripts/ci/risky_path_gate.mjs': false,
    'apps/web/src/components/Button.tsx': false,
    'packages/shared/src/index.ts': false,
    'supabase/config.toml': false,
    'workers.md': false,
    '': false,
  }
  for (const p of Object.keys(cls)) eq(isRisky(p), p.trim() !== '', `isRisky(${p}) (every PR)`)
  const S = 'a'.repeat(40)
  const T = 'b'.repeat(40)
  const ok = { head_sha: S, status: 'completed', conclusion: 'success', id: 1 }
  const bad = { head_sha: S, status: 'completed', conclusion: 'failure', id: 2 }
  const run = { head_sha: S, status: 'in_progress', conclusion: null, id: 3 }
  const other = { head_sha: T, status: 'completed', conclusion: 'success', id: 4 }
  const R = ['worker/a.ts']
  const table = [
    [{ files: ['docs/a.md'], runs: [] }, 'failure', 'every PR needs the full check, docs too'],
    [{ files: [], runs: null }, 'success', 'empty diff'],
    [{ files: null, runs: [ok] }, 'failure', 'unknown diff fails closed'],
    [{ files: R, runs: [] }, 'failure', 'risky, no run'],
    [{ files: R, runs: null }, 'failure', 'risky, runs unknown'],
    [{ files: R, runs: [bad] }, 'failure', 'risky, failed run'],
    [{ files: R, runs: [run] }, 'failure', 'risky, in progress is red not pending'],
    [{ files: R, runs: [bad, ok] }, 'success', 'risky, any success at head'],
    [{ files: R, runs: [other] }, 'failure', 'success on another SHA does not count'],
  ]
  for (const [inp, want, m] of table) {
    const d = decide({ ...inp, headSha: S })
    eq(d.conclusion, want, m)
    eq(['success', 'failure'].includes(d.conclusion), true, `${m}: never pending`)
  }
  eq(decide({ files: ['worker/src/generated/finalWriter.ts', 'packages/shared/src/script/finalWriter.ts'], runs: [], headSha: S }).conclusion, 'failure', 'a writer change needs the full check')
  eq(decide({ files: ['worker/src/generated/finalWriter.ts', 'worker/src/main.ts'], runs: [], headSha: S }).conclusion, 'failure', 'mirror does not excuse other worker files')
  eq(decide({ files: ['worker/src/__tests__/a.test.ts', 'supabase/functions/generate-blueprint/index.ts'], runs: [], headSha: S }).conclusion, 'failure', 'writer and test changes need the full check')
  eq(decide({ files: ['apps/web/src/pages/v2/V2Create.tsx'], runs: [{ head_sha: S, status: 'completed', conclusion: 'success', id: 9, name: 'full-loop-check' }], headSha: S }).conclusion, 'success', 'a screen change passes on a green full-loop-check')
  eq(decide({ files: ['worker/src/__tests__/a.test.ts', 'worker/src/main.ts'], runs: [], headSha: S }).conclusion, 'failure', 'a worker test does not excuse worker code')
  eq(mirrorsIn(['worker/src/generated/finalWriter.ts', 'docs/a.md']).length, 1, 'mirrorsIn finds the mirror')
  eq(decide({ files: R, runs: [], headSha: S }).summary.includes('staging-integration on this head'), true, 'how-to message')
  eq(decide({ files: R, runs: [], headSha: S }).summary.includes('full-loop-check'), true, 'how-to names the fast path')
  const fast = { head_sha: S, status: 'completed', conclusion: 'success', id: 9, name: 'full-loop-check' }
  eq(decide({ files: ['worker/src/main.ts'], runs: [fast], headSha: S }).conclusion, 'success', 'a green full-loop-check at head is evidence')
  eq(decide({ files: ['worker/src/main.ts'], runs: [{ ...fast, head_sha: T }], headSha: S }).conclusion, 'failure', 'full-loop-check at another head is not')
  eq(decide({ files: ['scripts/full-loop/up.sh'], runs: [fast], headSha: S }).conclusion, 'failure', 'a PR editing the fast check cannot vouch for itself with it')
  eq(decide({ files: ['scripts/full-loop/up.sh'], runs: [fast, ok], headSha: S }).conclusion, 'success', 'staging-integration still counts for it')
  console.log(`risky_path_gate selftest: ${n} assertions OK`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2)
  if (args.includes('--selftest')) { selftest(); process.exit(0) }
  const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined }
  let files = null
  try { files = readFileSync(arg('--files'), 'utf8').split('\n') } catch { files = null }
  let runs = null
  if (arg('--runs')) {
    try { const j = JSON.parse(readFileSync(arg('--runs'), 'utf8')); runs = Array.isArray(j.workflow_runs) ? j.workflow_runs : null } catch { runs = null }
  }
  if (args.includes('--mirrors')) { console.log(mirrorsIn(files).join('\n')); process.exit(0) }
  const d = decide({ files, runs, headSha: arg('--head') })
  console.log(JSON.stringify(d))
  process.exit(d.conclusion === 'success' ? 0 : 1)
}
