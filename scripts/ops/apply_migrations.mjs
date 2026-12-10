// APPLY NAMED MIGRATIONS TO PRODUCTION — the logic behind
// .github/workflows/apply-prod-migrations.yml. This file only builds and
// checks SQL text; the workflow sends it, and only after the owner approves.
//
// ⚠️ WHY NOT `supabase db push`. Production's ledger records most migrations
// under timestamp versions (applied by hand / MCP), and many files have no row
// at all, so a push does not line up with 0NNN files: it refuses, or tries to
// re-run old files including ones held on purpose (0296, 0308). This applies
// exactly the files named, in number order, each with its ledger row in the
// same transaction.
//
// SAFETY, decided here and selftested:
//   - only files on the checkout (main), one per number, never a held file
//   - never a file already in the ledger (the workflow passes the ledger in)
//   - never a file that controls its own transaction (BEGIN/COMMIT/ROLLBACK at
//     the top level) or needs to run outside one (CONCURRENTLY, VACUUM): such a
//     file could commit during the DRY RUN, which must change nothing
//   - never a file whose function a LATER migration redefines, unless that
//     later file is in the same batch: re-running 0031 today would put back
//     the 0031 kick_discovery_on_new_niche that 0259 replaced
//   - the dry run is the WHOLE batch in one BEGIN … ROLLBACK, in order, so a
//     file that needs an earlier one in the same batch is tested correctly
//   - the apply is BEGIN; file; ledger row; COMMIT — all or nothing per file
//
//   node scripts/ops/apply_migrations.mjs --selftest
//   node scripts/ops/apply_migrations.mjs --plan "0292,0309" --ledger ledger.json --out plan.json
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { stripSqlComments, parseFunctionEvents, MIGRATIONS_DIR } from '../db-tests/migration-presence/probe.mjs'
import { loadConfig, inLedger } from './deploy_drift.mjs'

/** SQL with comments, string literals and dollar-quoted bodies removed: only top-level statements remain. */
export function topLevelSql(sql) {
  const noComments = stripSqlComments(sql)
  let out = ''
  let i = 0
  while (i < noComments.length) {
    const dollar = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(noComments.slice(i))
    if (dollar) {
      const end = noComments.indexOf(dollar[0], i + dollar[0].length)
      i = end === -1 ? noComments.length : end + dollar[0].length
      out += ' '
      continue
    }
    if (noComments[i] === "'") {
      let j = i + 1
      while (j < noComments.length && noComments[j] !== "'") j++
      i = j + 1
      out += "''"
      continue
    }
    out += noComments[i]
    i++
  }
  return out
}

/** Reasons this file cannot be dry-run safely inside BEGIN … ROLLBACK (empty = fine). */
export function unsafeReasons(sql) {
  const top = topLevelSql(sql)
  const reasons = []
  if (/(^|;)\s*(begin|commit|rollback|end|start\s+transaction)\s*(transaction|work)?\s*;/i.test(top)) reasons.push('controls its own transaction (BEGIN/COMMIT/ROLLBACK)')
  if (/\bconcurrently\b/i.test(top)) reasons.push('uses CONCURRENTLY (cannot run in a transaction)')
  if (/\bvacuum\b/i.test(top)) reasons.push('uses VACUUM (cannot run in a transaction)')
  return reasons
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`

export const dryRunSql = (sqls) => `begin;\n${sqls.map((s) => `${s}\n;\n`).join('')}rollback;\n`

export function applySql(sql, file) {
  const stem = file.replace(/\.sql$/, '')
  const version = stem.match(/^(\d+)/)[1]
  const name = stem.replace(/^\d+_/, '')
  return `begin;\n${sql}\n;\ninsert into supabase_migrations.schema_migrations (version, name) values (${q(version)}, ${q(name)}) on conflict (version) do nothing;\ncommit;\n`
}

/**
 * Turn "0292, 0309" into an ordered plan, or a list of errors. Errors stop the
 * whole run before anything is sent — a half-valid list is not applied in part.
 */
/** Later files (not in `batch`) that redefine a function this file defines. */
export function laterRedefiners(file, files, read, batch = []) {
  const mine = new Set(parseFunctionEvents(read(file)).filter((e) => e.kind === 'create').map((e) => `${e.name}/${e.nargs}`))
  if (!mine.size) return []
  return files.filter((f) => f > file && !batch.includes(f)
    && parseFunctionEvents(read(f)).some((e) => e.kind === 'create' && mine.has(`${e.name}/${e.nargs}`)))
}

export function plan({ input, files, held, ledger, read }) {
  const errors = []
  const nums = String(input ?? '').split(/[\s,]+/).filter(Boolean)
  if (!nums.length) errors.push('no files named')
  const picked = []
  for (const n of nums) {
    if (!/^\d{4}$/.test(n)) { errors.push(`"${n}" is not a 4-digit migration number`); continue }
    const match = files.filter((f) => f.startsWith(`${n}_`) && f.endsWith('.sql'))
    if (match.length !== 1) { errors.push(`${n}: expected exactly one file on main, found ${match.length}`); continue }
    const file = match[0]
    if (held.includes(file)) { errors.push(`${file} is held on purpose (deploy_drift.config.json)`); continue }
    if (inLedger(file, ledger)) { errors.push(`${file} is already recorded as applied`); continue }
    const sql = read(file)
    const bad = unsafeReasons(sql)
    if (bad.length) { errors.push(`${file} ${bad.join('; ')}: apply it by hand`); continue }
    if (!picked.some((p) => p.file === file)) picked.push({ file, sql })
  }
  const batch = picked.map((p) => p.file)
  for (const p of picked) {
    const later = laterRedefiners(p.file, files.filter((f) => f.endsWith('.sql')).sort(), read, batch)
    if (later.length) errors.push(`${p.file} would undo a newer version of its functions from ${later.join(', ')}: write a new migration instead`)
  }
  picked.sort((a, b) => a.file.localeCompare(b.file))
  return {
    errors,
    dryRun: dryRunSql(picked.map((p) => p.sql)),
    steps: picked.map((p) => ({ file: p.file, apply: applySql(p.sql, p.file) })),
  }
}

function selftest() {
  const fails = []
  const check = (n, c) => { if (!c) fails.push(n) }
  const fn = "create or replace function public.f() returns int language plpgsql as $$\nbegin\n  return 1;\nend;\n$$;\n"
  check('a plpgsql BEGIN inside $$ is not transaction control', unsafeReasons(fn).length === 0)
  check('a top-level BEGIN is caught', unsafeReasons('begin;\nalter table t add column x int;\ncommit;').length === 1)
  check('a lone COMMIT is caught', unsafeReasons('alter table t add column x int;\ncommit;').length === 1)
  check('BEGIN in a comment is ignored', unsafeReasons('-- begin;\nselect 1;').length === 0)
  check('commit; inside a string is ignored', unsafeReasons("select 'commit;';").length === 0)
  check('CONCURRENTLY is caught', unsafeReasons('create index concurrently i on t (x);').some((r) => r.includes('CONCURRENTLY')))
  check('a DO block with begin/end is fine', unsafeReasons('do $do$ begin perform 1; end $do$;').length === 0)

  const files = ['0292_check_line_source.sql', '0296_consent.sql', '0309_cal.sql', '0310_a.sql']
  const read = (f) => `alter table t add column c_${f.slice(0, 4)} int;`
  const base = { files, held: ['0296_consent.sql'], ledger: [{ version: '0310', name: 'a' }], read }
  const ok = plan({ ...base, input: '0309, 0292' })
  check('a valid list plans with no errors', ok.errors.length === 0)
  check('steps are in number order', ok.steps.map((s) => s.file).join() === '0292_check_line_source.sql,0309_cal.sql')
  check('the dry run always rolls back', ok.dryRun.trim().endsWith('rollback;') && !/commit/i.test(ok.dryRun))
  check('the dry run holds the whole batch, in order',
    ok.dryRun.indexOf('c_0292') > 0 && ok.dryRun.indexOf('c_0309') > ok.dryRun.indexOf('c_0292'))
  check('the apply writes the ledger row inside the same transaction',
    /insert into supabase_migrations\.schema_migrations[\s\S]*'0292', 'check_line_source'[\s\S]*commit;\s*$/.test(ok.steps[0].apply))
  check('a held file is refused', plan({ ...base, input: '0296' }).errors.some((e) => e.includes('held')))
  check('an applied file is refused', plan({ ...base, input: '0310' }).errors.some((e) => e.includes('already')))
  check('an unknown number is refused', plan({ ...base, input: '0999' }).errors.length === 1)
  check('junk is refused', plan({ ...base, input: '0292; drop table x' }).errors.length > 0)
  check('an empty list is refused', plan({ ...base, input: '' }).errors.length === 1)
  check('a file that commits itself is refused',
    plan({ ...base, read: () => 'begin; select 1; commit;', input: '0292' }).errors.some((e) => e.includes('transaction')))
  const fread = (f) => ({
    '0031_old.sql': 'create or replace function public.k() returns int language sql as $$ select 1 $$;',
    '0259_new.sql': 'create or replace function public.k() returns int language sql as $$ select 2 $$;',
    '0292_x.sql': 'alter table t add column y int;',
  })[f]
  const rfiles = ['0031_old.sql', '0259_new.sql', '0292_x.sql']
  check('re-running an old file whose function was replaced later is refused (0031 → 0259)',
    plan({ files: rfiles, held: [], ledger: [], read: fread, input: '0031' }).errors.some((e) => e.includes('0259_new.sql')))
  check('...but allowed when the newer file is in the same batch, applied after it',
    plan({ files: rfiles, held: [], ledger: [], read: fread, input: '0031,0259' }).errors.length === 0)
  check('a file with no functions is never blocked by this', plan({ files: rfiles, held: [], ledger: [], read: fread, input: '0292' }).errors.length === 0)
  const real = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql'))
  check('0292 on this tree is safe to dry-run', unsafeReasons(readFileSync(`${MIGRATIONS_DIR}/${real.find((f) => f.startsWith('0292_'))}`, 'utf8')).length === 0)
  if (fails.length) { console.error(`selftest FAILED (${fails.length}):`); for (const f of fails) console.error(`  - ${f}`); process.exit(1) }
  console.log('selftest ok')
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const args = process.argv.slice(2)
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null }
  if (args[0] === '--selftest') selftest()
  else if (args[0] === '--plan') {
    const ledgerAnswer = JSON.parse(readFileSync(opt('--ledger'), 'utf8'))
    const row = Array.isArray(ledgerAnswer) ? ledgerAnswer[0] : null
    let ledger = row ? Object.values(row)[0] : null
    if (typeof ledger === 'string') ledger = JSON.parse(ledger)
    if (!Array.isArray(ledger)) { console.error('could not read the production ledger; refusing'); process.exit(1) }
    const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql'))
    const held = Object.keys(loadConfig().held_migrations ?? {})
    const p = plan({ input: args[1], files, held, ledger, read: (f) => readFileSync(`${MIGRATIONS_DIR}/${f}`, 'utf8') })
    for (const e of p.errors) console.error(`::error::${e}`)
    if (p.errors.length) process.exit(1)
    writeFileSync(opt('--out'), JSON.stringify({ dryRun: p.dryRun, steps: p.steps }, null, 2))
    console.log(`plan: ${p.steps.map((s) => s.file).join(' → ')}`)
  } else {
    console.error('usage: apply_migrations.mjs --selftest | --plan "<nums>" --ledger ledger.json --out plan.json')
    process.exit(2)
  }
}
