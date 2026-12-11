#!/usr/bin/env node
// DOES EACH STAGE OF THE CREATOR LOOP STILL PRODUCE REAL OUTPUT? (daily loop alarm)
//
// ⚠️ "DONE" IS NOT "WORKED". The scan failed for weeks with its job marked
// "done" and result.ok=false; the AI edit, view sync and Reddit sweep each
// produced nothing for days and nobody noticed until a person read the tables.
// This reads production once a day (ONE read-only SELECT, no model calls) and
// judges each stage on what it actually wrote in the last 24–48 hours.
//
// Verdict per stage:
//   ok     produced real output in the window
//   idle   nothing asked for it (a demand stage with no requests). Shown, not red.
//   fail   failed, produced nothing while it should have, or is stale.
// A job with status "done" and result.ok = false counts as a FAILURE.
//
// CLI:
//   --sql                         print the read-only query
//   --check --in result.json --out report.md --json report.json
//                                 judge; exit 1 when any stage fails
//   --selftest
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

// Test accounts (the panel, live-38, heartbeat) use these e-mail domains.
// Counted, and shown apart, so the report says how much came from real people.
const TEST_EMAILS = ['%panel.invalid', '%@example.com']

export const SQL = `
with
  win as (select now() - interval '48 hours' as t48, now() - interval '24 hours' as t24),
  test_users as (select id from public.profiles where email like any (array[${TEST_EMAILS.map((e) => `'${e}'`).join(', ')}])),
  j as (
    select type,
           (status = 'failed' or (status = 'done' and coalesce(result->>'ok', '') = 'false')) as bad,
           (status = 'done' and coalesce(result->>'ok', '') <> 'false') as good,
           updated_at,
           left(coalesce(error, result->>'error', result->>'reason', ''), 160) as why
      from public.jobs, win
     where updated_at > win.t48 and status in ('done', 'failed')
  ),
  w as (
    select g.id, g.user_id, (g.user_id in (select id from test_users)) as test,
           coalesce(g.is_heartbeat, false) as heartbeat
      from public.generations g, win
     where g.created_at > win.t48
  )
select json_build_object(
  'now', now(),
  'worker_last_seen', (select max(last_seen_at) from public.worker_heartbeat),
  'jobs', coalesce((select json_agg(x) from (
      select type, count(*) filter (where good) as good, count(*) filter (where bad) as bad,
             max(updated_at) filter (where good) as last_good,
             (array_agg(why order by updated_at desc) filter (where bad))[1] as last_error
        from j group by type order by type) x), '[]'::json),
  'scan_material_48h', (select count(*) from public.creator_knowledge, win
                         where created_at > win.t48 and coalesce(source, '') <> 'asked'),
  'answers_48h', (select count(*) from public.creator_knowledge, win
                   where created_at > win.t48 and source = 'asked'),
  'writes_48h', (select count(*) from w),
  'writes_real_48h', (select count(*) from w where not test),
  'writes_billable_48h', (select count(*) from w where not heartbeat),
  'charges_48h', (select count(*) from public.credit_events c, win
                   where c.created_at > win.t48 and c.delta < 0 and c.reason not like '%refund%'),
  'last_charge', (select max(created_at) from public.credit_events where delta < 0),
  'edit_projects_48h', (select count(*) from public.edit_projects, win where created_at > win.t48),
  'edit_failed_48h', (select count(*) from public.edit_projects, win where created_at > win.t48 and status = 'failed'),
  'edit_outputs_48h', (select count(*) from public.edit_outputs, win where created_at > win.t48),
  'posts_30d', (select count(*) from public.posts where coalesce(posted_at, created_at) > now() - interval '30 days'),
  'view_snapshots_48h', (select count(*) from public.post_stat_snapshots, win where taken_at > win.t48),
  'reddit_good_48h', (select count(*) from public.niche_reddit, win
                       where researched_at > win.t48 and failure is null and jsonb_array_length(items) > 0),
  'reddit_failed_48h', (select count(*) from public.niche_reddit, win
                         where researched_at > win.t48 and (failure is not null or jsonb_array_length(items) = 0)),
  'reddit_last_error', (select left(failure, 160) from public.niche_reddit, win
                         where researched_at > win.t48 and failure is not null order by researched_at desc limit 1),
  'reddit_last_good', (select max(researched_at) from public.niche_reddit where failure is null and jsonb_array_length(items) > 0),
  'playbooks_48h', (select count(*) from public.niche_playbooks, win where computed_at > win.t48),
  'playbooks_total', (select count(*) from public.niche_playbooks),
  'corpus_reads_24h', (select count(*) from public.corpus_reads, win where read_at > win.t24 and status = 'read'),
  'corpus_unreadable_24h', (select count(*) from public.corpus_reads, win where read_at > win.t24 and status <> 'read')
) as loop
`

const n = (v) => Number(v ?? 0) || 0
const ago = (from, to) => (from ? Math.round((Date.parse(to) - Date.parse(from)) / 60000) : null)
const when = (ts) => (ts ? String(ts).slice(0, 16).replace('T', ' ') + ' UTC' : 'never')

/** Pull the single row the Management API returns. */
export function firstLoop(raw) {
  const rows = Array.isArray(raw) ? raw : raw?.result ?? raw?.rows ?? []
  const v = rows[0]?.loop ?? rows[0]
  return typeof v === 'string' ? JSON.parse(v) : v ?? null
}

/** Judge each stage. Returns [{stage, state, what}]. */
export function judge(d) {
  if (!d) return [{ stage: 'Production read', state: 'fail', what: 'could not read production (query failed)' }]
  const out = []
  const add = (stage, state, what) => out.push({ stage, state, what })
  const job = (type) => (d.jobs ?? []).find((x) => x.type === type) ?? { good: 0, bad: 0 }

  // 1. Worker: everything below runs on it.
  const hb = ago(d.worker_last_seen, d.now)
  add('Worker alive', hb != null && hb <= 30 ? 'ok' : 'fail',
    hb == null ? 'no heartbeat ever' : `last heartbeat ${hb} min ago`)

  // 2. Scan of her own videos. done + ok:false is a failure.
  const s = job('scrape_dna')
  const sState = n(s.bad) && !n(s.good) ? 'fail' : n(s.good) ? 'ok' : 'idle'
  add('Scan her videos', sState,
    `${n(s.good)} ok, ${n(s.bad)} failed in 48h${s.last_error ? ` (last error: ${s.last_error})` : ''}; ${n(d.scan_material_48h)} material rows written`)

  // 3. Questions answered and saved.
  add('Questions answered', n(d.answers_48h) ? 'ok' : 'idle', `${n(d.answers_48h)} answers saved in 48h`)

  // 4. Write. 5. Charge: every write is charged once, so writes without charges fail.
  add('Write a script', n(d.writes_48h) ? 'ok' : 'idle',
    `${n(d.writes_48h)} scripts in 48h (${n(d.writes_real_48h)} from real, non-test accounts)`)
  // Heartbeat/panel writes are not charged by design; every other write is.
  const billable = n(d.writes_billable_48h)
  add('Charge for the write', !billable ? 'idle' : n(d.charges_48h) ? 'ok' : 'fail',
    `${n(d.charges_48h)} charges for ${billable} chargeable scripts in 48h; last charge ${when(d.last_charge)}`)

  // 6. AI edit: a project that failed with no finished output is a failure.
  const ev = job('editor_v2')
  const eBad = n(d.edit_failed_48h) + n(ev.bad)
  add('AI edit', n(d.edit_outputs_48h) ? 'ok' : eBad ? 'fail' : n(d.edit_projects_48h) ? 'fail' : 'idle',
    `${n(d.edit_projects_48h)} edits started, ${n(d.edit_failed_48h)} failed, ${n(d.edit_outputs_48h)} finished videos in 48h`)

  // 7. Views back: posts in the last 30 days must get view snapshots.
  add('Views back from posts', n(d.view_snapshots_48h) ? 'ok' : n(d.posts_30d) ? 'fail' : 'idle',
    `${n(d.view_snapshots_48h)} view snapshots in 48h; ${n(d.posts_30d)} posts in 30 days`)

  // 8–10. Scheduled learning loops: they run on their own, so nothing = failure.
  add('Reddit research', n(d.reddit_good_48h) ? 'ok' : 'fail',
    `${n(d.reddit_good_48h)} niches with items, ${n(d.reddit_failed_48h)} empty or failed in 48h` +
    `${d.reddit_last_error ? ` (last error: ${d.reddit_last_error})` : ''}; last good ${when(d.reddit_last_good)}`)
  add('Playbooks', n(d.playbooks_48h) ? 'ok' : 'fail',
    `${n(d.playbooks_48h)} playbooks rebuilt in 48h (${n(d.playbooks_total)} total)`)
  add('Corpus reads', n(d.corpus_reads_24h) ? 'ok' : 'fail',
    `${n(d.corpus_reads_24h)} videos read, ${n(d.corpus_unreadable_24h)} unreadable in 24h`)

  // 11. Any other job type whose every run in 48h failed (done+ok:false included).
  const covered = new Set(['scrape_dna', 'editor_v2'])
  for (const x of d.jobs ?? []) {
    if (covered.has(x.type) || !n(x.bad)) continue
    add(`Job: ${x.type}`, n(x.good) ? 'ok' : 'fail',
      `${n(x.good)} ok, ${n(x.bad)} failed in 48h${x.last_error ? ` (last error: ${x.last_error})` : ''}`)
  }
  return out
}

const ICON = { ok: '✅ ok', idle: '⚪ idle', fail: '❌ fail' }

export function report(stages) {
  const failing = stages.filter((s) => s.state === 'fail').map((s) => s.stage).sort()
  const verdict = failing.length ? 'fail' : 'ok'
  const fingerprint = createHash('sha256').update(failing.join('|')).digest('hex').slice(0, 16)
  const md = [
    failing.length
      ? `**${failing.length} loop stage(s) produced no real output or failed:** ${failing.join(', ')}.`
      : '**Every loop stage that had work produced real output.**',
    '',
    '| Stage | State | What production shows |',
    '|---|---|---|',
    ...stages.map((s) => `| ${s.stage} | ${ICON[s.state]} | ${String(s.what).replace(/\|/g, '/').replace(/\n/g, ' ')} |`),
    '',
    '_idle = nobody asked for it in the window (not an alarm). A job marked "done" with ok:false counts as failed._',
  ].join('\n')
  return { verdict, failing, fingerprint, md }
}

function selftest() {
  const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1) } }
  const now = '2026-12-11T00:00:00Z'
  const base = {
    now, worker_last_seen: '2026-12-10T23:55:00Z', jobs: [], scan_material_48h: 0, answers_48h: 3,
    writes_48h: 5, writes_real_48h: 0, writes_billable_48h: 5, charges_48h: 5, edit_projects_48h: 0, edit_failed_48h: 0, edit_outputs_48h: 0,
    posts_30d: 0, view_snapshots_48h: 0, reddit_good_48h: 2, reddit_failed_48h: 0, playbooks_48h: 4, playbooks_total: 4,
    corpus_reads_24h: 100, corpus_unreadable_24h: 3,
  }
  const st = (d, name) => judge(d).find((s) => s.stage === name)?.state
  assert(report(judge(base)).verdict === 'ok', 'healthy loop is ok')
  // done + ok:false scan = failure, never ok
  assert(st({ ...base, jobs: [{ type: 'scrape_dna', good: 0, bad: 3, last_error: 'apify 401' }] }, 'Scan her videos') === 'fail', 'scan ok:false fails')
  assert(st({ ...base, jobs: [{ type: 'scrape_dna', good: 1, bad: 2 }] }, 'Scan her videos') === 'ok', 'scan with a success is ok')
  assert(st(base, 'Scan her videos') === 'idle', 'no scans = idle')
  // writes without a charge = failure
  assert(st({ ...base, charges_48h: 0 }, 'Charge for the write') === 'fail', 'uncharged writes fail')
  assert(st({ ...base, writes_billable_48h: 0, charges_48h: 0 }, 'Charge for the write') === 'idle', 'only heartbeat writes = idle charge')
  // edit started with no output = failure
  assert(st({ ...base, edit_projects_48h: 1, edit_failed_48h: 1 }, 'AI edit') === 'fail', 'failed edit fails')
  assert(st({ ...base, edit_projects_48h: 1 }, 'AI edit') === 'fail', 'edit started, nothing out, fails')
  assert(st({ ...base, edit_projects_48h: 2, edit_failed_48h: 1, edit_outputs_48h: 1 }, 'AI edit') === 'ok', 'one finished edit is ok')
  // posts without views
  assert(st({ ...base, posts_30d: 2 }, 'Views back from posts') === 'fail', 'posts with no snapshots fail')
  // scheduled loops: nothing = failure
  assert(st({ ...base, reddit_good_48h: 0, reddit_failed_48h: 2 }, 'Reddit research') === 'fail', 'reddit empty fails')
  assert(st({ ...base, playbooks_48h: 0 }, 'Playbooks') === 'fail', 'no playbooks fails')
  assert(st({ ...base, corpus_reads_24h: 0 }, 'Corpus reads') === 'fail', 'no corpus reads fails')
  assert(st({ ...base, worker_last_seen: '2026-12-10T22:00:00Z' }, 'Worker alive') === 'fail', 'stale heartbeat fails')
  assert(st({ ...base, worker_last_seen: null }, 'Worker alive') === 'fail', 'no heartbeat fails')
  // any other job type that only failed shows up
  assert(st({ ...base, jobs: [{ type: 'assess_reference', good: 0, bad: 4 }] }, 'Job: assess_reference') === 'fail', 'other all-failed job fails')
  assert(!judge({ ...base, jobs: [{ type: 'assess_reference', good: 9, bad: 0 }] }).some((s) => s.stage.startsWith('Job:')), 'healthy jobs not listed')
  // unreadable production is red, never fine
  assert(report(judge(null)).verdict === 'fail', 'missing data fails')
  // fingerprint changes only when the failing set changes
  const a = report(judge({ ...base, playbooks_48h: 0 })), b = report(judge({ ...base, playbooks_48h: 0, writes_48h: 9, writes_billable_48h: 9, charges_48h: 9 }))
  assert(a.fingerprint === b.fingerprint, 'same failing set, same fingerprint')
  assert(a.fingerprint !== report(judge({ ...base, corpus_reads_24h: 0 })).fingerprint, 'new failure changes fingerprint')
  // Management API row shapes
  assert(firstLoop([{ loop: { now } }]).now === now, 'object row')
  assert(firstLoop([{ loop: JSON.stringify({ now }) }]).now === now, 'string row')
  assert(firstLoop([]) === null, 'empty rows')
  assert(/read_only|select json_build_object/.test(SQL) && !/\b(insert|update|delete|drop|alter|create)\b/i.test(SQL.replace(/created_at|updated_at/g, '')), 'query is read-only')
  console.log('loop_health selftest: all passed')
}

function main(argv) {
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined }
  if (argv.includes('--selftest')) return selftest()
  if (argv.includes('--sql')) { process.stdout.write(SQL); return }
  if (argv.includes('--check')) {
    let data = null
    try { data = firstLoop(JSON.parse(fs.readFileSync(arg('--in'), 'utf8'))) } catch { data = null }
    const r = report(judge(data))
    if (arg('--out')) fs.writeFileSync(arg('--out'), r.md + '\n')
    if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify({ verdict: r.verdict, failing: r.failing, fingerprint: r.fingerprint }))
    console.log(r.md)
    process.exit(r.verdict === 'ok' ? 0 : 1)
  }
  console.error('usage: loop_health.mjs --selftest | --sql | --check --in f --out f --json f')
  process.exit(2)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2))
