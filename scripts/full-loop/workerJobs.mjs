// Suite 5 - worker jobs on fixtures. The REAL worker (worker/dist) runs its
// scan chain and brain sweep against the throwaway stack with every vendor
// faked by fixtures/netstub.mjs: no live Apify, Reddit, Gemini or yt-dlp, no
// spend. Proves: scrape_dna reads her posts, builds her voice and enqueues
// build_voice; build_voice stores transcripts and knowledge; the brain sweep's
// Reddit read lands for her niche; nothing tried to reach the internet.
import { spawn } from 'node:child_process'
import { readFileSync, rmSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { admin, check, chk, finish, seedCreator } from './lib.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../..')
const ALL_TAIL = []
const NETLOG = '/tmp/netstub.jsonl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
rmSync(NETLOG, { force: true })

function startWorker(name, jobTypes) {
  const w = spawn('node', ['--import', path.join(here, 'fixtures/netstub.mjs'), 'dist/index.js'], {
    cwd: path.join(repo, 'worker'),
    env: {
      ...process.env,
      SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      HOSTNAME: name, WORKER_JOB_TYPES: jobTypes, WORKER_POLL_MS: '400', WORKER_RETRY_BACKOFF_BASE_SECS: '1',
      GEMINI_API_KEY: 'netstub-not-a-key', APIFY_TOKEN: 'netstub-not-a-token',
      NICHE_REDDIT_ENABLED: 'true', REDDIT_SCAN_V2: 'true',
      NETSTUB_LOG: NETLOG, PATH: `${path.join(here, 'fixtures/bin')}:${process.env.PATH}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const tail = ALL_TAIL
  const keep = (d) => { for (const l of String(d).split('\n')) if (l.trim()) { tail.push(l); if (tail.length > 400) tail.shift() } }
  w.stdout.on('data', keep); w.stderr.on('data', keep)
  w.tail = tail
  return w
}
const stop = (w) => { try { w.kill('SIGKILL') } catch { /* gone */ } }
async function waitFor(label, fn, timeoutMs) {
  const t0 = Date.now()
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() - t0 > timeoutMs) { console.log(`  (timed out waiting for ${label})`); return null }
    await sleep(1000)
  }
}
const jobOf = async (owner, type) => (await admin.from('jobs').select('id,status,attempts,last_error,result').eq('owner_id', owner).eq('type', type).order('created_at', { ascending: false }).limit(1).maybeSingle()).data
const settled = (j) => j && ['done', 'failed', 'dead'].includes(j.status) ? j : null
const netlog = () => existsSync(NETLOG) ? readFileSync(NETLOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
const n = async (table, filter) => {
  let q = admin.from(table).select('*', { count: 'exact', head: true })
  for (const [k, v] of Object.entries(filter)) q = q.eq(k, v)
  const { count, error } = await q
  if (error) throw new Error(`${table}: ${error.message}`)
  return count ?? 0
}

// ---- seed: a real creator whose Instagram voice has not been scanned yet ----
const c = await seedCreator({ stories: false, tag: 'worker' })
chk('voice reset', await admin.from('brand_voices').update({ platform: 'instagram', status: 'building', profile: null }).eq('id', c.voiceId))
// niche_reddit_due only reads niches with a script in the last 30 days.
chk('generation', await admin.from('generations').insert({ user_id: c.owner, blueprint: {} }))
chk('scrape_dna', await admin.from('jobs').insert({
  owner_id: c.owner, type: 'scrape_dna', status: 'queued', max_attempts: 3,
  payload: { brand_voice_id: c.voiceId, handle: c.fx.handle, platform: 'instagram', owner_id: c.owner },
}))

console.log('Suite 5 - worker jobs on fixtures')
let w = startWorker('fl-worker-1', 'scrape_dna,build_voice')
let ok = false
try {
  const scan = await waitFor('scrape_dna', async () => settled(await jobOf(c.owner, 'scrape_dna')), 240_000)
  check('scrape_dna finished done', scan?.status === 'done', scan ?? 'never settled')
  const voice = chk('voice', await admin.from('brand_voices').select('status,profile,error').eq('id', c.voiceId).single())
  check('voice built (status ready, niche set)', voice.status === 'ready' && !!voice.profile?.niche, { status: voice.status, error: voice.error, niche: voice.profile?.niche })
  check('scan target matched her handle', voice.profile?.scan_target ? voice.profile.scan_target.verdict !== 'mismatch' : true, voice.profile?.scan_target)
  const posts = await n('scraped_posts', { voice_id: c.voiceId })
  check('her posts stored (scraped_posts >= 3)', posts >= 3, `scraped_posts=${posts}`)
  const capK = await n('creator_knowledge', { owner_id: c.owner, source: 'caption' })
  console.log(`  info  caption knowledge rows: ${capK}`)

  const bv = await waitFor('build_voice', async () => settled(await jobOf(c.owner, 'build_voice')), 240_000)
  check('build_voice enqueued and finished done', bv?.status === 'done', bv ?? 'never enqueued/settled')
  const tr = await n('transcripts', { brand_voice_id: c.voiceId })
  check('transcripts stored (>= 1)', tr >= 1, `transcripts=${tr}`)
  const k = await n('creator_knowledge', { owner_id: c.owner })
  check('knowledge stored from her material (>= 1)', k >= 1, `creator_knowledge=${k}`)

  // Brain sweep runs once at worker start; restart so it sees her new niche.
  stop(w); w = startWorker('fl-worker-2', 'scrape_dna,build_voice')
  const v2 = chk('voice', await admin.from('brand_voices').select('profile').eq('id', c.voiceId).single())
  const key = String(v2.profile?.sub_niche || v2.profile?.niche || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80)
  const red = await waitFor('niche_reddit', async () => (await admin.from('niche_reddit').select('niche_key,items,failure').eq('niche_key', key).maybeSingle()).data, 120_000)
  check('Reddit read landed for her niche (items, no failure)', !!red && !red.failure && Array.isArray(red.items) && red.items.length > 0, red ?? `no niche_reddit row for "${key}"`)

  const calls = netlog()
  const by = (v) => calls.filter((x) => x.vendor === v)
  console.log(`  info  faked calls: apify ${by('apify').length}, gemini ${by('gemini').length}`)
  const blocked = by('blocked')
  check('no call left the runner (0 blocked hosts)', blocked.length === 0, [...new Set(blocked.map((b) => b.host))].join(', '))
  check('vendors were exercised through the stub (apify>0, gemini>0)', by('apify').length > 0 && by('gemini').length > 0, { apify: by('apify').length, gemini: by('gemini').length })
  const unmatched = calls.filter((x) => x.unmatched || x.rows === null)
  if (unmatched.length) console.log(`  info  apify calls with no fixture: ${JSON.stringify(unmatched.slice(0, 5))}`)
  ok = true
} finally {
  stop(w)
  const loud = w.tail.filter((l) => /error|fail|warn|refus|threw/i.test(l)).slice(-80)
  console.log(`== worker log (${ok ? 'warnings/errors' : 'ABORTED'}; last ${loud.length}) ==\n` + loud.join('\n'))
}
finish('Suite 5 - worker jobs')
