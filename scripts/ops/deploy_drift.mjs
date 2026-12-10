// IS PRODUCTION RUNNING WHAT MAIN SAYS IT IS RUNNING?
//
// ⚠️ MERGED IS NOT DEPLOYED. This project has shipped code to main that never
// reached the website, the edge functions, the worker or the database: a
// deploy workflow failed at setup (#503, 24 Aug), an unclassified edge function
// blocked every edge deploy for days (30 Aug), and migrations are applied BY HAND
// (0292 was merged on 18 Oct and was still not applied on 10 Dec). Each time,
// main looked healthy. Nothing compared the live system with main.
//
// This does, for all four parts, and says in plain words what is behind:
//   web     — /version.json on the live site (written by apps/web/vite.config.ts)
//   edge    — every production function's last deploy time vs the last change
//   worker  — the commit baked into the running container (WORKER_GIT_SHA)
//   db      — the schema itself (tables, function bodies, named checks), plus
//             the migration ledger for files newer than the baseline
//
// READ-ONLY. This file reads files the workflow fetched and runs `git` on the
// checkout. It connects to nothing and changes nothing.
//
//   node scripts/ops/deploy_drift.mjs --selftest
//   node scripts/ops/deploy_drift.mjs --sql-probe   # schema query (bodies)
//   node scripts/ops/deploy_drift.mjs --sql-extra   # ledger + named checks
//   node scripts/ops/deploy_drift.mjs --check --dir <inputs> [--out report.md] [--json report.json]
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import {
  buildExpected, buildBodiesSql, diagnose, normBody, sha256, MIGRATIONS_DIR,
} from '../db-tests/migration-presence/probe.mjs'

export const CONFIG_PATH = 'scripts/ops/deploy_drift.config.json'
export const loadConfig = (p = CONFIG_PATH) => JSON.parse(readFileSync(p, 'utf8'))

// ── git, behind an adapter so the selftest can stand in for it ─────────────
export function realGit(main = 'HEAD') {
  const g = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  const log = (range, paths, extra = []) => {
    const out = g('log', '--format=%H%x09%cI%x09%s', ...extra, range, '--', ...paths)
    return out ? out.split('\n').map((l) => {
      const [sha, time, ...s] = l.split('\t')
      return { sha, time: Date.parse(time), subject: s.join('\t') }
    }) : []
  }
  return {
    main: () => g('rev-parse', main),
    isAncestor: (a) => { try { g('merge-base', '--is-ancestor', a, main); return true } catch { return false } },
    // Commits on main after `a` that touch `paths`, oldest first.
    commitsAfter: (a, paths) => log(`${a}..${main}`, paths, ['--reverse']),
    // Commits on main after a time that touch `paths`, oldest first.
    commitsSince: (ms, paths) => log(main, paths, ['--reverse', `--since=${new Date(ms).toISOString()}`]),
    lastTouch: (paths) => log(main, paths, ['-1'])[0] ?? null,
  }
}

const SHA = /^[0-9a-f]{40}$/
const minutes = (ms) => Math.round(ms / 60000)
const short = (c) => `${c.sha.slice(0, 8)} ${c.subject}`

/** behind → pending when every missing change is younger than the grace window. */
function behindOrPending(commits, now, graceMs) {
  const oldest = commits[0]
  return oldest && now - oldest.time < graceMs ? 'pending' : 'behind'
}

/** web and worker: a commit is live; is anything on main since then, in these paths? */
export function judgeCommitArea({ name, live, paths, git, now, graceMs }) {
  if (!live || !SHA.test(live)) {
    return { area: name, status: 'unknown', live: live || null, detail: `could not read which commit is live (${live || 'nothing returned'})`, commits: [] }
  }
  if (!git.isAncestor(live)) {
    return { area: name, status: 'behind', live, detail: `live commit ${live.slice(0, 8)} is not on main`, commits: [] }
  }
  const commits = git.commitsAfter(live, paths)
  if (!commits.length) return { area: name, status: 'ok', live, detail: `live ${live.slice(0, 8)} has everything main has`, commits }
  const status = behindOrPending(commits, now, graceMs)
  return {
    area: name, status, live, commits,
    detail: `${commits.length} merged change(s) not live yet, oldest ${minutes(now - commits[0].time)} min ago`,
  }
}

/** deploy-edge.yml is the one list of production functions; read it, never copy it. */
export function edgeListsFromWorkflow(text) {
  const grab = (name) => {
    const m = new RegExp(`\\b${name}="([^"]*)"`).exec(text)
    return m ? m[1].replace(/\\\s*\n/g, ' ').split(/\s+/).filter(Boolean) : null
  }
  return { prod: grab('PROD'), retired: grab('RETIRED') ?? [] }
}

/** edge: every production function must have been deployed after the last change. */
export function judgeEdge({ deployed, prod, retired, paths, git, now, graceMs }) {
  if (!Array.isArray(deployed) || !prod?.length) {
    return { area: 'edge', status: 'unknown', detail: 'could not read the deployed function list or the PROD list', commits: [] }
  }
  const at = new Map()
  for (const f of deployed) {
    const t = typeof f.updated_at === 'number' ? f.updated_at : Date.parse(f.updated_at)
    if (f.slug && String(f.status ?? 'ACTIVE').toUpperCase() === 'ACTIVE') at.set(f.slug, t)
  }
  const missing = prod.filter((s) => !at.has(s))
  const retiredLive = retired.filter((s) => at.has(s))
  const unknownLive = [...at.keys()].filter((s) => !prod.includes(s) && !retired.includes(s))
  const notes = []
  if (retiredLive.length) notes.push(`retired but still deployed (owner delete pending): ${retiredLive.join(', ')}`)
  if (unknownLive.length) notes.push(`deployed but in no list: ${unknownLive.join(', ')}`)
  const oldest = Math.min(...prod.filter((s) => at.has(s)).map((s) => at.get(s)))
  const last = git.lastTouch(paths)
  const commits = Number.isFinite(oldest) ? git.commitsSince(oldest, paths).filter((c) => c.time > oldest) : (last ? [last] : [])
  if (!missing.length && !commits.length) {
    return { area: 'edge', status: 'ok', detail: `all ${prod.length} production functions deployed after the last change`, commits, notes }
  }
  const status = commits.length ? behindOrPending(commits, now, graceMs) : 'behind'
  const parts = []
  if (missing.length) parts.push(`never deployed: ${missing.join(', ')}`)
  if (commits.length) parts.push(`${commits.length} merged change(s) newer than the oldest deploy`)
  return { area: 'edge', status, detail: parts.join('; '), commits, notes }
}

// ── database ────────────────────────────────────────────────────────────────
export function extraSql(config) {
  const checks = Object.entries(config.checks ?? {})
    .map(([file, sql]) => `'${file.replace(/'/g, "''")}', (${sql})`).join(',\n    ')
  return `select jsonb_build_object(
  'ledger', (select coalesce(jsonb_agg(jsonb_build_object('version', version, 'name', name)), '[]'::jsonb)
             from supabase_migrations.schema_migrations),
  'checks', jsonb_build_object(${checks ? `\n    ${checks}\n  ` : ''})
) as extra;`
}

/** A ledger row counts for a file by its number (db push) or by its name (MCP / dashboard apply). */
export function inLedger(file, ledger) {
  const stem = file.replace(/\.sql$/, '')
  const num = stem.match(/^(\d+)/)?.[1]
  const bare = stem.replace(/^\d+_/, '')
  return ledger.some((r) => r.version === num || r.name === stem || r.name === bare)
}

export function judgeDb({ probe, extra, config, expected }) {
  if (!probe || !extra || !Array.isArray(extra.ledger)) {
    return { area: 'db', status: 'unknown', detail: 'could not read the production schema or ledger', notApplied: [], held: [] }
  }
  // Accepted bodies: prod differs from the file in a way a person checked and
  // signed off. Pinned to prod's exact normalised body, so any later change
  // to that function still shows.
  const exp = { ...expected, functions: new Map(expected.functions) }
  for (const [key, a] of Object.entries(config.accepted_bodies ?? {})) {
    const want = exp.functions.get(key)
    const got = probe.functions?.[key]
    if (want && typeof got === 'string' && sha256(normBody(got)) === a.norm_sha256) {
      exp.functions.set(key, { ...want, normSha256: a.norm_sha256 })
    }
  }
  const d = diagnose(exp, probe)
  if (d.unreadable) return { area: 'db', status: 'unknown', detail: 'production schema answer was unreadable', notApplied: [], held: [] }
  const held = Object.keys(config.held_migrations ?? {})
  const failedChecks = Object.entries(extra.checks ?? {}).filter(([, ok]) => ok !== true).map(([f]) => f)
  const missingCheckAnswers = Object.keys(config.checks ?? {}).filter((f) => !(f in (extra.checks ?? {})))
  const surfaced = new Set([...exp.tables.values(), ...[...exp.functions.values()].map((v) => v.file)])
  const newer = (expected.files ?? []).filter((f) => f.slice(0, 4) > config.migration_baseline)
  const unproven = newer.filter((f) => !surfaced.has(f) && !(f in (config.checks ?? {})) && !inLedger(f, extra.ledger))
  const notApplied = [...new Set([...d.behind, ...failedChecks, ...missingCheckAnswers, ...unproven])]
    .filter((f) => !held.includes(f)).sort()
  const heldStill = held.filter((f) => d.behind.includes(f) || failedChecks.includes(f) || (newer.includes(f) && !inLedger(f, extra.ledger)))
  return {
    area: 'db',
    status: notApplied.length ? 'behind' : 'ok',
    detail: notApplied.length
      ? `${notApplied.length} merged migration(s) not applied to production`
      : 'every merged migration is applied (or held on purpose)',
    notApplied, held: heldStill, diag: d,
  }
}

// ── report ──────────────────────────────────────────────────────────────────
const ICON = { ok: '✅', pending: '⏳', behind: '❌', unknown: '❓' }
const WHAT = { web: 'Website (Vercel)', edge: 'Edge functions (Supabase)', worker: 'Worker (server)', db: 'Database migrations' }
const FIX = {
  web: 'Re-run the "deploy-production" workflow (Actions → deploy-production → Run workflow).',
  edge: 'Re-run the "Deploy edge functions" workflow.',
  worker: 'Re-run the "Deploy worker" workflow.',
  // NOT a plain `supabase db push`: production's ledger mostly records these
  // files under other version numbers (timestamps), so a bare push does not
  // line up with this tree. Apply exactly the files listed.
  db: 'Owner step: apply exactly these files to production, in number order (not a plain `supabase db push`; the prod ledger uses other version numbers).',
}

export function overall(results) {
  if (results.some((r) => r.status === 'behind' || r.status === 'unknown')) return 'fail'
  if (results.some((r) => r.status === 'pending')) return 'pending'
  return 'ok'
}

export function formatReport(results, mainSha) {
  const lines = [`Main is at \`${mainSha.slice(0, 8)}\`.`, '', '| Part | State | What |', '|---|---|---|']
  for (const r of results) lines.push(`| ${WHAT[r.area]} | ${ICON[r.status]} ${r.status} | ${r.detail} |`)
  for (const r of results) {
    const extra = []
    if (r.commits?.length) extra.push(...r.commits.slice(0, 15).map((c) => `- \`${short(c)}\``))
    if (r.notApplied?.length) {
      const why = (f) => {
        const d = r.diag
        if (!d) return ''
        const objs = [
          ...d.missingTables.filter((m) => m.file === f).map((m) => `table ${m.name} missing`),
          ...d.absentFunctions.filter((m) => m.file === f).map((m) => `${m.name}() missing`),
          ...d.staleFunctions.filter((m) => m.file === f).map((m) => `${m.name}() is an older version`),
        ]
        return objs.length ? ` (${objs.join(', ')})` : ''
      }
      extra.push(...r.notApplied.map((f) => `- \`${f}\`${why(f)}`))
    }
    if (r.notes?.length) extra.push(...r.notes.map((n) => `- note: ${n}`))
    if (r.held?.length) extra.push(...r.held.map((f) => `- held on purpose: \`${f}\``))
    if (!extra.length) continue
    lines.push('', `**${WHAT[r.area]}**${r.status === 'behind' || r.status === 'unknown' ? ` — fix: ${FIX[r.area]}` : ''}`, ...extra)
  }
  return lines.join('\n') + '\n'
}

/** The part of a report that should re-notify when it changes. */
export function fingerprint(results) {
  return sha256(JSON.stringify(results.filter((r) => r.status === 'behind' || r.status === 'unknown')
    .map((r) => [r.area, r.status, (r.commits ?? []).map((c) => c.sha), r.notApplied ?? []])))
}

// ── run ─────────────────────────────────────────────────────────────────────
const readJson = (p) => { try { return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null } catch { return null } }

/** The Management API answers `[{col: value}]`; value may be JSON or a JSON string. */
export function firstValue(answer) {
  const row = Array.isArray(answer) ? answer[0] : null
  if (!row || typeof row !== 'object') return null
  const v = Object.values(row)[0]
  if (typeof v === 'string') { try { return JSON.parse(v) } catch { return null } }
  return v ?? null
}

export function runCheck(dir, now = Date.now()) {
  const config = loadConfig()
  const git = realGit()
  const graceMs = config.grace_minutes * 60000
  const web = readJson(`${dir}/web.json`)
  const workerSha = existsSync(`${dir}/worker.txt`) ? readFileSync(`${dir}/worker.txt`, 'utf8').trim() : ''
  const { prod, retired } = edgeListsFromWorkflow(readFileSync('.github/workflows/deploy-edge.yml', 'utf8'))
  const results = [
    judgeCommitArea({ name: 'web', live: web?.commit, paths: config.web_paths, git, now, graceMs }),
    judgeEdge({ deployed: readJson(`${dir}/edge.json`), prod, retired, paths: config.edge_paths, git, now, graceMs }),
    judgeCommitArea({ name: 'worker', live: workerSha, paths: config.worker_paths, git, now, graceMs }),
    judgeDb({
      probe: firstValue(readJson(`${dir}/db_probe.json`)),
      extra: firstValue(readJson(`${dir}/db_extra.json`)),
      config, expected: buildExpected(MIGRATIONS_DIR),
    }),
  ]
  return { results, main: git.main() }
}

// ── selftest ────────────────────────────────────────────────────────────────
function selftest() {
  const fails = []
  const check = (n, c) => { if (!c) fails.push(n) }
  const now = Date.parse('2026-12-10T15:00:00Z')
  const min = 60000
  const A = 'a'.repeat(40)
  const c = (sha, agoMin, subject = 'x') => ({ sha: sha.padEnd(40, '0'), time: now - agoMin * min, subject })
  const fakeGit = ({ after = [], since = [], ancestor = true, last = null } = {}) => ({
    main: () => 'f'.repeat(40), isAncestor: () => ancestor,
    commitsAfter: () => after, commitsSince: () => since, lastTouch: () => last,
  })
  const g = 30 * min

  check('web: nothing newer is ok', judgeCommitArea({ name: 'web', live: A, paths: [], git: fakeGit(), now, graceMs: g }).status === 'ok')
  check('web: an old missed change is BEHIND',
    judgeCommitArea({ name: 'web', live: A, paths: [], git: fakeGit({ after: [c('b', 90)] }), now, graceMs: g }).status === 'behind')
  check('web: a change merged 5 min ago is pending, not a false alarm',
    judgeCommitArea({ name: 'web', live: A, paths: [], git: fakeGit({ after: [c('b', 5)] }), now, graceMs: g }).status === 'pending')
  check('web: no version file is UNKNOWN, never ok',
    judgeCommitArea({ name: 'web', live: 'unknown', paths: [], git: fakeGit(), now, graceMs: g }).status === 'unknown')
  check('worker: a live commit not on main is behind',
    judgeCommitArea({ name: 'worker', live: A, paths: [], git: fakeGit({ ancestor: false }), now, graceMs: g }).status === 'behind')

  const wf = 'PROD="admin billing \\\n                social"\n RETIRED="pilot-start"\n'
  const lists = edgeListsFromWorkflow(wf)
  check('edge lists are read from deploy-edge.yml, across line breaks', lists.prod.join() === 'admin,billing,social' && lists.retired.join() === 'pilot-start')
  const real = edgeListsFromWorkflow(readFileSync('.github/workflows/deploy-edge.yml', 'utf8'))
  check('the real deploy-edge.yml PROD list parses', real.prod?.length > 10 && real.prod.includes('generate-blueprint'))
  const dep = (t) => ['admin', 'billing', 'social'].map((slug) => ({ slug, status: 'ACTIVE', updated_at: now - t * min }))
  check('edge: deployed after the last change is ok',
    judgeEdge({ deployed: dep(10), prod: lists.prod, retired: [], paths: [], git: fakeGit({ since: [] }), now, graceMs: g }).status === 'ok')
  check('edge: a change older than every deploy-time + grace is BEHIND',
    judgeEdge({ deployed: dep(120), prod: lists.prod, retired: [], paths: [], git: fakeGit({ since: [c('b', 60)] }), now, graceMs: g }).status === 'behind')
  check('edge: a production function never deployed is BEHIND',
    judgeEdge({ deployed: dep(10).slice(0, 2), prod: lists.prod, retired: [], paths: [], git: fakeGit(), now, graceMs: g }).status === 'behind')
  check('edge: an unreadable list is UNKNOWN',
    judgeEdge({ deployed: null, prod: lists.prod, retired: [], paths: [], git: fakeGit(), now, graceMs: g }).status === 'unknown')
  const notes = judgeEdge({ deployed: [...dep(10), { slug: 'pilot-start', status: 'ACTIVE', updated_at: now }], prod: lists.prod, retired: ['pilot-start'], paths: [], git: fakeGit(), now, graceMs: g })
  check('edge: a retired function still deployed is a note, not a failure', notes.status === 'ok' && notes.notes.join().includes('pilot-start'))

  const ledger = [{ version: '0309', name: 'x' }, { version: '20261207185050', name: '0304_a_job' }, { version: '1', name: 'shadow_runs' }]
  check('ledger: matched by number (db push)', inLedger('0309_whatever.sql', ledger))
  check('ledger: matched by full name (MCP apply)', inLedger('0304_a_job.sql', ledger))
  check('ledger: matched by bare name', inLedger('0290_shadow_runs.sql', ledger))
  check('ledger: absent is absent', !inLedger('0310_new.sql', ledger))

  const fnBody = '\nbegin\n  -- note\n  return 1;\nend;\n'
  const expected = {
    files: ['0300_t.sql', '0301_f.sql', '0302_alter.sql', '0309_new_alter.sql', '0310_new_table.sql', '0311_new_alter_ledgered.sql'],
    tables: new Map([['t', '0300_t.sql'], ['n', '0310_new_table.sql']]),
    functions: new Map([['f/0', { name: 'f', nargs: 0, file: '0301_f.sql', sha256: sha256(fnBody), normSha256: sha256(normBody(fnBody)) }]]),
  }
  const cfg = { migration_baseline: '0308', held_migrations: {}, accepted_bodies: {}, checks: { '0302_alter.sql': 'select true' } }
  const okProbe = { tables: { t: true, n: true }, functions: { 'f/0': '\nbegin\n  return 1;\nend;\n' } }
  const okExtra = { ledger: [{ version: '0311', name: 'new_alter_ledgered' }, { version: '0309', name: 'new_alter' }], checks: { '0302_alter.sql': true } }
  check('db: all applied is ok', judgeDb({ probe: okProbe, extra: okExtra, config: cfg, expected }).status === 'ok')
  const noLedger309 = { ...okExtra, ledger: okExtra.ledger.filter((r) => r.version !== '0309') }
  const r309 = judgeDb({ probe: okProbe, extra: noLedger309, config: cfg, expected })
  check('db: a NEW alter-only migration with no ledger row is NOT applied', r309.status === 'behind' && r309.notApplied.join() === '0309_new_alter.sql')
  const r310 = judgeDb({ probe: { ...okProbe, tables: { t: true, n: false } }, extra: okExtra, config: cfg, expected })
  check('db: a new table missing is NOT applied', r310.notApplied.join() === '0310_new_table.sql')
  const r302 = judgeDb({ probe: okProbe, extra: { ...okExtra, checks: { '0302_alter.sql': false } }, config: cfg, expected })
  check('db: a failed named check (the 0292 case) is NOT applied', r302.notApplied.join() === '0302_alter.sql')
  const rMissingCheck = judgeDb({ probe: okProbe, extra: { ...okExtra, checks: {} }, config: cfg, expected })
  check('db: a named check with no answer is NOT applied (fail closed)', rMissingCheck.notApplied.includes('0302_alter.sql'))
  const held = judgeDb({ probe: { ...okProbe, tables: { t: false, n: true } }, extra: okExtra, config: { ...cfg, held_migrations: { '0300_t.sql': 'why' } }, expected })
  check('db: a HELD migration does not fail, and is still listed', held.status === 'ok' && held.held.join() === '0300_t.sql')
  const otherBody = '\nbegin\n  return 2;\nend;\n'
  check('db: a different function body is NOT applied',
    judgeDb({ probe: { ...okProbe, functions: { 'f/0': otherBody } }, extra: okExtra, config: cfg, expected }).notApplied.join() === '0301_f.sql')
  const acc = { ...cfg, accepted_bodies: { 'f/0': { norm_sha256: sha256(normBody(otherBody)) } } }
  check('db: an ACCEPTED body (pinned to prod) passes',
    judgeDb({ probe: { ...okProbe, functions: { 'f/0': otherBody } }, extra: okExtra, config: acc, expected }).status === 'ok')
  check('db: ...but any OTHER body still fails',
    judgeDb({ probe: { ...okProbe, functions: { 'f/0': '\nbegin return 3; end\n' } }, extra: okExtra, config: acc, expected }).status === 'behind')
  check('db: unreadable answers are UNKNOWN', judgeDb({ probe: null, extra: okExtra, config: cfg, expected }).status === 'unknown')

  check('overall: any behind fails', overall([{ status: 'ok' }, { status: 'behind' }]) === 'fail')
  check('overall: unknown fails (fail closed)', overall([{ status: 'unknown' }]) === 'fail')
  check('overall: pending only is pending', overall([{ status: 'ok' }, { status: 'pending' }]) === 'pending')
  check('firstValue reads the API row shape', firstValue([{ probe: { a: 1 } }])?.a === 1 && firstValue([{ x: '{"a":2}' }])?.a === 2 && firstValue({}) === null)
  check('the extra query names every configured check', extraSql(loadConfig()).includes('0292_check_line_source.sql'))
  check('the real config parses with a baseline', /^\d{4}$/.test(loadConfig().migration_baseline))
  check('fingerprint ignores ok/pending parts', fingerprint([{ area: 'web', status: 'pending', commits: [c('b', 1)] }]) === fingerprint([]))

  if (fails.length) { console.error(`selftest FAILED (${fails.length}):`); for (const f of fails) console.error(`  - ${f}`); process.exit(1) }
  console.log('selftest ok')
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const args = process.argv.slice(2)
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null }
  if (args[0] === '--selftest') selftest()
  else if (args[0] === '--sql-probe') console.log(buildBodiesSql(buildExpected(MIGRATIONS_DIR)))
  else if (args[0] === '--sql-extra') console.log(extraSql(loadConfig()))
  else if (args[0] === '--check') {
    const { results, main } = runCheck(opt('--dir') ?? '.')
    const report = formatReport(results, main)
    const verdict = overall(results)
    console.log(report)
    if (opt('--out')) writeFileSync(opt('--out'), report)
    if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ verdict, fingerprint: fingerprint(results), results }, null, 2))
    console.log(`verdict: ${verdict}`)
    process.exit(verdict === 'fail' ? 1 : 0)
  } else {
    console.error('usage: deploy_drift.mjs --selftest | --sql-probe | --sql-extra | --check --dir <inputs> [--out f.md] [--json f.json]')
    process.exit(2)
  }
}
