// PURGE PROBE: the 30-day deletion promise, proven on staging.
//
// The privacy notice promises a creator's recordings are deleted. Rows go by
// cascade; the BYTES go only through `purge_media` jobs (0099 trigger →
// worker/src/jobs/purgeMedia.ts). On production that job had run 3 times ever,
// all failed in Aug 2026: Storage answers a missing object with HTTP 400 +
// {"statusCode":"404","code":"NoSuchKey"}, which removeObject treated as fatal.
//
// This probe runs the REAL worker against staging and checks four cases:
//   P1 hard delete of a row with bytes   → job done, object gone
//   P2 soft delete (status → 'deleted')  → job done, object gone
//   P3 row whose object never existed    → job done (missing = success)
//   P4 shared path still used by a live row → job done, object KEPT
import { createClient } from '@supabase/supabase-js'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fixtureEmail } from './fixtureIdentity.mjs'

const need = (k) => { const v = process.env[k]; if (!v) { console.error(`missing env ${k}`); process.exit(1) } return v }
const URL = need('STAGING_URL')
const SERVICE = need('STAGING_SERVICE_ROLE_KEY')
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } })
const BUCKET = 'takes'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const failures = []
const check = (name, ok, why = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — ${why}`}`); if (!ok) failures.push(name) }

const { data: u, error: uErr } = await admin.auth.admin.createUser({ email: fixtureEmail('purge'), password: `P-${randomUUID()}`, email_confirm: true })
if (uErr) { console.error(uErr.message); process.exit(1) }
const owner = u.user.id
const genId = randomUUID()
{ const { error } = await admin.from('generations').insert({ id: genId, user_id: owner, blueprint: {} }); if (error) { console.error(error.message); process.exit(1) } }

async function put(path) {
  const { error } = await admin.storage.from(BUCKET).upload(path, new Blob([`purge-probe ${path}`]), { contentType: 'application/octet-stream', upsert: true })
  if (error) throw new Error(`upload ${path}: ${error.message}`)
}
async function exists(path) {
  const { data, error } = await admin.storage.from(BUCKET).download(path)
  return !error && !!data
}
async function asset(path, kind = 'music') {
  const { data, error } = await admin.from('media_assets').insert({ owner_id: owner, generation_id: genId, kind, bucket: BUCKET, storage_path: path, status: 'ready' }).select('id').single()
  if (error) throw new Error(`asset ${path}: ${error.message}`)
  return data.id
}
async function jobFor(path) {
  const { data } = await admin.from('jobs').select('id,status,result,error').eq('type', 'purge_media').eq('payload->>path', path).order('created_at', { ascending: false }).limit(1)
  return data?.[0] ?? null
}

const base = `${owner}/purge-probe/${randomUUID()}`
const p1 = `${base}/hard.bin`, p2 = `${base}/soft.bin`, p3 = `${base}/never-uploaded.bin`, p4 = `${base}/shared.bin`
await put(p1); await put(p2); await put(p4)
const a1 = await asset(p1); const a2 = await asset(p2); await asset(p3)
const a4 = await asset(p4)

// P1 hard, P2 soft, P3 hard on a missing object.
await admin.from('media_assets').delete().eq('id', a1)
await admin.from('media_assets').update({ status: 'deleted' }).eq('id', a2)
await admin.from('media_assets').delete().eq('storage_path', p3)
// P4: delete the row, then a NEW live row takes the same path before the purge runs.
await admin.from('media_assets').delete().eq('id', a4)
await asset(p4, 'output')

for (const p of [p1, p2, p3, p4]) check(`queued a purge_media job for ${p.split('/').pop()}`, !!(await jobFor(p)), 'trigger did not enqueue')

const w = spawn('node', ['dist/index.js'], {
  cwd: 'worker',
  env: { ...process.env, SUPABASE_URL: URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE, HOSTNAME: 'purge-probe', WORKER_JOB_TYPES: 'purge_media', WORKER_POLL_MS: '400', WORKER_RETRY_BACKOFF_BASE_SECS: '1' },
  stdio: ['ignore', 'inherit', 'inherit'],
})
const deadline = Date.now() + 180_000
let jobs = []
for (;;) {
  jobs = await Promise.all([p1, p2, p3, p4].map(jobFor))
  if (jobs.every((j) => j && (j.status === 'done' || j.status === 'failed' || j.status === 'dead'))) break
  if (Date.now() > deadline) break
  await sleep(1500)
}
w.kill('SIGTERM')

const [j1, j2, j3, j4] = jobs
check('P1 hard delete: job done', j1?.status === 'done', JSON.stringify(j1))
check('P1 hard delete: bytes gone', !(await exists(p1)))
check('P2 soft delete: job done', j2?.status === 'done', JSON.stringify(j2))
check('P2 soft delete: bytes gone', !(await exists(p2)))
check('P3 never-uploaded object: job done (missing = success)', j3?.status === 'done', JSON.stringify(j3))
check('P4 path reused by a live row: job done', j4?.status === 'done', JSON.stringify(j4))
check('P4 path reused by a live row: bytes KEPT', await exists(p4))

// Leave nothing behind: the user cascade queues one more purge for p4, which this run does not wait on.
await admin.storage.from(BUCKET).remove([p4])
await admin.auth.admin.deleteUser(owner)

if (failures.length) { console.error(`purge probe: ${failures.length} failed`); process.exit(1) }
console.log('purge probe: all passed')
