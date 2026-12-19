// Phase 13: views after posting (1, 3, 7 days). Proves the SQL half of the
// loop on staging: a posted link is found by post_views_due, a scraped play
// count is tied to it by video id (post_views_from_scrapes), and the check and
// snapshot rows can be written. The scrape itself (Apify) is not run here.
//
// ⚠️ ONE SOURCE. Staging is a purpose-built test bed that does not carry 0239,
// 0246, 0315 or 0319 whole (0315 is the corpus migration). So this phase pulls
// the exact pieces it needs OUT OF THE MIGRATION FILES at run time and applies
// them. Nothing is copied here. If a piece cannot be found, it fails loudly:
// a renamed function must not turn this phase into a green no-op.
import { createClient } from '@supabase/supabase-js'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fixtureEmail } from './fixtureIdentity.mjs'

const ROOT = join(import.meta.dirname, '..', '..', 'supabase', 'migrations')
const need = (k) => { const v = process.env[k]; if (!v) { console.error(`missing env ${k}`); process.exit(1) } return v }
const URL = need('STAGING_URL')
const SERVICE = need('STAGING_SERVICE_ROLE_KEY')
const DB = need('STAGING_DB_URL')
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } })

const read = (f) => readFileSync(join(ROOT, f), 'utf8')
const pick = (sql, re, what) => {
  const m = sql.match(re)
  if (!m) { console.error(`::error::phase13: cannot find ${what} in the migrations`); process.exit(1) }
  return m[0]
}
const f0239 = '0239_views_back.sql'
const f0246 = '0246_outstand_publishing.sql'
const f0315 = '0315_corpus_top100_playbooks.sql'
const f0319 = '0319_post_views_and_comments_due.sql'
const pieces = [
  pick(read(f0239), /alter table public\.posts add column if not exists stats_synced_at timestamptz;/, 'posts.stats_synced_at (0239)'),
  pick(read(f0246), /create table if not exists public\.post_stat_snapshots[\s\S]*?\);/, 'post_stat_snapshots (0246)'),
  pick(read(f0315), /create or replace function public\.video_key[\s\S]*?\$\$;/, 'video_key (0315)'),
  pick(read(f0315), /create or replace function public\.post_views_from_scrapes[\s\S]*?\n\$\$;/, 'post_views_from_scrapes (0315)'),
  pick(read(f0319), /create table if not exists public\.post_view_checks[\s\S]*?\n\);/, 'post_view_checks (0319)'),
  pick(read(f0319), /create or replace function public\.post_views_due[\s\S]*?\n\$\$;/, 'post_views_due (0319)'),
].join('\n')
const grants = `
grant execute on function public.post_views_due(integer) to service_role;
grant execute on function public.post_views_from_scrapes() to service_role;
grant all on public.post_view_checks, public.post_stat_snapshots to service_role;`
const ap = spawnSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-q', '-1', '-c', pieces + grants], { encoding: 'utf8' })
if (ap.status !== 0) { console.error(`::error::phase13: applying the view pieces failed: ${ap.stderr}`); process.exit(1) }

let passed = 0
const failures = []
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  PASS  ${name}`) } else { failures.push(`${name} ${detail}`); console.log(`  FAIL  ${name}  ${detail}`) }
}

console.log('== Phase 13 · views after posting ==')
const email = fixtureEmail('views')
const { data: u, error: ue } = await admin.auth.admin.createUser({ email, password: `It-${randomUUID()}`, email_confirm: true })
if (ue) { console.error(`createUser: ${ue.message}`); process.exit(1) }
const owner = u.user.id
const vid = String(7000000000000000000n + BigInt(Math.floor(Math.random() * 1e9)))
const link = `https://www.tiktok.com/@viewsfixture/video/${vid}`
try {
  const { data: voice, error: ve } = await admin.from('brand_voices')
    .insert({ owner_id: owner, platform: 'tiktok', handle: 'viewsfixture', status: 'ready' }).select('id').single()
  if (ve) throw new Error(`voice: ${ve.message}`)
  const postedAt = new Date(Date.now() - 2 * 86400e3).toISOString()
  const { data: post, error: pe } = await admin.from('posts')
    .insert({ owner_id: owner, platform: 'tiktok', status: 'posted', posted_at: postedAt, external_url: link }).select('id').single()
  if (pe) throw new Error(`post: ${pe.message}`)
  // A posted link with a non-matching handle in an unrelated account must not be due for this owner.
  const due1 = await admin.rpc('post_views_due', { p_limit: 20 })
  const mine = (due1.data ?? []).filter((r) => r.post_id === post.id)
  check('2-day-old posted link is due for the day-1 check', mine.length === 1 && mine[0].day === 1 && mine[0].handle === 'viewsfixture', JSON.stringify(due1.error ?? mine))
  // Before anything is scraped, no views are invented.
  const before = await admin.from('posts').select('views').eq('id', post.id).single()
  check('no views before a read (NULL, never 0)', before.data?.views === null)
  // The scrape lands (what postViews.ts upserts), then the tie-back runs.
  const { error: se } = await admin.from('scraped_posts').insert({
    owner_id: owner, voice_id: voice.id, platform: 'tiktok', handle: 'viewsfixture', url: link, caption: 'fixture', plays: 4321, likes: 87, observed_at: new Date().toISOString(),
  })
  if (se) throw new Error(`scraped_posts: ${se.message}`)
  const tie = await admin.rpc('post_views_from_scrapes')
  check('tie-back ran', !tie.error && tie.data >= 1, JSON.stringify(tie.error ?? tie.data))
  const after = await admin.from('posts').select('views,likes,stats_synced_at').eq('id', post.id).single()
  check('views and likes written onto the post', after.data?.views === 4321 && after.data?.likes === 87 && !!after.data?.stats_synced_at, JSON.stringify(after.data))
  // The worker's record step.
  const chk = await admin.from('post_view_checks').upsert({ post_id: post.id, owner_id: owner, day: 1, views: 4321, likes: 87 }, { onConflict: 'post_id,day' })
  const snap = await admin.from('post_stat_snapshots').insert({ post_id: post.id, owner_id: owner, views: 4321, likes: 87 })
  check('check row and snapshot row written', !chk.error && !snap.error, JSON.stringify([chk.error, snap.error]))
  const due2 = await admin.rpc('post_views_due', { p_limit: 20 })
  check('after the day-1 check the post is no longer due', !(due2.data ?? []).some((r) => r.post_id === post.id))
  const snaps = await admin.from('post_stat_snapshots').select('id', { count: 'exact', head: true }).eq('post_id', post.id)
  check('post_stat_snapshots > 0 for the posted link', (snaps.count ?? 0) > 0)
} catch (e) {
  failures.push(String(e.message ?? e)); console.log(`  FAIL  ${e.message ?? e}`)
}
console.log(`Phase 13: ${passed} passed, ${failures.length} failed`)
if (failures.length) { for (const f of failures) console.error(`::error::${f}`); process.exit(1) }
