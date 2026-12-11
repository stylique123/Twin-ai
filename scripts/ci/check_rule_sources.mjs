#!/usr/bin/env node
// ONE RULE, ONE SOURCE. Values that must live in more than one runtime (web,
// edge, worker, Python, SQL) and have drifted before. Each check names the
// single source of truth and the copies that must equal it. Map of every clash
// and its owner: /mnt/project-files/system/clash-map.md (project files).
//
//   node scripts/ci/check_rule_sources.mjs
//
// To change one of these values: change the source AND every copy in the same
// PR. This check is how a forgotten copy becomes a red PR instead of a silent
// difference in production (lessons-learned P5: duplicate copies drift).
import { readFileSync, readdirSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []
const must = (ok, msg) => { if (!ok) fails.push(msg) }
const num = (text, re, what) => {
  const m = text.match(re)
  if (!m) { fails.push(`could not find ${what} (pattern ${re}); update this check if the code moved`); return NaN }
  return Number(m[1])
}

// 1. Post-media upload rules: packages/shared/src/platformLimits.ts is the source;
//    the bucket row in the LAST migration that writes 'post-media' must equal it.
{
  const src = read('packages/shared/src/platformLimits.ts')
  const maxBytes = num(src, /POST_MEDIA_MAX_BYTES = (\d+)/, 'POST_MEDIA_MAX_BYTES')
  const mime = [...(src.match(/POST_MEDIA_MIME[^=]*= \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]).sort()
  const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
  let row = null
  for (const f of files) {
    const t = read(`supabase/migrations/${f}`)
    const m = t.match(/values \('post-media',[^;]*?,\s*(\d+),\s*array\[([^\]]*)\]/)
    if (m) row = { f, bytes: Number(m[1]), mime: [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]).sort() }
  }
  must(row, 'no migration creates the post-media bucket')
  if (row) {
    must(row.bytes === maxBytes, `post-media bucket limit ${row.bytes} (${row.f}) != POST_MEDIA_MAX_BYTES ${maxBytes}`)
    must(JSON.stringify(row.mime) === JSON.stringify(mime), `post-media bucket mime ${row.mime} (${row.f}) != POST_MEDIA_MIME ${mime}`)
  }
  // No hand-typed platform limits left beside the shared ones.
  must(!/const CAPTION_LIMIT/.test(read('apps/web/src/pages/Post.tsx')), 'Post.tsx defines its own CAPTION_LIMIT; import it from @twinai/shared')
  const social = read('supabase/functions/social/index.ts')
  must(/from '\.\.\/_shared\/platformLimits\.ts'/.test(social), 'social/index.ts must read limits from _shared/platformLimits.ts')
  must(!/slice\(0, (95|4900|2200|3000)\)/.test(social), 'social/index.ts has a hand-typed caption/title cut; use platformLimits')
}

// 2. Apify per-run and batch caps: worker/src/apifyGuard.ts apifyLimits() is the source.
{
  const g = read('worker/src/apifyGuard.ts')
  const want = {
    creator: num(g, /APIFY_CREATOR_RUN_MAX_USD, ([\d.]+)\)/, 'apifyGuard creator run cap'),
    batchRun: num(g, /APIFY_BATCH_RUN_MAX_USD, ([\d.]+)\)/, 'apifyGuard batch run cap'),
    daily: num(g, /APIFY_BATCH_DAILY_USD, ([\d.]+)\)/, 'apifyGuard daily cap'),
    cycle: num(g, /APIFY_BATCH_CYCLE_USD, ([\d.]+)\)/, 'apifyGuard cycle cap'),
  }
  const dna = read('supabase/functions/_shared/dna.ts')
  const edgeRun = num(dna, /export function apifyRunMaxUsd[\s\S]*?\? n : ([\d.]+)/, 'dna.ts apifyRunMaxUsd default')
  must(edgeRun === want.creator, `edge apifyRunMaxUsd default ${edgeRun} != worker creator cap ${want.creator}`)
  const py = read('discovery/run.py')
  for (const [env, key] of [['APIFY_BATCH_RUN_MAX_USD', 'batchRun'], ['APIFY_BATCH_DAILY_USD', 'daily'], ['APIFY_BATCH_CYCLE_USD', 'cycle']]) {
    const v = num(py, new RegExp(`_env_usd\\('${env}', ([\\d.]+)\\)`), `discovery/run.py ${env}`)
    must(v === want[key], `discovery/run.py ${env} default ${v} != worker ${want[key]}`)
  }
}

// 3. Credits: packages/shared/src/brand.ts is the source of what screens promise;
//    the edge grants and charges must equal it.
{
  const brand = read('packages/shared/src/brand.ts')
  const perVideo = num(brand, /export const VIDEO_COST = (\d+)/, 'VIDEO_COST')
  const grantMul = num(brand, /export const grant = \(videos: number, buffer: number\) => \(videos \+ buffer\) \* (\d+)/, 'grant()')
  must(grantMul === perVideo, `brand.ts grant() multiplies by ${grantMul} but VIDEO_COST is ${perVideo}`)
  const plans = {}
  for (const m of brand.matchAll(/id: '(\w+)',[\s\S]*?credits: grant\((\d+), (\d+)\)/g)) plans[m[1]] = (Number(m[2]) + Number(m[3])) * grantMul
  const hook = read('supabase/functions/billing-webhook/index.ts')
  for (const id of ['aspiring', 'professional', 'studio', 'agency']) {
    const v = num(hook, new RegExp(`${id}: Number\\(Deno\\.env\\.get\\('PLAN_CREDITS_${id.toUpperCase()}'\\) \\?\\? '(\\d+)'\\)`), `billing-webhook ${id} credits`)
    must(v === plans[id], `billing-webhook grants ${v} credits for ${id}, brand.ts promises ${plans[id]}`)
  }
  const cost = num(read('supabase/functions/generate-blueprint/index.ts'), /Deno\.env\.get\('RECREATION_COST'\) \?\? '(\d+)'/, 'RECREATION_COST default')
  must(cost === perVideo, `generate-blueprint charges ${cost} per video, brand.ts VIDEO_COST is ${perVideo}`)
  const reward = num(read('supabase/functions/referral/index.ts'), /REFERRAL_REWARD_CREDITS'\) \?\? '(\d+)'/, 'referral reward default')
  const promised = reward / perVideo
  for (const f of ['apps/web/src/pages/Dashboard.tsx', 'apps/web/src/pages/Settings.tsx']) {
    for (const m of read(f).matchAll(/(\d+) (?:more )?free videos/g)) {
      must(Number(m[1]) === promised, `${f} promises "${m[0]}" but a referral grants ${reward} credits = ${promised} videos`)
    }
  }
}

if (fails.length) {
  for (const f of fails) console.error(`::error::${f}`)
  console.error(`\n${fails.length} rule(s) disagree with their source. See the header of this file.`)
  process.exit(1)
}
console.log('rule sources agree: post-media limits, Apify caps, credits')
