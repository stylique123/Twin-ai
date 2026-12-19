#!/usr/bin/env node
// THE THING THAT ACTUALLY USES THE PRODUCT, ON A SCHEDULE.
//
// ⚠️ EVERY GUARD WE HAD ASKED A QUESTION ABOUT THE CODE. None asked whether
// the product still works. `generate-blueprint` could not boot for two days;
// the deploy said SUCCESS, CI was green throughout, and a person found it.
//
// ⚖️ TWO VARIANTS EVERY HOUR, AND THE SECOND IS NOT DECORATION.
//   reference  a generation from a FIXED FILE ON OUR OWN STORAGE
//   idea       a generation from a FIXED SENTENCE, no reference at all
// The idea variant is what would have caught this outage on the path that has
// no reference to blame. It shares the run's setup, so it costs one more call.
//
// ⚠️ THE REFERENCE IS OUR OWN FILE, NOT A TIKTOK URL, AND THAT IS DELIBERATE.
// A public URL can be deleted, geo-blocked or rate-limited, and then the
// heartbeat alerts on somebody else's platform. Paging yourself at 3am about
// TikTok's availability is how you learn to ignore the pager.
//
// ⚠️⚠️ AND THE SUPPLIED REFERENCE IS A YOUTUBE SHORT, SO THAT WARNING IS NOT
// HYPOTHETICAL — IT IS MEASURED. The real assess job against it on 2026-09-08
// returned `outcome: assessed`, `rejected: 0`, 18 fields accepted (the speech
// gate takes it) alongside `visual_ran: false`,
// `visual_failure_code: UNKNOWN_DOWNLOAD_FAILURE` and
// `paid_because: free_path_failed`. Two consequences are wired rather than
// remembered:
//   · a download failure is DIGEST, never a page — see `runFromAssess`;
//   · the run must never fall through to the PAID transcript path, because a
//     monitor that can spend money spends it hourly, forever.

import { ingestForHeartbeat, scriptText } from './heartbeatIngest.mjs'
import {
  decideHeartbeat, runIsBad, INITIAL_PAGE_STATE, PAGE_IF_SLOWER_THAN_MS,
  wrongVoiceFinding, sponsoredSpokenAsLivedFinding, lengthBandFinding,
  downloadFailureFinding, paidPathFinding, runFromAssess,
} from '../../packages/shared/src/ops/heartbeatPolicy.ts'
import {
  pageBody, digestMarkdown, pageAction, PAGE_LABEL, PAGE_TITLE,
  monitorBody, monitorAction, MONITOR_LABEL, MONITOR_TITLE,
} from '../../packages/shared/src/ops/heartbeatMessage.ts'
import { appendFile } from 'node:fs/promises'

const SELFTEST = process.argv.includes('--selftest')
const DRY_RUN = process.argv.includes('--dry-run')
// ⚠️ THE MERGE GATE, MADE RUNNABLE. The owner's condition for merging this was
// behavioural, not a checkbox: "run one cycle manually and confirm an email
// arrives. If it can't page you on demand, it can't page you at 3am." This flag
// sends a REAL page through the REAL transport without generating anything, so
// the claim can be tested today rather than asserted.
//
// ⚖️ IT IS DELIBERATELY NOT A MOCK. A test that exercises a fake transport
// proves the formatting and nothing about whether a message arrives, which is
// the only thing in doubt.
const PAGE_TEST = process.argv.includes('--page-test')

// The frozen store. Set up once, never edited — see 0190's header for why.
export const FROZEN_STORE = {
  voiceId: process.env.HEARTBEAT_VOICE_ID ?? 'twin-heartbeat-voice',
  ownedProductName: 'Ledger Notebook',
  sponsoredNeverUsedProductName: 'Northwind Serum',
  lengthBand: { min: 90, max: 160 },
}

export const IDEA_SENTENCE =
  'Why I stopped keeping three notebooks and went back to one.'

/** Findings the frozen store makes decidable, gathered in one place so the
 *  runner cannot check some and forget others. */
export function inspect(script, producedVoiceId, run = {}) {
  return [
    wrongVoiceFinding(FROZEN_STORE, producedVoiceId),
    sponsoredSpokenAsLivedFinding(FROZEN_STORE, script),
    lengthBandFinding(FROZEN_STORE, script),
    // ⚖️ THE TWO PLATFORM FACTS, IN THE SAME LIST AS THE SCRIPT FACTS, so the
    // runner cannot check some and forget others — the reason this function
    // exists at all.
    downloadFailureFinding(run),
    paidPathFinding(run),
  ].filter(Boolean)
}

/**
 * ⚠️ A MONITOR MUST NOT BE ABLE TO SPEND MONEY, AND THIS IS THE GUARD.
 *
 * The assess path falls through to a PAID transcript service when the free one
 * fails — measured on this very URL. Hourly, that is 24 paid fetches a day for
 * a monitor, growing silently until an invoice explains it.
 *
 * ⚖️ IT REFUSES THE FALLTHROUGH RATHER THAN BUDGETING IT. A cap would still
 * spend, would need tuning, and would fail open the week the free path breaks.
 * The run uses what the free path returned; if that is nothing, the REFERENCE
 * variant says so in the digest — and the idea variant, which needs no download
 * at all, still answers the question the heartbeat is asking.
 */
export const ASSESS_OPTIONS = Object.freeze({ allow_paid_transcript: false })
// ⚠️ 2026-10-10: WITHOUT A GOAL THE ACCOUNT'S STORED BRIEF DECIDES IT. The test
// account's brief sells, and it has a product library, so the readiness gate
// asked "which one is this video about?" (409 READINESS_INCOMPLETE,
// missing=selected_product) on both variants. That gate is right for a creator;
// the app always sends a goal. The heartbeat now does too: a non-selling one,
// so it checks that a script gets written, not which product it is about.
export const HEARTBEAT_GOAL = 'educate'
// The readiness gate asks a short request with nothing stored behind it for
// "one real thing this video should say" (READINESS_INCOMPLETE missing=claims).
// A creator answers on the card; the heartbeat answers the same field, with a
// fixed, made-up answer that fits IDEA_SENTENCE. It is the monitor's input,
// never anyone's real material.
export const HEARTBEAT_ANSWERS = Object.freeze({
  claims: 'I kept a work notebook, a home notebook and an ideas notebook, and lost track of all three. One notebook with dated pages means I always know where a thought went and I actually reread it on Sundays.',
})
// A goal alone is not enough: an account whose brief names an offer is asked
// "which one is this video about?" whatever the goal. The heartbeat answers the
// way a creator can — "None of these" (`selected_product_id: 'none'`).

// ── THE PAGER'S MEMORY, READ AND WRITTEN ──────────────────────────────────
//
// ⚠️ WITHOUT THIS THE POLICY CANNOT BE "PAGE ONCE". `decideHeartbeat` is a pure
// function of the PREVIOUS state; if nothing loads and stores that state, every
// run starts from INITIAL_PAGE_STATE, every failure looks like the first one,
// and the thing pages 48 times a day. The table (0190) existed in the first
// draft of this PR and nothing read it — `check_column_readers` caught exactly
// that and was right to.

/** DB row → policy state.
 *
 *  ⚠️ `last_paged_at` NULL MEANS "NEVER PAGED", AND MUST STAY null. Coercing it
 *  to 0 or Date.now() would each be a different lie: 0 makes the reminder
 *  arithmetic say "an hour has passed" on a state that never paged, and now()
 *  says the opposite. The policy handles null explicitly — it pages — so the
 *  mapping's only job is to not destroy the distinction.
 */
export function rowToState(row) {
  if (!row) return INITIAL_PAGE_STATE
  return {
    failing: row.failing === true,
    lastPagedAt: row.last_paged_at == null ? null : Date.parse(row.last_paged_at),
  }
}

/** Policy state → the columns 0190 declares. */
export function stateToRow(state) {
  return {
    id: true,
    failing: state.failing,
    last_paged_at: state.lastPagedAt === null ? null : new Date(state.lastPagedAt).toISOString(),
    updated_at: new Date().toISOString(),
  }
}

export async function loadPageState(db) {
  const { data, error } = await db
    .from('heartbeat_page_state')
    .select('failing, last_paged_at')
    .maybeSingle()
  // A read that FAILED is not a state that says "healthy". Throwing here is
  // deliberate: continuing on a failed read would silently reset the pager to
  // "never paged" and re-page on a break we already reported.
  if (error) throw new Error(`heartbeat_page_state unreadable: ${error.message}`)
  return rowToState(data)
}

export async function savePageState(db, state) {
  const { error } = await db.from('heartbeat_page_state').upsert(stateToRow(state))
  if (error) throw new Error(`heartbeat_page_state unwritable: ${error.message}`)
}

// ── THE TRANSPORT ─────────────────────────────────────────────────────────
//
// ⚠️ ONE OPEN ISSUE PER OUTAGE, FOUND BY LABEL. Creating a new issue each time
// would reinvent 24-pages-a-day in the transport with the policy still green —
// so the search comes first and the create is the fallback, never the default.
//
// ⚖️ AND THE SEARCH IS BY LABEL, NOT BY TITLE. A title is prose somebody will
// eventually reword; the label is the key, and `PAGE_LABEL` is a string nobody
// would put on a hand-filed issue by accident.

const GH = 'https://api.github.com'

function ghHeaders(token) {
  return {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'content-type': 'application/json',
    'x-github-api-version': '2022-11-28',
  }
}

/** ⚠️ A NON-2XX FROM THE PAGER IS ITSELF A PAGE-WORTHY EVENT, and there is
 *  nowhere left to send it — so it throws, the workflow step goes red, and
 *  GitHub emails the owner about the failed run. The delivery failing loudly is
 *  the last line of defence against silence that looks like health. */
async function gh(token, method, path, body) {
  const res = await fetch(`${GH}${path}`, {
    method, headers: ghHeaders(token), body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    throw new Error(`github ${method} ${path} -> ${res.status} ${(await res.text()).slice(0, 300)}`)
  }
  return res.json()
}

/** The one open page issue, or null. */
export async function findOpenPage(token, repo, label = PAGE_LABEL) {
  const issues = await gh(token, 'GET',
    `/repos/${repo}/issues?state=open&labels=${encodeURIComponent(label)}&per_page=1`)
  return Array.isArray(issues) && issues.length > 0 ? issues[0] : null
}

/**
 * Send a page. Returns what it did, so the caller can print it and the
 * selftest can assert on it.
 *
 * ⚠️ RECOVERY CLOSES THE ISSUE RATHER THAN OPENING ONE. A "recovered" page with
 * no open issue means the pager and the world disagree — the outage was closed
 * by hand, or state was lost. It comments nowhere and says so rather than
 * filing a cheerful new issue nobody asked for.
 */
export async function deliverPage(ctx, { token, repo }) {
  const body = pageBody(ctx)
  const open = await findOpenPage(token, repo)
  // ⚖️ THE RULE IS `pageAction`'S, NOT THIS FUNCTION'S. Everything below is
  // transport; the decision is a pure function with its own tests.
  const action = pageAction(ctx.reason, open !== null)

  if (action === 'skipped_no_open_page') return { action }

  if (action === 'closed') {
    await gh(token, 'POST', `/repos/${repo}/issues/${open.number}/comments`, { body })
    await gh(token, 'PATCH', `/repos/${repo}/issues/${open.number}`, { state: 'closed' })
    return { action, number: open.number }
  }

  if (action === 'commented') {
    await gh(token, 'POST', `/repos/${repo}/issues/${open.number}/comments`, { body })
    return { action, number: open.number }
  }

  // ⚖️ THE LABEL IS CREATED IF IT DOES NOT EXIST, because a 422 on an unknown
  // label would fail the very first page this thing ever sends — the one run
  // where nobody is watching for a failure yet.
  await gh(token, 'POST', `/repos/${repo}/labels`,
    { name: PAGE_LABEL, color: 'b60205', description: 'Opened by the heartbeat. Closed on recovery.' })
    .catch(() => {})
  const made = await gh(token, 'POST', `/repos/${repo}/issues`,
    { title: PAGE_TITLE, body, labels: [PAGE_LABEL] })
  return { action, number: made.number }
}

/**
 * Report that the MONITOR could not run — a different fact from "Twin is down",
 * carried on a different issue.
 *
 * ⚠️ IT NEEDS ONLY THE GITHUB TOKEN, WHICH IS WHY IT CAN SPEAK AT ALL. Every
 * other input — Supabase, the account, the reference — is a thing that may be
 * the reason we are here. A reporter that depends on the failed subsystem is
 * not a reporter.
 */
export async function deliverMonitorPage(ctx, { token, repo, state }) {
  const open = await findOpenPage(token, repo, MONITOR_LABEL)
  const action = monitorAction(state, open !== null)

  if (action === 'skipped_no_open_page' || action === 'skipped_already_open') return { action }

  if (action === 'closed') {
    await gh(token, 'POST', `/repos/${repo}/issues/${open.number}/comments`,
      { body: '**The monitor is running again.** A cycle got past setup and reached the '
        + 'product, so the gap this issue describes is closed.' })
    await gh(token, 'PATCH', `/repos/${repo}/issues/${open.number}`, { state: 'closed' })
    return { action, number: open.number }
  }

  await gh(token, 'POST', `/repos/${repo}/labels`,
    { name: MONITOR_LABEL, color: 'd93f0b', description: 'The heartbeat could not run at all.' })
    .catch(() => {})
  const made = await gh(token, 'POST', `/repos/${repo}/issues`,
    { title: MONITOR_TITLE, body: monitorBody(ctx), labels: [MONITOR_LABEL] })
  return { action, number: made.number }
}

/**
 * The digest. Two sinks, NEITHER of which notifies anybody.
 *
 * ⚠️ THIS IS THE HALF THAT MUST NOT REACH THE PAGER. Length outside the band, a
 * claim restriction, the wrong voice, a download failure, the paid fallthrough
 * — all real, none worth waking somebody for, and routing any of them to the
 * issue is how the pager gets muted. `heartbeatMessage.ts` has no transport for
 * digests at all, so this cannot drift by accident.
 */
export async function deliverDigest(findings, { db, summaryPath }) {
  const md = digestMarkdown(findings)
  if (summaryPath) {
    await appendFile(summaryPath, `\n### heartbeat digest\n\n${md}\n`)
  }
  if (db && findings.length > 0) {
    // `ops_events` is the table an operator already watches — NOT `ops_alerts`,
    // which has never existed in any migration and is the exact mistake
    // `check_table_names_exist` was written for.
    const { error } = await db.from('ops_events').insert({
      kind: 'heartbeat_digest',
      detail: { findings },
    })
    if (error) console.warn('digest row not written:', error.message)
  }
  return md
}

// ── The self-test: the policy, exercised THROUGH this runner ───────────────
//
// ⚖️ A POLICY UNIT-TESTED IN ISOLATION AND CALLED BY NOBODY IS THE DEFECT THIS
// REPOSITORY KEEPS PAYING FOR. This runs the same decisions the scheduled job
// will, with no network and no database, so the wiring is checked and not
// merely the arithmetic.
if (SELFTEST) {
  let fail = 0
  const check = (name, ok, detail = '') => {
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`)
    if (!ok) fail++
  }

  const dead = (at) => ({ at, mode: 'reference', failed: 'non-2xx from generate-blueprint', durationMs: null })
  const good = (at) => ({ at, mode: 'idea', failed: null, durationMs: 42_000 })

  let state = INITIAL_PAGE_STATE
  const pages = []
  for (let i = 0; i < 24; i++) {
    const d = decideHeartbeat(state, dead(i * 30 * 60_000))
    state = d.nextState
    if (d.page) pages.push({ at: i * 30, page: d.page })
  }
  // 24 runs over 12 hours: one page at the break, then one an hour.
  check('one page on the break, then hourly — never once per run',
    pages[0].page === 'started_failing' && pages.length === 12,
    `pages=${pages.length} first=${pages[0]?.page}`)

  const back = decideHeartbeat(state, good(99 * 60 * 60_000))
  check('recovery pages', back.page === 'recovered', String(back.page))
  check('and then goes quiet', decideHeartbeat(back.nextState, good(100 * 60 * 60_000)).page === null)

  check('a slow run pages even though a script arrived',
    runIsBad({ at: 0, mode: 'reference', failed: null, durationMs: PAGE_IF_SLOWER_THAN_MS + 1 }))
  check('an unmeasured duration does not read as fast',
    decideHeartbeat(INITIAL_PAGE_STATE, { at: 0, mode: 'idea', failed: null, durationMs: null })
      .digest.some((f) => f.kind === 'duration_not_measured'))

  // The frozen store's checks, through `inspect` — the function the scheduled
  // run calls, not the individual checkers.
  const wrong = inspect('word '.repeat(120), 'someone-else')
  check('a script from another voice is caught', wrong.some((f) => f.kind === 'wrong_voice'),
    JSON.stringify(wrong))
  const lived = inspect(`I have used ${FROZEN_STORE.sponsoredNeverUsedProductName} for months. ${'w '.repeat(110)}`, FROZEN_STORE.voiceId)
  check('testifying to the sponsored product is caught',
    lived.some((f) => f.kind === 'sponsored_product_spoken_as_lived'), JSON.stringify(lived))
  const clean = inspect('word '.repeat(120), FROZEN_STORE.voiceId)
  check('a healthy script produces no findings', clean.length === 0, JSON.stringify(clean))

  // ── THE TWO PLATFORM RULES, ON THE RESULT PRODUCTION ACTUALLY RETURNED ───
  //
  // ⚠️ ASSERTED THROUGH `runFromAssess`, WHERE THE DECISION IS MADE. A first
  // version checked a hand-built run and passed with the classification
  // DELETED — a run carrying a script was never bad in the first place, so the
  // assertion proved nothing. This is the exact shape the job came back in.
  const realResult = {
    status: 'done', error: '', script: 'word '.repeat(120), durationMs: 41000,
    visual_failure_code: 'UNKNOWN_DOWNLOAD_FAILURE', paid_because: 'free_path_failed',
  }
  const fromReal = runFromAssess(0, 'reference', realResult)
  check('the measured production result does NOT page', runIsBad(fromReal) === false)
  check('its download failure is carried, not dropped',
    fromReal.visualFailureCode === 'UNKNOWN_DOWNLOAD_FAILURE')
  check('and the paid fallthrough is carried too', fromReal.paidPath === true)

  // ⚠️ THE LIE A STATUS FIELD CAN TELL. Measured: one of the eight most recent
  // YouTube assess jobs reports `done` while carrying a 400.
  const lying = runFromAssess(0, 'reference',
    { status: 'done', error: 'YouTube transcript service error 400', script: '' })
  check('a job that says done with no script is a FAILURE', runIsBad(lying) === true)
  check('and the failure names what actually went wrong',
    (lying.failed ?? '').includes('400'), String(lying.failed))
  check('a done job with neither script nor error still fails, and says so',
    (runFromAssess(0, 'idea', { status: 'done', script: '' }).failed ?? '').includes('no script'))

  const downloaded = inspect('word '.repeat(120), FROZEN_STORE.voiceId, fromReal)
  check('a download failure reaches the digest',
    downloaded.some((f) => f.kind === 'reference_download_failed'), JSON.stringify(downloaded))
  check('and the paid fallthrough reaches it as well',
    downloaded.some((f) => f.kind === 'paid_path_used'), JSON.stringify(downloaded))
  check('the paid path is refused, not budgeted', ASSESS_OPTIONS.allow_paid_transcript === false)

  // The state mapping, which is where a null can quietly become a number.
  check('a never-paged row maps to null, not to zero',
    rowToState({ failing: true, last_paged_at: null }).lastPagedAt === null)
  check('a missing row is the initial state, not a failing one',
    rowToState(null).failing === false && rowToState(null).lastPagedAt === null)
  check('a stored timestamp round-trips',
    rowToState({ failing: true, last_paged_at: '2026-09-08T12:00:00.000Z' }).lastPagedAt
      === Date.parse('2026-09-08T12:00:00.000Z'))
  check('null survives the write mapping too',
    stateToRow({ failing: true, lastPagedAt: null }).last_paged_at === null)
  check('the write names the single-row id so two opinions cannot exist',
    stateToRow({ failing: false, lastPagedAt: 0 }).id === true)

  // ⚠️ THE WHOLE POINT, ASSERTED END TO END: state that round-trips through the
  // table keeps the pager quiet. A mapping bug here would restore the 48-pages-
  // a-day behaviour with every unit test still green.
  {
    const first = decideHeartbeat(INITIAL_PAGE_STATE, dead(0))
    const persisted = rowToState({
      failing: stateToRow(first.nextState).failing,
      last_paged_at: stateToRow(first.nextState).last_paged_at,
    })
    check('state survives a round-trip through the table and stays quiet',
      first.page === 'started_failing' && decideHeartbeat(persisted, dead(30 * 60_000)).page === null)
  }

  // ⚠️ THE DAILY FULL RUN MUST HAPPEN EVEN WHEN GITHUB SKIPS HOUR 6 (14 Dec: it did not for 2 days).
  {
    const H = 3600_000, now = Date.UTC(2026, 11, 14, 7, 50)
    const due = (o) => fullRunDue({ event: 'schedule', hourUtc: 7, fullHourUtc: 6, lastScriptAtMs: now - 30 * H, nowMs: now, ...o })
    check('hour 6 is a full run', due({ hourUtc: 6, lastScriptAtMs: now - H }) === true)
    check('a manual dispatch is a full run', due({ event: 'workflow_dispatch', lastScriptAtMs: now - H }) === true)
    check('hour 7 with no script for 30h is a full run (the skipped-hour case)', due({}) === true)
    check('hour 7 with no script ever is a full run', due({ lastScriptAtMs: null }) === true)
    check('hour 7 with a script 2h ago is only a health check', due({ lastScriptAtMs: now - 2 * H }) === false)
    check('before the full hour, never a full run on the gap rule', due({ hourUtc: 3 }) === false)
  }

  // ── THE MONITOR'S OWN CHANNEL, THROUGH THIS RUNNER ──────────────────────
  //
  // ⚖️ THE FAILURE THIS GUARDS WAS NOT A WRONG ANSWER, IT WAS NO ANSWER. So
  // the assertion that matters is the quiet one: a misconfiguration that
  // repeats hourly must open ONE issue, not twenty-four a day.
  check('a dead monitor opens one issue and then stays quiet',
    monitorAction('down', false) === 'opened' && monitorAction('down', true) === 'skipped_already_open')
  check('a monitor that starts working again closes its own issue',
    monitorAction('up', true) === 'closed' && monitorAction('up', false) === 'skipped_no_open_page')
  // ⚠️ THE TWO CHANNELS MUST NOT SHARE A KEY. One label would let a Twin
  // recovery close a monitor issue that nothing has fixed.
  check('the monitor page is a different issue from the product page',
    MONITOR_LABEL !== PAGE_LABEL && MONITOR_TITLE !== PAGE_TITLE)
  {
    const body = monitorBody({ detail: 'Invalid login credentials', at: 0, runUrl: null })
    check('the monitor body refuses to imply Twin is broken',
      body.includes("Twin's health is unknown") && !/Twin is not producing/.test(body), body.slice(0, 120))
    check('and it says nobody is watching until a human acts',
      body.includes('nobody is watching'))
  }

  console.log(fail === 0 ? '\nheartbeat selftest: OK' : `\nheartbeat selftest: ${fail} FAILED`)
  process.exit(fail === 0 ? 0 : 1)
}

if (DRY_RUN) {
  console.log('heartbeat dry run — configuration only, no calls made')
  console.log(`  voice          ${FROZEN_STORE.voiceId}`)
  console.log(`  reference      ${process.env.HEARTBEAT_REFERENCE_URL ?? '(unset — set HEARTBEAT_REFERENCE_URL)'}`)
  console.log(`  idea sentence  ${IDEA_SENTENCE}`)
  console.log(`  pages if slower than  ${PAGE_IF_SLOWER_THAN_MS / 1000}s`)
  process.exit(0)
}

// ── PAGE TEST: the delivery path, on demand, spending nothing ─────────────
//
// ⚠️ THIS IS THE MERGE GATE. It sends a real page through the real transport
// with a synthetic cause, so "it can page you on demand" is something you have
// SEEN rather than something this file claims. It needs only GITHUB_TOKEN and
// GITHUB_REPOSITORY — no Supabase context, no voice, no reference, no
// generation — which is what makes it runnable before the rest is configured.
if (PAGE_TEST) {
  const token = requireEnv('GITHUB_TOKEN')
  const repo = requireEnv('GITHUB_REPOSITORY')
  const result = await deliverPage({
    reason: 'started_failing',
    mode: 'reference',
    // ⚖️ THE BODY SAYS IT IS A TEST, IN THE FIRST LINE OF THE FAILURE ITSELF.
    // A page indistinguishable from a real outage is a page that teaches the
    // reader to distrust the next real one.
    failed: 'PAGE TEST — no generation was attempted and nothing is actually broken',
    durationMs: null,
    at: Date.now(),
    runUrl: process.env.GITHUB_SERVER_URL && process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : null,
  }, { token, repo })
  console.log(`page test: ${result.action}${result.number ? ` #${result.number}` : ''}`)
  console.log('If an email did not arrive, the pager does not work — do not merge on the code alone.')
  process.exit(0)
}

// ── ERROR STATUS AS AN ANNOTATION (owner 13 Oct) ─────────────────────────
// Job logs cannot be read after the fact; annotations can. A failing exit
// prints its stage and a short reason as `::error title=heartbeat-status::`, so
// a red run says whether it was configuration, setup, a timeout or an HTTP
// status. Long digit and token-like runs are masked; nothing else is printed.
function errorStatus(stage, detail) {
  const safe = String(detail ?? '').replace(/[A-Za-z0-9_\-.]{32,}/g, '[masked]').replace(/[\r\n]+/g, ' ').slice(0, 200)
  console.log(`::error title=heartbeat-status::${stage}: ${safe}`)
}
process.on('uncaughtException', (e) => { errorStatus('uncaught', e instanceof Error ? e.message : String(e)); process.exit(1) })
process.on('unhandledRejection', (e) => { errorStatus('unhandled', e instanceof Error ? e.message : String(e)); process.exit(1) })

// ── LIVE ──────────────────────────────────────────────────────────────────
//
// ⚠️ EVERY PIECE OF CONFIGURATION IS REQUIRED EXPLICITLY, and the run dies
// naming the one that is missing. The alternative — defaulting a value and
// carrying on — produces a heartbeat that runs, reports success, and is
// measuring something other than the product. That is worse than not running.
function requireEnv(name) {
  const v = process.env[name]
  if (!v) {
    console.error(`heartbeat: ${name} is not set. A heartbeat that runs without its `
      + `configuration reports health it never measured.`)
    errorStatus('config', `${name} is not set`)
    process.exit(2)
  }
  return v
}

// ⚠️⚠️ THE PAGER'S OWN CREDENTIALS COME FIRST, AND NOTHING MAY BE READ BEFORE
// THEM. Everything below can fail, and the only way to SAY it failed is this
// token. Reading Supabase configuration first — as this file did until the
// monitor spent its first two weeks dead and silent — means the process exits
// while the one channel that could have reported it is still unopened.
//
// ⚖️ THESE TWO STILL EXIT RATHER THAN PAGE, BECAUSE THERE IS NOWHERE TO PAGE
// TO. A red run is genuinely all that is left, and pretending otherwise would
// be the third layer of the same mistake.
const GH_TOKEN = requireEnv('GITHUB_TOKEN')
const GH_REPO = requireEnv('GITHUB_REPOSITORY')

const SETUP_RUN_URL = process.env.GITHUB_SERVER_URL && process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_SERVER_URL}/${GH_REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : null

/** Like `requireEnv`, but THROWS so the caller can report it instead of dying
 *  where it stands. `requireEnv` exits the process, which is correct for the
 *  pager's own token and fatal for everything after it. */
function needEnv(name) {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is not set`)
  return v
}

// ── SETUP, WHICH IS ALLOWED TO FAIL OUT LOUD ──────────────────────────────
//
// ⚠️ EVERY LINE IN HERE USED TO BE TOP-LEVEL, AND EACH ONE COULD END THE RUN
// WITHOUT A WORD TO ANYBODY. 75 of 75 scheduled runs died on the sign-in inside
// this block and `count(*) filter (where is_heartbeat)` stayed at 0 across 154
// production generations — a monitor that had never measured the product once,
// reporting nothing, for as long as it had existed.
let SUPABASE_URL, SERVICE_KEY, ANON_KEY, REFERENCE_URL, db, ACCESS_TOKEN
try {
  SUPABASE_URL = needEnv('SUPABASE_URL')
  SERVICE_KEY = needEnv('SUPABASE_SERVICE_ROLE_KEY')
  ANON_KEY = needEnv('SUPABASE_ANON_KEY')
  REFERENCE_URL = needEnv('HEARTBEAT_REFERENCE_URL')

  const { createClient } = await import('@supabase/supabase-js')
  // Service client: the pager's memory and the digest row. NOT the generation.
  db = createClient(SUPABASE_URL, SERVICE_KEY)

  ACCESS_TOKEN = await heartbeatToken(SUPABASE_URL, ANON_KEY)
} catch (e) {
  const detail = e instanceof Error ? e.message : String(e)
  // ⚠️ THE CAUSE IS LOGGED BEFORE THE PAGE IS ATTEMPTED, NOT AFTER. If delivery
  // itself throws — a revoked token, GitHub down — a report written afterwards
  // is a report nobody gets, and the run log would show the delivery error with
  // no trace of what it was trying to report.
  console.error(`heartbeat could not start: ${detail}`)
  errorStatus('setup', detail)
  const result = await deliverMonitorPage(
    { detail, at: Date.now(), runUrl: SETUP_RUN_URL },
    { token: GH_TOKEN, repo: GH_REPO, state: 'down' })
  console.error(`monitor page: ${result.action}${result.number ? ` #${result.number}` : ''}`)
  // ⚖️ EXIT 1, DELIBERATELY UNLIKE THE PRODUCT PATH. That path exits 0 even
  // when it pages, so GitHub does not notify twice about one outage — the page
  // IS the signal and the run did its job. This run did not: it measured
  // nothing. A green tick on a cycle that never touched the product is the
  // same lie in the Actions tab that this whole file exists to stop telling.
  process.exit(1)
}

// ⚠️ RECOVERY IS CLAIMED ONLY HERE, AFTER SETUP ACTUALLY SUCCEEDED — never from
// a Twin recovery. The two channels measure different things and one must not
// close the other's issue.
{
  const result = await deliverMonitorPage(
    { detail: '', at: Date.now(), runUrl: SETUP_RUN_URL },
    { token: GH_TOKEN, repo: GH_REPO, state: 'up' })
  if (result.action === 'closed') console.log(`monitor page closed #${result.number}`)
}

// ⚠️ THE HEARTBEAT IS A REAL ACCOUNT, NOT THE SERVICE ROLE, AND IT HAS TO BE.
// `generate-blueprint` calls `auth.getUser()` and returns 401 without a user —
// checked in the function rather than assumed — so a service-key request would
// measure the 401 path forever and report the product healthy the whole time.
//
// ⚖️ AND IT IS THE SAME ACCOUNT THE EDGE FLAGS AS THE HEARTBEAT. `is_heartbeat`
// is derived server-side from this user's id, so the corpus exclusion cannot be
// spoofed by any other caller and cannot be forgotten by this one.
async function heartbeatToken(url, anonKey) {
  const { createClient } = await import('@supabase/supabase-js')
  const auth = createClient(url, anonKey)
  const { data, error } = await auth.auth.signInWithPassword({
    email: needEnv('HEARTBEAT_USER_EMAIL'),
    password: needEnv('HEARTBEAT_USER_PASSWORD'),
  })
  // A monitor that cannot log in has learned nothing about whether the product
  // works — so this throws rather than being classified as a product failure.
  // Paging "Twin is broken" when the truth is "the monitor's password expired"
  // is how a pager loses its credibility.
  if (error || !data?.session?.access_token) {
    throw new Error(`heartbeat could not sign in: ${error?.message ?? 'no session returned'}`)
  }
  return data.session.access_token
}


/**
 * One variant, end to end.
 *
 * ⚠️ THE CLOCK STARTS BEFORE THE CALL AND STOPS AFTER IT, INCLUDING ON THE
 * FAILURE PATH. Timing only the successes would make "it got slow" invisible
 * exactly when it matters, because the slowest runs are the ones that time out.
 */
async function runVariant(mode) {
  const started = Date.now()
  let transcript_id
  if (mode === 'reference') {
    try {
      transcript_id = await ingestForHeartbeat({ url: REFERENCE_URL, supabaseUrl: SUPABASE_URL, anonKey: ANON_KEY, token: ACCESS_TOKEN })
    } catch (e) {
      return { run: { at: Date.now(), mode, failed: `reference read failed: ${e instanceof Error ? e.message : String(e)}`, durationMs: Date.now() - started }, script: '', voiceId: null }
    }
  }
  const body = mode === 'reference'
    ? { start: 'reference', skip_questions: true, reference_url: REFERENCE_URL, transcript_id, goal: HEARTBEAT_GOAL, selected_product_id: 'none', readiness_answers: HEARTBEAT_ANSWERS, ...ASSESS_OPTIONS }
    // ⚠️ AUDIT 2026-10-02: the writer reads `reference_note`; `idea` was never a
    // field it accepts, so every idea beat was a 400 "describe your idea".
    : { start: 'idea', skip_questions: true, reference_note: IDEA_SENTENCE, goal: HEARTBEAT_GOAL, selected_product_id: 'none', readiness_answers: HEARTBEAT_ANSWERS, ...ASSESS_OPTIONS }
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/generate-blueprint`, {
      method: 'POST',
      headers: {
        // ⚖️ THE ACCOUNT'S OWN TOKEN. The corpus flag is set from this user's
        // id server-side — nothing here asks to be excluded, because a request
        // that can ask to be excluded is a request anyone can make.
        authorization: `Bearer ${ACCESS_TOKEN}`,
        apikey: ANON_KEY,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    })
    const durationMs = Date.now() - started
    if (!res.ok) {
      // The writer's own reason (a code like READINESS_INCOMPLETE, a question it
      // needs answered) — without it a 409 is undiagnosable from the log.
      const raw = await res.text().catch(() => '')
      const why = raw.replace(/\s+/g, ' ').slice(0, 300)
      console.log(`${mode} rejected ${res.status}: ${why}`)
      // Job logs are not readable from every place this is checked, but
      // annotations are. Codes and field names only: the repo can be public.
      try {
        const j = JSON.parse(raw)
        const fields = Array.isArray(j.questions) ? j.questions.map((q) => q?.field).filter(Boolean).join(',') : ''
        console.log(`::warning title=heartbeat-refusal::${mode} ${res.status} ${String(j.code ?? 'no-code')}${fields ? ` missing=${fields}` : ''}`)
      } catch { console.log(`::warning title=heartbeat-refusal::${mode} ${res.status} unparsed`) }
      return { run: { at: Date.now(), mode, failed: `non-2xx from generate-blueprint: ${res.status}`, durationMs }, script: '', voiceId: null }
    }
    const json = await res.json()
    // ⚖️ CLASSIFIED BY THE POLICY, NOT HERE. `runFromAssess` already knows that
    // `status: done` with no script is a failure — measured on a real job that
    // reported done while carrying a 400 — and duplicating that judgement here
    // is how the two copies come to disagree.
    return {
      run: runFromAssess(Date.now(), mode, { ...json, script: scriptText(json), durationMs }),
      script: scriptText(json),
      voiceId: json.voice_id ?? null,
    }
  } catch (e) {
    return {
      run: { at: Date.now(), mode, failed: `request threw: ${e instanceof Error ? e.message : String(e)}`, durationMs: Date.now() - started },
      script: '', voiceId: null,
    }
  }
}

// ⚖️ OWNER DECISION 12 OCT (cost): hourly FREE health check, one FULL run a day.
// The full run writes two real scripts (about $0.05 each). The health check
// sends an empty request that generate-blueprint refuses before any model
// call: it proves the function boots, signs the account in and reaches the
// database. A manual dispatch is always a full run.
const FULL_HOUR_UTC = Number(process.env.HEARTBEAT_FULL_HOUR_UTC ?? '6')
// ⚠️ "THE 06 UTC RUN" NEVER CAME (T27/T59, 14 Dec): GitHub fires an hourly cron
// only a few times a day, and none of the last 5 fell in hour 6, so no full run
// (and no generation) happened for two days while every run said "ok". A full
// run now also happens when the heartbeat account has made no script in the
// last 20 hours, at any hour from FULL_HOUR_UTC on.
export function fullRunDue({ event, hourUtc, fullHourUtc, lastScriptAtMs, nowMs }) {
  if (event === 'workflow_dispatch') return true
  if (hourUtc === fullHourUtc) return true
  if (hourUtc < fullHourUtc) return false
  return lastScriptAtMs == null || nowMs - lastScriptAtMs >= 20 * 60 * 60 * 1000
}

async function runHealth() {
  const started = Date.now()
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/generate-blueprint`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ACCESS_TOKEN}`, apikey: ANON_KEY, 'content-type': 'application/json' },
      body: '{}',
    })
    const durationMs = Date.now() - started
    const raw = await res.text().catch(() => '')
    let parsed = false
    try { JSON.parse(raw); parsed = true } catch { /* not JSON */ }
    // Healthy = the function answered with a JSON refusal (4xx). A 5xx, a
    // non-JSON body or a thrown request means it is not serving.
    const failed = res.status >= 500 || !parsed ? `health check: ${res.status}${parsed ? '' : ' non-JSON'}` : null
    return { run: { at: Date.now(), mode: 'health', failed, durationMs }, script: '', voiceId: null }
  } catch (e) {
    return { run: { at: Date.now(), mode: 'health', failed: `health check threw: ${e instanceof Error ? e.message : String(e)}`, durationMs: Date.now() - started }, script: '', voiceId: null }
  }
}

const prev = await loadPageState(db)
const lastScript = await db.from('generations').select('created_at').eq('is_heartbeat', true)
  .order('created_at', { ascending: false }).limit(1).maybeSingle()
// An unreadable lookup must not turn every hour into a paid run: treat it as "recent".
const lastScriptAtMs = lastScript.error ? Date.now() : (lastScript.data?.created_at ? Date.parse(lastScript.data.created_at) : null)
const FULL_RUN = fullRunDue({ event: process.env.GITHUB_EVENT_NAME, hourUtc: new Date().getUTCHours(), fullHourUtc: FULL_HOUR_UTC, lastScriptAtMs, nowMs: Date.now() })

// ⚠️ THE REFERENCE VARIANT IS EVALUATED FIRST AND THE IDEA VARIANT ALWAYS RUNS.
// Short-circuiting on a healthy reference run would skip the path that has no
// reference to blame — the one that would have caught the original outage.
const health = FULL_RUN ? null : await runHealth()
const reference = health ?? await runVariant('reference')
const idea = health ?? await runVariant('idea')

// ⚖️ THE WORSE OF THE TWO DECIDES. If either variant cannot produce a script,
// the product is broken for somebody, and averaging them would let a working
// idea path hide a dead reference path.
const worst = runIsBad(reference.run) ? reference : idea
const other = worst === reference ? idea : reference

const findings = health ? [] : [
  ...inspect(reference.script, reference.voiceId, reference.run),
  ...inspect(idea.script, idea.voiceId, idea.run),
]

const decision = decideHeartbeat(prev, worst.run, findings)
await savePageState(db, decision.nextState)

const runUrl = SETUP_RUN_URL

if (decision.page) {
  const result = await deliverPage({
    reason: decision.page,
    mode: worst.run.mode,
    failed: worst.run.failed,
    durationMs: worst.run.durationMs,
    at: worst.run.at,
    runUrl,
  }, { token: GH_TOKEN, repo: GH_REPO })
  console.log(`page: ${decision.page} -> ${result.action}${result.number ? ` #${result.number}` : ''}`)
} else {
  console.log('no page — the policy decided this run does not warrant one')
}

const md = await deliverDigest(decision.digest, { db, summaryPath: process.env.GITHUB_STEP_SUMMARY })
console.log(`reference: ${reference.run.failed ?? 'ok'} (${reference.run.durationMs ?? 'unmeasured'}ms)`)
console.log(`idea:      ${idea.run.failed ?? 'ok'} (${idea.run.durationMs ?? 'unmeasured'}ms)`)
console.log(`other variant: ${other.run.failed ?? 'ok'}`)
// Annotations are readable where the job log is not. Outcome, timing and
// finding kinds only — never script text (the repo can be public).
console.log(`::notice title=heartbeat-mode::${health ? 'health (no model call)' : 'full (two scripts)'}`)
for (const v of health ? [health] : [reference, idea]) {
  const bad = runIsBad(v.run)
  console.log(`::notice title=heartbeat-outcome::${v.run.mode} ${bad ? 'BAD' : 'ok'}${v.run.failed ? ` failed=${String(v.run.failed).slice(0, 120)}` : ''} ms=${v.run.durationMs ?? 'n/a'} script_chars=${(v.script ?? '').length}`)
}
console.log(`::notice title=heartbeat-decision::page=${decision.page ?? 'none'} failing_after=${decision.nextState?.failing ?? 'n/a'} findings=${findings.map((f) => f.kind ?? f.k ?? '?').join(',') || 'none'}`)
console.log(md)

// ⚠️ EXIT 0 EVEN WHEN IT PAGED. A red workflow run would notify a SECOND time
// through GitHub's own machinery, which is precisely the duplicate the policy
// exists to prevent. The page is the signal; the run merely sent it.
process.exit(0)
