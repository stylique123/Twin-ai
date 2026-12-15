#!/usr/bin/env node
// ONE WAY TO DO EACH JOB (owner, 10 Dec 2026: "make sure all the older flows
// are removed and there's no duplications"). Two checks:
//
// 1. BANNED: a path that was removed may not come back. Each entry names what
//    was removed, when, and why. Comment lines are ignored, so a note saying
//    "X was removed" is fine; a call, route or import is not.
// 2. RATCHETS: counts of known duplication that may only go DOWN. When a PR
//    lowers one, lower the number here in the same PR (the check says so).
//
// Map of every duplicate and its keeper: /mnt/project-files/cleanup/duplicates-map.md
//   node scripts/ci/check_one_way.mjs            # check
//   node scripts/ci/check_one_way.mjs --selftest # fixtures
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = new URL('../../', import.meta.url).pathname
const SCAN = ['apps/web/src', 'packages/shared/src', 'supabase/functions', 'worker/src']
const BLUEPRINT = 'supabase/functions/generate-blueprint/index.ts'

export const BANNED = [
  { needle: "'/internal/watch'", why: 'watched-session page removed 2026-12-10 (#1457)' },
  { needle: '/internal/review/visual', why: 'visual pilot pages removed 2026-12-10 (#1457)' },
  { needle: "invoke('pilot-start'", why: 'pilot-start edge function removed 2026-12-10 (#1457)' },
  { needle: "invoke('pilot-review'", why: 'pilot-review edge function removed 2026-12-10 (#1457)' },
  { needle: "invoke('watched-session'", why: 'watched-session edge function removed 2026-12-10 (#1457)' },
  { needle: 'scheduleShadowRun', why: 'shadow runs removed 2026-12-10 (one flow, #1460)' },
  { needle: 'runMentionFinder', why: 'mentions sweep removed 2026-12-11 (clean-up, unused)' },
  { needle: 'runShiftFinder', why: 'shifts sweep removed 2026-12-11 (clean-up, unused)' },
  { needle: 'runFactPurposeLabeler', why: 'fact-purpose labeler removed 2026-12-11 (clean-up, unused)' },
  { needle: 'mintPostAttribution', why: 'post_attributions writer removed 2026-12-11 (clean-up, unused)' },
  { needle: 'recordTalkingHeadChoice', why: 'talking_head_overrides writer removed 2026-12-11 (clean-up, unused)' },
  { needle: "from('lesson_misses')", why: 'lesson_misses screen read removed 2026-12-11 (clean-up, unused)' },
  { needle: 'SHADOW_HEADER', why: 'shadow runs removed 2026-12-10 (one flow, #1460)' },
  { needle: '_shared/readOnlyClient', why: 'shadow runs removed 2026-12-10 (one flow, #1460)' },
  { needle: 'enqueue-autoedit', why: 'old AI editor removed (autoedit is blocked at the database)' },
  { needle: 'autoEditTake', why: 'old AI editor removed' },
  { needle: 'pollEditJob', why: 'old AI editor removed' },
  { needle: 'OwnAccountFitCard', why: 'unreached card removed 2026-12-10 (old-path sweep)' },
  { needle: 'WhatWorksCard', why: 'unreached card removed 2026-12-10 (old-path sweep)' },
  { needle: 'IdeasForYou', why: 'unreached card removed 2026-12-10 (old-path sweep)' },
  { needle: 'NameTheReference', why: 'unreached component removed 2026-12-10 (old-path sweep)' },
  { needle: 'components/v2/', why: 'unused v2 primitives removed 2026-12-10 (old-path sweep)' },
  { needle: 'VideoPlanCard', why: 'old Create plan card removed 2026-12-10 (Create v1 is the one flow)' },
  { needle: "lib/createFlow'", why: 'old Create flow helpers removed 2026-12-10 (Create v1 is the one flow)' },
  { needle: "invoke('brand-truth'", why: 'brand-truth edge function removed 2026-12-10 (never called, 0 rows)' },
  { needle: 'CMP_MAGNITUDE', why: 'edge copy of comparativeClaim removed 2026-12-10; import _shared/comparativeClaim.ts' },
  { needle: 'function packagingPromptLine', why: 'edge copy of voiceMetricsPromptLine removed 2026-12-10; import _shared/voiceMetrics.ts' },
  { needle: "from './creativeTransferPlan", why: 'creative transfer plan lineage removed 2026-12-13 (0 rows ever, no caller; full audit)' },
  { needle: "from './campaignIntent", why: 'campaign intent module removed 2026-12-13 (0 rows ever, only read by the removed transfer plan)' },
  { needle: "from './evalConsent", why: 'eval consent module removed 2026-12-13 (eval_consents 0 rows ever, CLI never run)' },
  { needle: 'cdpHasTarget', why: 'edge copy of the sell-without-target check removed 2026-12-10; import _shared/creativeDecisionPlan.ts' },
  { needle: 'pilot-core.mjs', why: 'visual pilot CLI removed 2026-12-10 (one flow; its pages and functions went in #1457)' },
  { needle: '_shared/pilotCore', why: 'visual pilot edge copies removed 2026-12-10 (one flow)' },
  { needle: 'watched-session.mjs', why: 'watched-session (D1) CLI removed 2026-12-10 (one flow)' },
  { needle: 'd1-observer', why: 'watched-session (D1) observer removed 2026-12-10 (one flow)' },
  { needle: 'extraction_parity', why: 'old model-trial jobs removed 2026-12-10 (0 runs since Sep)' },
  { needle: '/hookEngine', why: 'old hook engine removed 2026-12-12 (no caller; the final writer owns hooks)' },
  { needle: '/questionEngine', why: 'old question engine removed 2026-12-12 (no caller; Questions step replaced it)' },
  { needle: '/askRelevance', why: 'unused askRelevance removed 2026-12-12' },
  { needle: '/canary.ts', why: 'canary trial gate removed 2026-12-12 (one flow)' },
  { needle: "/canary'", why: 'canary trial gate removed 2026-12-12 (one flow)' },
  { needle: '/releaseFlags', why: 'release flags code removed 2026-12-12 (one flow; table kept for the owner)' },
  { needle: '/nichePackRegistry', why: 'empty niche pack registry removed 2026-12-12 (no reader)' },
  { needle: 'creatorTypeRulesData', why: 'unread edge copy of creatorTypeRules removed 2026-12-12' },
  { needle: '/templateSkeleton', why: 'old template skeleton removed 2026-12-12 (no caller)' },
  { needle: '/beatPrompt', why: 'old beat prompt writer removed 2026-12-12 (no caller)' },
  { needle: '/beatWriterMap', why: 'old beat writer map removed 2026-12-12 (no caller)' },
  { needle: '/productScenes', why: 'old product scene table removed 2026-12-12 (productShots.ts replaced it)' },
  { needle: '/planBAssembly', why: 'Plan B fallback writer removed 2026-12-13 (fallbacks retired by #1552)' },
  { needle: 'writerTimeout.js', why: 'writer-timeout fallback removed 2026-12-13 (fallbacks retired by #1552)' },
  { needle: "writerTimeout'", why: 'writer-timeout fallback removed 2026-12-13' },
]

// Measured on main when this guard landed. Lower them as the copies go.
export const RATCHETS = {
  // Re-implementations of shared code inside the writer edge function, kept in
  // line by parity tests. Keeper: import the generated _shared copy instead.
  blueprintInlineCopies: 147,
  // Behaviour switches the writer still reads: each is a hidden second path.
  blueprintEnvSwitches: 7,
  // `trialOn` is true for every account since #1460; each use is a dead branch.
  blueprintTrialOnRefs: 1,
  // isPanel / isHeartbeat reads in the writer: test accounts must run the creator
  // path (one path, 10 Dec); what is left is record-keeping, the daily cap and test viewers.
  blueprintTestAccountRefs: 12,
  // _shared files with the same name as a packages/shared file that the one
  // generator (generate_shared_pilot_core.mjs) does not produce.
  handKeptSharedCopies: 1,
}

const isComment = (line) => /^\s*(\/\/|\*|\/\*)/.test(line)

export function bannedHits(files) {
  const hits = []
  for (const [path, text] of files) {
    if (/\.test\.|__tests__|\/generated\//.test(path)) continue
    text.split('\n').forEach((line, i) => {
      if (isComment(line)) return
      for (const b of BANNED) if (line.includes(b.needle)) hits.push(`${path}:${i + 1}  ${b.needle}  (${b.why})`)
    })
  }
  return hits
}

export function inlineCopies(src) { return new Set(src.match(/\b[A-Za-z_]+Inline\b/g) ?? []).size }
export function envSwitches(src) {
  const names = new Set([...src.matchAll(/Deno\.env\.get\(['"]([A-Z0-9_]+)['"]\)/g)].map((m) => m[1]))
  for (const n of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'GEMINI_API_KEY']) names.delete(n)
  return names.size
}
export function trialOnRefs(src) { return (src.match(/\btrialOn\b/g) ?? []).length }
export function testAccountRefs(src) { return (src.match(/\b(?:isPanel|isHeartbeat)\b/g) ?? []).length }

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e === 'dist') continue
    const p = join(dir, e)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx|mjs|js)$/.test(e)) out.push(p)
  }
  return out
}

function handKept() {
  const gen = readFileSync(join(ROOT, 'scripts/ci/generate_shared_pilot_core.mjs'), 'utf8')
  const generated = new Set([...gen.matchAll(/'supabase\/functions\/_shared\/([^']+)'/g)].map((m) => m[1]))
  const pkg = new Set(walk(join(ROOT, 'packages/shared/src')).filter((p) => !/__tests__|\.test\./.test(p)).map((p) => p.split('/').pop()))
  return readdirSync(join(ROOT, 'supabase/functions/_shared'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !generated.has(f) && pkg.has(f))
}

function main() {
  const files = new Map()
  for (const d of SCAN) for (const p of walk(join(ROOT, d))) files.set(relative(ROOT, p), readFileSync(p, 'utf8'))
  const problems = bannedHits(files).map((h) => `removed path is back: ${h}`)
  const bp = files.get(BLUEPRINT) ?? ''
  const now = {
    blueprintInlineCopies: inlineCopies(bp),
    blueprintEnvSwitches: envSwitches(bp),
    blueprintTrialOnRefs: trialOnRefs(bp),
    blueprintTestAccountRefs: testAccountRefs(bp),
    handKeptSharedCopies: handKept().length,
  }
  for (const [k, max] of Object.entries(RATCHETS)) {
    if (now[k] > max) problems.push(`${k}: ${now[k]} > ${max}. A second copy or path was added; use the keeper instead (see duplicates-map.md).`)
    else if (now[k] < max) console.log(`  ${k}: ${now[k]} < ${max}. Good. Lower RATCHETS.${k} to ${now[k]} in scripts/ci/check_one_way.mjs.`)
  }
  console.log(`one-way: ${BANNED.length} banned paths, ratchets ${JSON.stringify(now)}`)
  if (problems.length) {
    for (const p of problems) console.log(`::error::${p}`)
    process.exit(1)
  }
  console.log('one-way guard: OK')
}

function selftest() {
  let fail = 0
  const t = (n, c) => { if (!c) { fail++; console.error(`  FAIL ${n}`) } else console.log(`  ok   ${n}`) }
  t('a banned call is caught', bannedHits(new Map([['a.ts', "supabase.functions.invoke('pilot-start', {})"]])).length === 1)
  t('a comment naming it is fine', bannedHits(new Map([['a.ts', "// pilot-start was removed: invoke('pilot-start'"]])).length === 0)
  t('a test file is ignored', bannedHits(new Map([['x.test.ts', "invoke('pilot-start'"]])).length === 0)
  t('inline copies are counted once per name', inlineCopies('fooInline(); fooInline(); BarInline') === 2)
  t('env switches skip the credentials', envSwitches("Deno.env.get('A_B'); Deno.env.get('SUPABASE_URL'); Deno.env.get('A_B')") === 1)
  t('trialOn is counted as a word', trialOnRefs('trialOn && x; notrialOnly; trialOn') === 2)
  console.log(fail ? `one-way selftest: ${fail} failed` : 'one-way selftest: all passed')
  process.exit(fail ? 1 : 0)
}

if (process.argv.includes('--selftest')) selftest()
else main()
