#!/usr/bin/env node
// WHOLE-CODEBASE REACH MAP (owner, 13 Dec 2026: "A PR that leaves code nothing
// uses, adds a second copy, or adds a test-only switch can't merge").
//
// Builds one map of every unit in the repo and sorts each into a class:
//   unreached-file     a source file no entry point reaches (esbuild, tree-shaken)
//   unused-export      an exported name no other file (or *Inline twin) reads
//   duplicate-name     the same exported function/const declared in 2+ hand-written files
//   duplicate-body     the same function body (normalised, >= 8 lines) in 2+ hand-written files
//   switch             an env read that changes behaviour (not a URL/key/secret/model id)
//   test-split         a test-vs-real fork (trialUser, canaryUser, isCanary, isPanel, ...)
//   table-no-reader    a table the code writes but never reads (half-built)
//   table-no-writer    a table the code reads but never writes (half-built)
//   table-no-code      a table in migrations no code names at all
//   rpc-no-caller      an SQL function no code calls (and no trigger/cron uses)
//   job-no-handler     a job type enqueued but no worker handler
//   job-no-producer    a worker handler no code enqueues
//   script-unreached   a script under scripts/ no workflow/package.json/script names
//   workflow-dead-ref  a workflow step that runs a file that does not exist
//
// Entry points: apps/web/src/main.tsx, worker/src/index.ts, every
// supabase/functions/<fn>/index.ts, plus every script a workflow or a
// package.json runs.
//
//   node scripts/ci/reach_map.mjs                     # PR check: fail on NEW items vs baseline
//   node scripts/ci/reach_map.mjs --report out.json   # full inventory (weekly audit)
//   node scripts/ci/reach_map.mjs --update            # rewrite the baseline (only to LOWER it)
//
// Baseline: scripts/ci/reach_baseline.json. It holds today's known leftovers by
// name so the check passes now; every item in it has an owner in
// /mnt/project-files/cleanup/deep-audit-2026-12-13.md. A PR may remove items
// (the check prints "now gone, lower the baseline"); it may not add one.
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'node:fs'
import { join, relative, dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'

const ROOT = resolve(new URL('../../', import.meta.url).pathname)
const BASELINE = join(ROOT, 'scripts/ci/reach_baseline.json')
const SRC_AREAS = ['apps/web/src', 'packages/shared/src', 'supabase/functions', 'worker/src']
const args = process.argv.slice(2)
const rel = (p) => relative(ROOT, p).split('\\').join('/')

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const p = join(dir, name)
    const s = statSync(p)
    if (s.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}
const isTest = (p) => /(\.test\.|\.spec\.|__tests__|\/test\/|\/tests\/|fixtures?\/|\.selftest\.)/.test(p)
const isCode = (p) => /\.(ts|tsx|mjs|js)$/.test(p) && !p.endsWith('.d.ts') && !p.endsWith('.d.mts')
const read = (p) => readFileSync(p, 'utf8')
const isGenerated = (text) => /^\/\/ GENERATED (FROM|BY)/m.test(text.slice(0, 400)) || /DO NOT EDIT/.test(text.slice(0, 400))

// ── 1. file reach (esbuild, tree-shaken) ──────────────────────────────────
async function fileReach(entries) {
  const esbuild = await import('esbuild')
  const reached = new Set(), imported = new Set()
  const ext = {
    name: 'ext',
    setup(b) {
      b.onResolve({ filter: /\.bundle\.mjs$/ }, (a) => ({ path: a.path, external: true }))
      b.onResolve({ filter: /^(npm:|jsr:|https?:|node:)/ }, (a) => ({ path: a.path, external: true }))
      b.onResolve({ filter: /^@twinai\/shared$/ }, () => ({ path: join(ROOT, 'packages/shared/src/index.ts') }))
      b.onResolve({ filter: /^[^./]/ }, (a) => {
        if (a.path.startsWith('@twinai/')) return undefined
        return { path: a.path, external: true }
      })
    },
  }
  for (const entry of entries) {
    try {
      const r = await esbuild.build({
        entryPoints: [entry], bundle: true, write: false, metafile: true, format: 'esm',
        platform: 'neutral', logLevel: 'silent', treeShaking: true, outdir: '/tmp/reach-out',
        splitting: true, plugins: [ext],
        loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty', '.jpg': 'empty', '.json': 'json', '.woff2': 'empty', '.mp4': 'empty', '.md': 'text', '.txt': 'text' },
        jsx: 'automatic',
      })
      for (const inp of Object.keys(r.metafile.inputs)) imported.add(rel(resolve(ROOT, inp)))
      for (const out of Object.values(r.metafile.outputs)) {
        for (const [inp, v] of Object.entries(out.inputs)) if (v.bytesInOutput > 0) reached.add(rel(resolve(ROOT, inp)))
      }
    } catch (e) {
      console.error(`reach-map: could not bundle ${rel(entry)}: ${String(e.message).split('\n')[0]}`)
      process.exitCode = 2
    }
  }
  // A file with no runtime code (types only) is reached when it is imported.
  for (const f of imported) {
    if (reached.has(f) || !existsSync(join(ROOT, f))) continue
    if (!/^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|var|class|enum)\b/m.test(read(join(ROOT, f)))) reached.add(f)
  }
  // A generated copy that is reached means its source is reached.
  for (const f of [...reached]) {
    if (!existsSync(join(ROOT, f))) continue
    const m = read(join(ROOT, f)).slice(0, 300).match(/GENERATED (?:FROM|BY) (packages\/[\w./-]+\.ts)/)
    if (m) reached.add(m[1])
  }
  return reached
}

// ── 2. scripts reached from workflows / package.json / other scripts ──────
function scriptReach() {
  const refText = []
  for (const f of walk(join(ROOT, '.github'))) refText.push(read(f))
  for (const f of ['package.json', 'apps/web/package.json', 'worker/package.json', 'packages/shared/package.json']) if (existsSync(join(ROOT, f))) refText.push(read(join(ROOT, f)))
  const scripts = walk(join(ROOT, 'scripts')).filter((p) => /\.(mjs|js|ts|sh|py|sql)$/.test(p))
  const all = refText.join('\n')
  const reached = new Set()
  const byBase = new Map(scripts.map((p) => [rel(p), p]))
  const queue = []
  for (const [r] of byBase) if (all.includes(r) || all.includes(r.replace(/^scripts\//, ''))) { reached.add(r); queue.push(r) }
  // transitive: a reached script that imports/execs another
  while (queue.length) {
    const r = queue.pop()
    const t = read(join(ROOT, r))
    for (const [o] of byBase) {
      if (reached.has(o)) continue
      const base = o.split('/').pop()
      if (t.includes(base)) { reached.add(o); queue.push(o) }
    }
  }
  const unreached = [...byBase.keys()].filter((r) => !reached.has(r) && !isTest(r) && !/reach_map|reach_baseline/.test(r))
  // workflow steps that run a file that does not exist
  const deadRefs = []
  for (const f of walk(join(ROOT, '.github/workflows'))) {
    const t = read(f)
    for (const m of t.matchAll(/(?:node|bash|sh|python3?|tsx|deno run[^\n]*?)\s+((?:\.\/)?(?:scripts|worker|supabase|apps|packages)\/[\w./-]+\.(?:mjs|js|ts|sh|py))/g)) {
      const lineText = t.slice(t.lastIndexOf('\n', m.index) + 1, t.indexOf('\n', m.index))
      if (/docker (exec|run)|ssh /.test(lineText)) continue // a path inside a container or on the VPS
      const p = m[1].replace(/^\.\//, '')
      if (!existsSync(join(ROOT, p))) deadRefs.push({ unit: p, at: `${rel(f)}`, cls: 'workflow-dead-ref' })
    }
  }
  return { reached, unreached, deadRefs, entries: [...reached].filter((r) => /\.(mjs|js|ts)$/.test(r)).map((r) => join(ROOT, r)) }
}

// ── 3. symbols: unused exports, duplicate names, duplicate bodies ─────────
const EXPORT_RE = /^export\s+(?:default\s+)?(?:async\s+)?(function\*?|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm
function symbols(files, reachedFiles) {
  const texts = new Map(files.map((p) => [rel(p), read(p)]))
  const prodReaders = [...texts.entries()].filter(([r]) => !isTest(r))
  // word index: name -> set of files mentioning it
  const mention = new Map()
  for (const [r, t] of prodReaders) {
    for (const w of new Set(t.match(/[A-Za-z_$][\w$]*/g) || [])) {
      let s = mention.get(w); if (!s) mention.set(w, (s = new Set())); s.add(r)
    }
  }
  // scripts read shared code too (esbuild-bundled CLIs)
  for (const p of walk(join(ROOT, 'scripts')).filter(isCode)) {
    const r = rel(p); const t = read(p)
    for (const w of new Set(t.match(/[A-Za-z_$][\w$]*/g) || [])) { let s = mention.get(w); if (!s) mention.set(w, (s = new Set())); s.add(r) }
  }
  const unused = [], decl = new Map(), bodies = new Map()
  for (const [r, t] of prodReaders) {
    const gen = isGenerated(t)
    for (const m of t.matchAll(EXPORT_RE)) {
      const name = m[2], kind = m[1]
      if (name === 'default' || /ForTests?$/.test(name)) continue
      const line = t.slice(0, m.index).split('\n').length
      if (!gen && /function|const|class/.test(kind) && !/^[A-Z][a-z]/.test(name)) { let d = decl.get(name); if (!d) decl.set(name, (d = [])); d.push(`${r}:${line}`) }
      if (gen) continue // the source copy is judged, not the generated one
      const others = [...(mention.get(name) || [])].filter((x) => x !== r)
      const twins = [...(mention.get(`${name}Inline`) || [])]
      const ownUses = (t.match(new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`, 'g')) || []).length
      // an index.ts of an edge fn / entry exports for its runtime, not for readers
      if (/\/index\.tsx?$/.test(r) && !r.startsWith('packages/')) continue
      if (others.length === 0 && twins.length === 0 && ownUses <= 1) unused.push({ unit: name, at: `${r}:${line}`, cls: 'unused-export' })
    }
    if (gen) continue
    // duplicate bodies: top-level function bodies >= 8 lines
    for (const m of t.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)[^{]*\{\n([\s\S]*?)\n\}/gm)) {
      const body = m[2]
      if (body.split('\n').length < 8) continue
      const norm = body.replace(/\/\/.*$/gm, '').replace(/\s+/g, ' ').trim()
      const h = createHash('sha1').update(norm).digest('hex').slice(0, 12)
      const line = t.slice(0, m.index).split('\n').length
      let b = bodies.get(h); if (!b) bodies.set(h, (b = [])); b.push(`${m[1]}@${r}:${line}`)
    }
  }
  const dupNames = []
  for (const [name, at] of decl) {
    const files = new Set(at.map((a) => a.split(':')[0]))
    if (files.size > 1 && !/^(Props|State|Options|Input|Output|Result|Row|Args|Deps|Ctx|Context|Params|Env|Config)$/.test(name)) dupNames.push({ unit: name, at: at.join(' | '), cls: 'duplicate-name' })
  }
  const dupBodies = []
  for (const [h, at] of bodies) if (new Set(at.map((a) => a.split('@')[1].split(':')[0])).size > 1) dupBodies.push({ unit: at[0].split('@')[0], at: at.join(' | '), cls: 'duplicate-body', key: h })
  return { unused, dupNames, dupBodies, texts }
}

// ── 4. switches and test-vs-real splits ───────────────────────────────────
const CONFIG_NAME = /(URL|URI|KEY|SECRET|TOKEN|PASSWORD|_ID$|^ID$|BUCKET|PORT|HOST|REGION|PROJECT|DSN|ENDPOINT|MODEL|PATH|DIR|EMAIL|NAME$|ORIGIN|DOMAIN|VERSION|SHA|^MODE$|^DEV$|^PROD$|^SSR$|BASE|_USD$|TIMEOUT|CONCURRENCY|INTERVAL|_MS$|LIMIT|^NODE_ENV$|^CI$|^HOME$|PRICE|WEBHOOK|DEBUG|LOG_LEVEL|^DENO_)/
const SPLIT_RE = /\b(trialUser|canaryUser|trialOn|isCanary|isPanel|isHeartbeat|isTestAccount|testAccount|TEST_ACCOUNT_[A-Z_]+|CANARY_[A-Z_]+|releaseFlag\w*|release_flags|isTrial\w*|forTestOnly|testOnly\w*|isPanelAccount|HEARTBEAT_USER_ID|TEST_OWNER_IDS)\b/g
function switches(texts) {
  const out = [], splits = []
  for (const [r, t] of texts) {
    if (isTest(r) || isGenerated(t)) continue
    const lines = t.split('\n')
    lines.forEach((ln, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(ln)) return
      for (const m of ln.matchAll(/(?:Deno\.env\.get\(\s*['"]|process\.env\.|process\.env\[\s*['"]|import\.meta\.env\.|envFlag\(\s*['"]|envBool\(\s*['"]|readFlag\(\s*['"]|flagOn\(\s*['"])([A-Z][A-Z0-9_]+)/g)) {
        const name = m[1]
        if (CONFIG_NAME.test(name)) continue
        out.push({ unit: name, at: `${r}:${i + 1}`, cls: 'switch' })
      }
      for (const m of ln.matchAll(SPLIT_RE)) splits.push({ unit: m[1], at: `${r}:${i + 1}`, cls: 'test-split' })
    })
  }
  return { switches: out, splits }
}

// ── 5. database units vs code ─────────────────────────────────────────────
function dbUnits(texts) {
  const migDir = join(ROOT, 'supabase/migrations')
  const migs = walk(migDir).filter((p) => p.endsWith('.sql')).sort()
  const tables = new Map(), dropped = new Set(), fns = new Map(), sqlText = []
  for (const p of migs) {
    const t = read(p).replace(/--.*$/gm, '')
    sqlText.push(t)
    for (const m of t.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) tables.set(m[1].toLowerCase(), rel(p))
    for (const m of t.matchAll(/drop\s+table\s+(?:if\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) dropped.add(m[1].toLowerCase())
    for (const m of t.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) fns.set(m[1].toLowerCase(), rel(p))
    for (const m of t.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) { /* replaced later maybe */ }
  }
  for (const d of dropped) { const at = tables.get(d); if (at && !sqlText.some((s) => new RegExp(`create\\s+table[^;]*\\b${d}\\b`, 'i').test(s.split(new RegExp(`drop\\s+table[^;]*\\b${d}\\b`, 'i')).pop()))) tables.delete(d) }
  const code = [...texts.entries()].filter(([r]) => !isTest(r))
  const reads = new Map(), writes = new Map(), names = new Map(), rpcs = new Set()
  const add = (m, k, r) => { let s = m.get(k); if (!s) m.set(k, (s = new Set())); s.add(r) }
  for (const [r, t] of code) {
    for (const m of t.matchAll(/\.from\(\s*['"`]([a-z_][a-z0-9_]*)['"`]\s*\)([\s\S]{0,400})/g)) {
      const tail = m[2]
      const op = (tail.match(/^\s*(?:\/\/[^\n]*\n\s*)*\.(select|insert|upsert|update|delete)\b/) || [])[1]
      if (!op) { add(names, m[1], r); continue }
      add(op === 'select' ? reads : writes, m[1], r)
      if (op === 'upsert' || op === 'update' || op === 'delete') add(reads, `__w_${m[1]}`, r)
    }
    for (const m of t.matchAll(/\.rpc\(\s*['"`]([a-z_][a-z0-9_]*)['"`]/g)) rpcs.add(m[1])
    for (const tb of tables.keys()) if (t.includes(tb)) add(names, tb, r)
  }
  // SQL functions also read/write tables (views, RPCs, triggers): count them as code
  const allSql = sqlText.join('\n')
  const out = []
  for (const [tb, at] of tables) {
    const r = reads.get(tb), w = writes.get(tb), n = names.get(tb)
    const sqlRead = new RegExp(`(from|join)\\s+(public\\.)?${tb}\\b`, 'i').test(allSql)
    const sqlWrite = new RegExp(`(insert\\s+into|update)\\s+(public\\.)?${tb}\\b`, 'i').test(allSql)
    if (!n && !r && !w) { out.push({ unit: tb, at, cls: 'table-no-code' }); continue }
    if (w && !r && !sqlRead) out.push({ unit: tb, at: `${at} (written in ${[...w].slice(0, 3).join(', ')})`, cls: 'table-no-reader' })
    if (r && !w && !sqlWrite && !/_v$|_view$|^v_/.test(tb)) out.push({ unit: tb, at: `${at} (read in ${[...r].slice(0, 3).join(', ')})`, cls: 'table-no-writer' })
  }
  for (const [fn, at] of fns) {
    if (rpcs.has(fn)) continue
    const used = new RegExp(`\\b${fn}\\s*\\(`, 'i').test(allSql.replace(new RegExp(`function\\s+(public\\.)?"?${fn}"?`, 'gi'), '')) ||
      new RegExp(`execute\\s+(function|procedure)\\s+(public\\.)?${fn}\\b`, 'i').test(allSql)
    const re = new RegExp(`\\b${fn}\\b`)
    const inCode = code.some(([, t]) => re.test(t.split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n')))
    if (!used && !inCode) out.push({ unit: fn, at, cls: 'rpc-no-caller' })
  }
  return { db: out, tableCount: tables.size, fnCount: fns.size }
}

// ── 6. worker jobs: producers vs handlers ─────────────────────────────────
function jobs(texts) {
  const idx = join(ROOT, 'worker/src/jobs/index.ts')
  const handlers = new Map()
  if (existsSync(idx)) {
    const t = read(idx)
    const block = (t.match(/handlers[^=]*=\s*\{([\s\S]*?)\n\}/) || [])[1] || ''
    for (const m of block.matchAll(/^\s*([a-z_][a-z0-9_]*)\s*:/gm)) handlers.set(m[1], `worker/src/jobs/index.ts:${t.slice(0, t.indexOf(block)).split('\n').length + block.slice(0, m.index).split('\n').length - 1}`)
  }
  const sql = walk(join(ROOT, 'supabase/migrations')).filter((p) => p.endsWith('.sql')).map(read).join('\n')
  const producers = new Map()
  const note = (j, at) => { if (!producers.has(j)) producers.set(j, at) }
  for (const [r, t] of texts) {
    if (isTest(r) || r === 'worker/src/jobs/index.ts' || r === 'worker/src/env.ts') continue
    for (const m of t.matchAll(/\.from\(\s*['"]jobs['"]\s*\)\s*\.(?:insert|upsert)\(([\s\S]{0,600}?)\)/g)) if (!/status\s*:\s*['"]running/.test(m[1])) for (const n of m[1].matchAll(/type\s*:\s*['"]([a-z_][a-z0-9_]*)['"]/g)) note(n[1], `${r}:${t.slice(0, m.index).split('\n').length}`)
    for (const m of t.matchAll(/(?:enqueue\w*|queueJob|insertJob)\(\s*(?:[^,()]*,\s*)?['"]([a-z_][a-z0-9_]*)['"]/g)) note(m[1], `${r}:${t.slice(0, m.index).split('\n').length}`)
    for (const m of t.matchAll(/\btype\s*:\s*['"]([a-z_][a-z0-9_]*)['"]/g)) if (handlers.has(m[1])) note(m[1], `${r}:${t.slice(0, m.index).split('\n').length}`)
  }
  for (const m of sql.matchAll(/insert\s+into\s+(?:public\.)?jobs\b[\s\S]{0,400}?values\s*\(([\s\S]{0,300}?)\)/gi)) for (const n of m[1].matchAll(/'([a-z_][a-z0-9_]*)'/g)) note(n[1], 'migrations (SQL insert)')
  for (const j of handlers.keys()) if (!producers.has(j) && new RegExp(`'${j}'`).test(sql)) note(j, 'migrations (SQL)')
  // a constant like INVENTION_RECHECK_JOB = 'invention_recheck' outside the worker
  for (const j of handlers.keys()) {
    if (producers.has(j)) continue
    const hit = [...texts.entries()].find(([r, t]) => !isTest(r) && !r.startsWith('worker/') && new RegExp(`['"]${j}['"]`).test(t))
    if (hit) note(j, hit[0])
  }
  const out = []
  for (const [j, at] of handlers) if (!producers.has(j)) out.push({ unit: j, at, cls: 'job-no-producer' })
  for (const [j, at] of producers) if (!handlers.has(j) && !at.startsWith('migrations')) out.push({ unit: j, at, cls: 'job-no-handler' })
  return { jobs: out, handlers: handlers.size, producers: producers.size }
}

// ── main ──────────────────────────────────────────────────────────────────
async function main() {
  const allSrc = SRC_AREAS.flatMap((a) => walk(join(ROOT, a))).filter(isCode)
  const entries = [join(ROOT, 'apps/web/src/main.tsx'), join(ROOT, 'worker/src/index.ts')]
  for (const fn of readdirSync(join(ROOT, 'supabase/functions'))) {
    const p = join(ROOT, 'supabase/functions', fn, 'index.ts')
    if (!fn.startsWith('_') && existsSync(p)) entries.push(p)
  }
  const sc = scriptReach()
  const reached = await fileReach([...entries, ...sc.entries])
  const reachedText = allSrc.filter((p) => reached.has(rel(p))).map((p) => read(p)).join('\n')
  const reachedBase = new Map(allSrc.filter((p) => reached.has(rel(p)) && !rel(p).startsWith('packages/')).map((p) => [p.split('/').pop(), rel(p)]))
  const unreachedFiles = allSrc.map(rel).filter((r) => !reached.has(r) && !isTest(r)).map((r) => {
    const t = read(join(ROOT, r))
    const base = r.split('/').pop()
    if (r.startsWith('packages/') && reachedBase.has(base)) return { unit: r, at: `${r} = ${reachedBase.get(base)} (hand copy is the live one)`, cls: 'duplicate-copy' }
    const names = [...t.matchAll(EXPORT_RE)].map((m) => m[2])
    const twin = names.find((n) => reachedText.includes(`${n}Inline`))
    if (twin) return { unit: r, at: `${r} = ${twin}Inline in an edge function`, cls: 'duplicate-inline' }
    return { unit: r, at: r, cls: 'unreached-file', generated: isGenerated(t) }
  })
  const reachedSrc = allSrc.filter((p) => reached.has(rel(p)))
  const sy = symbols(reachedSrc, reached)
  const sw = switches(sy.texts)
  const db = dbUnits(sy.texts)
  const jb = jobs(sy.texts)
  const items = [
    ...unreachedFiles, ...sy.unused, ...sy.dupNames, ...sy.dupBodies, ...sw.switches, ...sw.splits,
    ...db.db, ...jb.jobs,
    ...sc.unreached.map((r) => ({ unit: r, at: r, cls: 'script-unreached' })), ...sc.deadRefs,
  ]
  const key = (i) => `${i.cls}|${i.unit}|${i.cls === 'switch' || i.cls === 'test-split' ? i.at.split(':')[0] : ''}`
  const counts = {}
  for (const i of items) counts[i.cls] = (counts[i.cls] || 0) + 1
  const meta = { entries: entries.length + sc.entries.length, srcFiles: allSrc.length, reachedSrc: reachedSrc.length, tables: db.tableCount, sqlFunctions: db.fnCount, jobHandlers: jb.handlers }

  const ri = args.indexOf('--report')
  if (ri >= 0) {
    writeFileSync(args[ri + 1], JSON.stringify({ meta, counts, items }, null, 1))
    console.log(JSON.stringify({ meta, counts }))
    return
  }
  const keys = [...new Set(items.map(key))].sort()
  if (args.includes('--update')) {
    const prev = existsSync(BASELINE) ? JSON.parse(read(BASELINE)) : {}
    writeFileSync(BASELINE, JSON.stringify({ note: 'Known leftovers, each with an owner in cleanup/deep-audit-2026-12-13.md. May only shrink.', prodEmptyTables: prev.prodEmptyTables || [], keys }, null, 1) + '\n')
    console.log(`reach-map: baseline written, ${keys.length} known items`)
    return
  }
  const base = new Set(existsSync(BASELINE) ? JSON.parse(read(BASELINE)).keys : [])
  const fresh = keys.filter((k) => !base.has(k))
  const gone = [...base].filter((k) => !keys.includes(k))
  if (gone.length) console.log(`reach-map: ${gone.length} known item(s) are now gone. Lower the baseline in this PR: node scripts/ci/reach_map.mjs --update`)
  if (fresh.length) {
    console.error(`reach-map: ${fresh.length} NEW leftover(s). One flow, replace don't add: wire it to a reader, delete the old copy, or remove the test-only switch.`)
    for (const k of fresh.slice(0, 60)) {
      const [cls, unit] = k.split('|')
      const it = items.find((i) => key(i) === k)
      console.error(`  ${cls}: ${unit}  (${it?.at ?? ''})`)
    }
    process.exit(1)
  }
  console.log(`reach-map: OK. ${JSON.stringify(meta)} known=${base.size}`)
}
main().catch((e) => { console.error(e); process.exit(2) })
