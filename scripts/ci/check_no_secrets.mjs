// Secret scan: no live credential may enter the repository.
//
// The repository is PUBLIC, so anything committed (and anything in its history)
// is readable by everyone. Keys belong in Supabase secrets, the worker's
// /opt/twinai-worker.env, Vercel env, or GitHub Actions secrets — never in a file.
//
// Modes:
//   node scripts/ci/check_no_secrets.mjs               scan every tracked file
//   node scripts/ci/check_no_secrets.mjs --commits A..B scan lines added by every commit in A..B
//   node scripts/ci/check_no_secrets.mjs --staged      scan lines staged for commit (pre-commit hook)
//   node scripts/ci/check_no_secrets.mjs --selftest    prove every rule fires and every allowance holds
//
// A finding prints the file, the line and the rule, never the value.
// A line that is a deliberate, fake test value can carry `secret-scan: allow`.
// The Supabase anon key is public by design and is allowed (a JWT whose role is `anon`).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const RULES = [
  ['google-api-key', /AIza[0-9A-Za-z_-]{35}/g],
  ['supabase-secret-key', /sb_secret_[A-Za-z0-9_-]{20,}/g],
  ['supabase-access-token', /sbp_[a-f0-9]{40}/g],
  ['stripe-key', /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}/g],
  ['webhook-signing-secret', /whsec_[A-Za-z0-9+/=]{20,}/g],
  ['github-token', /(?:ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,}/g],
  ['apify-token', /apify_api_[A-Za-z0-9]{20,}/g],
  ['anthropic-key', /sk-ant-[A-Za-z0-9_-]{30,}/g],
  ['openai-key', /sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{30,}|\bsk-[A-Za-z0-9]{48}\b/g],
  ['aws-access-key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['private-key', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/g],
  ['slack-token', /xox[abpors]-[A-Za-z0-9-]{10,}/g],
  ['slack-webhook', /hooks\.slack\.com\/services\/T[A-Za-z0-9]+\/B[A-Za-z0-9]+\/[A-Za-z0-9]+/g],
  ['discord-webhook', /discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]{20,}/g],
  ['telegram-bot-token', /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g],
  ['vercel-token', /\bvercel_[A-Za-z0-9]{24,}\b/g],
  ['resend-key', /\bre_[A-Za-z0-9]{8}_[A-Za-z0-9]{24,}\b/g],
  ['jwt', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g],
  ['database-url-with-password', /postgres(?:ql)?:\/\/[^:\s/'"@]+:([^@\s'"]{6,})@([^\s'"/:]+)/g],
]

const SKIP_FILE = /(^|\/)(package-lock\.json|.*\.(png|jpe?g|gif|webp|ico|mp4|mov|webm|mp3|wav|woff2?|ttf|otf|pdf|zip|gz))$/i

function entropy(s) {
  const n = s.length
  const counts = {}
  for (const c of s) counts[c] = (counts[c] ?? 0) + 1
  return -Object.values(counts).reduce((a, c) => a + (c / n) * Math.log2(c / n), 0)
}

// A value made to look like a key in a test: repeated characters, a counting run, or a
// placeholder word. Real keys are long random strings and never look like this.
function looksFake(v) {
  return /(.)\1{7,}|abcdef|0123456789|example|placeholder|dummy|fake|xxxx|your[-_]?|redacted|<[^>]*>/i.test(v)
    || entropy(v) < 3.2
}

function jwtRole(token) {
  try {
    const part = token.split('.')[1]
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')).role ?? null
  } catch { return null }
}

const LOCAL_DB_HOSTS = /^(127\.0\.0\.1|localhost|0\.0\.0\.0|host\.docker\.internal|db\.host|db|postgres|supabase_db_[\w-]+)$/

/** Findings for one line of text. Returns rule names only — never the matched value. */
export function scanLine(line) {
  if (/secret-scan:\s*allow/.test(line)) return []
  const out = []
  for (const [name, re] of RULES) {
    re.lastIndex = 0
    for (const m of line.matchAll(re)) {
      const v = m[0]
      if (name === 'jwt') {
        const role = jwtRole(v)
        if (role === 'anon' || looksFake(v.split('.')[1] ?? '')) continue
      } else if (name === 'database-url-with-password') {
        const pw = m[1]
        const host = m[2]
        if (LOCAL_DB_HOSTS.test(host) || /^\$|^\{|^<|^\*+$|^postgres$|^password$/i.test(pw) || looksFake(pw)) continue
      } else if (name === 'private-key') {
        // a header alone is enough
      } else if (looksFake(v.replace(/^[a-z]+_(?:[a-z]+_)?/i, ''))) {
        continue
      }
      out.push(name)
    }
  }
  return out
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 30 })
}

function scanFiles() {
  const findings = []
  const files = git(['ls-files', '-z']).split('\0').filter(Boolean)
  for (const f of files) {
    if (SKIP_FILE.test(f)) continue
    let text
    try { text = readFileSync(f, 'utf8') } catch { continue }
    if (text.includes('\0')) continue
    text.split('\n').forEach((line, i) => {
      for (const rule of scanLine(line)) findings.push(`${f}:${i + 1}: ${rule}`)
    })
  }
  return findings
}

function scanPatch(patch) {
  const findings = []
  let file = null
  let lineNo = 0
  for (const line of patch.split('\n')) {
    if (line.startsWith('+++ ')) { file = line.slice(4).replace(/^b\//, ''); continue }
    const h = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)/)
    if (h) { lineNo = Number(h[1]); continue }
    if (!file || file === '/dev/null' || SKIP_FILE.test(file)) continue
    if (line.startsWith('+')) {
      for (const rule of scanLine(line.slice(1))) findings.push(`${file}:${lineNo}: ${rule}`)
      lineNo++
    } else if (!line.startsWith('-')) {
      lineNo++
    }
  }
  return findings
}

function selftest() {
  // Built from pieces so this file itself never holds a key-shaped literal.
  const rnd = 'Q7xK2mP9vR4tL8nW3jH6cF1bZ5yD0sGa'
  const must = {
    'google-api-key': 'const k = "AI' + 'za' + rnd + 'Tq9"',
    'supabase-secret-key': 'SB=' + 'sb_' + 'secret_' + rnd,
    'stripe-key': 'sk_' + 'live_' + rnd,
    'github-token': 'gh' + 'p_' + rnd + 'Ab12',
    'private-key': '-----BEGIN ' + 'PRIVATE KEY-----',
    'database-url-with-password': 'postgresql://postgres.abc:' + rnd + '@aws-0-eu.pooler.supabase.com:5432/postgres',
    'jwt': 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from('{"role":"service_role","ref":"x"}').toString('base64url') + '.' + rnd,
  }
  const mustNot = [
    'const S1 = \'sb_' + 'secret_aaaaaaaaaaaaaaaaaaaa\'',
    'const SECRET = \'sb_' + 'secret_abcdef0123456789\'',
    'psql postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    'Shape: postgresql://postgres.ref:<pw>@aws-<n>-<region>.pooler.supabase.com:5432/postgres',
    'VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiJ9.' + Buffer.from('{"role":"anon","ref":"x"}').toString('base64url') + '.' + rnd,
    'GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}',
    'const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")',
    'x = "AI' + 'za' + rnd + 'Tq9" // secret-scan: allow',
  ]
  const bad = []
  for (const [rule, line] of Object.entries(must)) if (!scanLine(line).includes(rule)) bad.push(`missed ${rule}`)
  for (const line of mustNot) { const r = scanLine(line); if (r.length) bad.push(`false alarm ${r.join(',')} on: ${line.slice(0, 60)}`) }
  const patch = ['+++ b/x.env', '@@ -0,0 +1,2 @@', '+OK=1', '+K=' + 'sb_' + 'secret_' + rnd].join('\n')
  const p = scanPatch(patch)
  if (p.length !== 1 || p[0] !== 'x.env:2: supabase-secret-key') bad.push(`patch scan: ${JSON.stringify(p)}`)
  if (bad.length) { console.error('secret-scan selftest FAILED:\n  ' + bad.join('\n  ')); process.exit(1) }
  console.log('secret-scan selftest: OK')
}

export { scanPatch }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()

function main() {
  const args = process.argv.slice(2)
  if (args[0] === '--selftest') { selftest(); process.exit(0) }

  let findings
  if (args[0] === '--staged') findings = scanPatch(git(['diff', '--cached', '-U0', '--no-color', '--diff-filter=ACMR']))
  // Every commit in the range, not just the end result: a key added in one commit and
  // removed in the next is still in the branch's history, and the branch is public.
  else if (args[0] === '--commits') findings = scanPatch(git(['log', '-p', '-U0', '--no-color', '--format=', '--diff-filter=ACMR', args[1]]))
  else findings = scanFiles()

  if (findings.length) {
    console.error('secret-scan: possible live credentials found (values not shown):\n  ' + findings.join('\n  '))
    console.error('\nMove the value to an environment secret and read it from env. If the key was real, it is leaked:')
    console.error('rotate it at the provider. If it is a fake test value, add `secret-scan: allow` to the line.')
    process.exit(1)
  }
  console.log('secret-scan: OK')
}
