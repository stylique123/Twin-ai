// GUARD: the gallery shows only videos she can easily recreate, whichever path
// put the row there (owner, 16 Dec).
//
// Rows enter gallery_items from outside this repo (scrapers, refreshes), so the
// rule cannot live at insert. It lives at READ, in one place, and this guard
// keeps it there:
//   1. the newest migration that defines gallery_for_me must join
//      gallery_facts and require a KNOWN length (<= 90 s) and a verified
//      talking head: an unchecked row is invisible by construction;
//   2. no web code may read gallery_items directly: the only way a creator
//      sees a gallery video is gallery_for_me.
//   node scripts/ci/check_gallery_shows_only_checked.mjs [--selftest]
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = join(fileURLToPath(import.meta.url), '..', '..', '..')

export function newestGalleryFn(files) {
  let best = null
  for (const [name, sql] of files) {
    if (/create or replace function public\.gallery_for_me\b/i.test(sql)) best = [name, sql]
  }
  return best
}

export function problemsInFunction(sql) {
  const out = []
  if (!/gallery_facts/.test(sql)) out.push('does not read gallery_facts (no known length)')
  if (!/\bf\.dur is not null\b/.test(sql)) out.push('does not require a known length')
  if (!/f\.dur <= 90/.test(sql)) out.push('does not cap length at 90 s')
  if (!/primaryMode'->>'value'\s*=\s*'talking_head'/.test(sql) && !/pm = 'talking_head'/.test(sql)) out.push('does not require a verified talking head')
  if (/other_niche/.test(sql.replace(/--.*$/gm, ''))) out.push("still returns the 'other_niche' fallback")
  if (/coalesce\(f\.dur,\s*0\)/.test(sql)) out.push("still lets an unknown length pass (coalesce(f.dur, 0))")
  return out
}

function migrations() {
  const dir = join(REPO, 'supabase', 'migrations')
  return readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')])
}

function webReads(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (name === 'node_modules' || name === 'dist') continue
    if (statSync(p).isDirectory()) { webReads(p, out); continue }
    if (!/\.(ts|tsx)$/.test(p) || /\.test\.|__tests__/.test(p)) continue
    if (/from\(\s*['"]gallery_items['"]\s*\)/.test(readFileSync(p, 'utf8'))) out.push(p.slice(REPO.length + 1))
  }
  return out
}

if (process.argv.includes('--selftest')) {
  const good = "join gallery_facts gf where f.dur is not null and f.dur <= 90 and (f.pm = 'talking_head')"
  if (problemsInFunction(good).length) throw new Error('selftest: a good function was accused: ' + problemsInFunction(good))
  const old = "where coalesce(f.dur, 0) <= 90 -- other_niche\n and other_niche"
  if (problemsInFunction(old).length < 3) throw new Error('selftest: the 0328 shape was not caught')
  console.log('gallery-checked guard selftest: OK')
  process.exit(0)
}

const fn = newestGalleryFn(migrations())
if (!fn) { console.error('::error::no migration defines gallery_for_me'); process.exit(1) }
const bad = problemsInFunction(fn[1]).map((m) => `${fn[0]}: gallery_for_me ${m}`)
for (const f of webReads(join(REPO, 'apps', 'web', 'src'))) bad.push(`${f}: reads gallery_items directly; use gallery_for_me`)
if (bad.length) { for (const b of bad) console.error('::error::' + b); process.exit(1) }
console.log(`gallery-checked guard: OK (${fn[0]})`)
