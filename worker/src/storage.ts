import { createWriteStream } from 'node:fs'
import { once } from 'node:events'
import { writeFile, readFile, unlink } from 'node:fs/promises'
import { env } from './env.js'

// Minimal Supabase Storage client for the worker (service role → bypasses RLS).
// Storage helpers: pull a user's raw take / reference media, push job outputs.
const base = `${env.supabaseUrl}/storage/v1`
const auth = { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}` }

// ── A 504 IS NOT A BAD RECORDING ──────────────────────────────────────────────
//
// ⚠️⚠️ A TRANSIENT STORAGE FAILURE USED TO END A CREATOR'S TAKE. `validateSource`
// and `validateClip` both did this:
//
//     try { await downloadObject(...) }
//     catch (e) { return await reject(assetId, 'download_failed', ...) }
//
// `reject` is TERMINAL. So an object that finalized correctly and then met a
// momentary 5xx on the way back was marked `rejected`, and the creator was told
// their recording failed. SEEN on 2026-09-15: a 419,980-byte object, finalize
// verified, killed by `storage download 504: 504 Gateway Time-out`.
//
// ⚖️ THE RULE ALREADY EXISTED IN TWO PLACES AND NEITHER OF THOSE PATHS READ IT.
// `sanitizeError` maps /storage download/ to `storage_download_failed`, and
// inspection.test.ts asserts that code is `retry: 'retryable'`. The staging
// harness (scripts/staging-integration/assetFailure.mjs) separates transport
// from our-fault and writes the reason out: "A 5xx OR AN EXPLICIT TIMEOUT IS
// TRANSPORT … `download_failed` alone is ambiguous — a 404 would also be a
// download failure and WOULD be our fault." A parity test pins this against it.
//
// ⚖️ AND RETRYING IS NOT ENOUGH ON ITS OWN. Dead-lettering a job does NOT move
// the asset, so throwing on the LAST attempt would leave the take in
// `validating` for ever — a permanent spinner, which is worse than a truthful
// rejection. The callers therefore retry only while the budget allows and reject
// honestly once it is spent; this predicate answers only "whose fault".

/** Statuses that say the object is fine and the pipe was not. */
const TRANSIENT_STATUS = new Set([408, 429, 500, 502, 503, 504, 507, 509])

/** Network-level faults that never reached a status line. */
const TRANSIENT_NETWORK =
  /ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|EAI_AGAIN|ENETUNREACH|socket hang up|fetch failed|gateway time-?out|timed? ?out|timeout/i

/**
 * ⚠️ DETERMINISTIC CASES ARE NAMED FIRST AND POSITIVELY. Each of these returns
 * the identical answer on every retry, so spending the budget on them buys the
 * creator nothing but a longer wait before the same verdict.
 *
 * · `download aborted` is a CANCELLATION, not a fault. Retrying a cancel would
 *   resurrect work somebody stopped on purpose. (Neither validate caller passes
 *   a signal today, so this cannot fire from them — it is here because the
 *   predicate is exported and the next caller might.)
 * · `too large` is the cap doing its job.
 * · 404 means the object is not there; 401/403 mean our credential is wrong.
 *   Both are ours to fix, and the upload-token outage is the standing proof that
 *   a dead credential retried is just a dead credential retried.
 */
export function isTransientStorageFailure(raw: unknown): boolean {
  const s = (typeof raw === 'string' ? raw : raw instanceof Error ? raw.message : String(raw ?? '')).trim()
  if (s === '') return false
  const low = s.toLowerCase()

  if (low.includes('aborted')) return false
  if (low.includes('too large')) return false

  // ⚠️ THE STATUS IS READ FROM OUR OWN THROWN PREFIX, not guessed from digits
  // anywhere in the text — a storage PATH can contain 404, and an object id can
  // contain anything. `downloadObject` throws `storage download <status>: …`.
  const m = /storage download (\d{3})\b/i.exec(s)
  if (m) return TRANSIENT_STATUS.has(Number(m[1]))

  if (TRANSIENT_NETWORK.test(s)) return true

  // ⚖️ UNRECOGNISED COUNTS AS TRANSIENT, AND THAT MATCHES THE ONE PRECEDENT IN
  // THIS CODEBASE FOR THE SAME QUESTION. `uploadCeiling.mayRetry` returns true
  // for `unknown` with the reason stated: "Refusing to retry an unrecognised
  // failure would strand takes on transient faults we failed to name." The cost
  // is bounded — the budget runs out and the caller rejects with this same
  // detail — so the worst case is a slower path to the identical answer, while
  // the worst case of the other default is a lost recording.
  return true
}

// Download an object to a local path, STREAMING to disk with a hard byte cap.
// The single worker is the throughput bottleneck: buffering a whole object in
// memory (Buffer.from(await res.arrayBuffer())) let one large/corrupt take OOM
// the process and wedge the queue. We stream to disk and abort the moment we
// cross the cap (checking the declared content-length first, then enforcing it
// byte-by-byte in case the header is missing or lies).
export async function downloadObject(
  bucket: string, path: string, toFile: string,
  opts: { signal?: AbortSignal; chunkPauseMs?: number } = {},
): Promise<void> {
  const cap = env.maxDownloadBytes
  const res = await fetch(`${base}/object/${bucket}/${encodePath(path)}`, { headers: auth, signal: opts.signal })
  if (!res.ok) throw new Error(`storage download ${res.status}: ${(await res.text()).slice(0, 160)}`)
  const declared = Number(res.headers.get('content-length') ?? '0')
  if (declared > cap) throw new Error(`storage download too large: ${declared} bytes > cap ${cap}`)
  if (!res.body) {
    // No stream (shouldn't happen on undici) — fall back to a capped buffer read.
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.byteLength > cap) throw new Error(`storage download too large: ${buf.byteLength} bytes > cap ${cap}`)
    await writeFile(toFile, buf)
    return
  }
  // Pump the web stream to disk chunk-by-chunk, enforcing the cap as bytes
  // arrive (handles a missing/lying content-length) and honouring backpressure.
  const reader = (res.body as ReadableStream<Uint8Array>).getReader()
  const out = createWriteStream(toFile)
  // Destroying the stream on abort/cap (below) makes Node emit an 'error' event
  // (ERR_STREAM_DESTROYED) on the WriteStream; without a listener that becomes
  // an UNHANDLED exception and crashes the worker. In production there is no
  // chunk pause, so a real mid-download cancellation lands mid-write and hits
  // exactly this. The control-flow error is still surfaced by the catch below;
  // this listener only stops the destroy from crashing the process.
  out.on('error', () => { /* handled via the try/catch control flow */ })
  let seen = 0
  try {
    for (;;) {
      if (opts.signal?.aborted) throw new Error('download aborted')
      const { done, value } = await reader.read()
      if (done) break
      seen += value.byteLength
      if (seen > cap) throw new Error(`storage download too large: exceeded cap ${cap} bytes`)
      if (!out.write(value)) await once(out, 'drain')
      // Matrix-only throttle: widens the during-download window so mid-transfer
      // cancellation is provable; 0 (production) adds nothing.
      if (opts.chunkPauseMs) await new Promise((r) => setTimeout(r, opts.chunkPauseMs))
    }
    out.end()
    await once(out, 'finish')
  } catch (e) {
    out.destroy()
    await reader.cancel().catch(() => {})
    await unlink(toFile).catch(() => {})
    throw e
  }
}

// HEAD an object: existence + size + etag, without downloading. Used by
// validate_source to prove the bytes it is about to download are the SAME
// bytes finalize saw (etag match) — an upload token replayed after finalize
// must not let different content get validated.
export async function headObject(bucket: string, path: string): Promise<{ sizeBytes: number; etag: string | null } | null> {
  const res = await fetch(`${base}/object/${bucket}/${encodePath(path)}`, { method: 'HEAD', headers: auth })
  // null means PROVEN ABSENT. Supabase Storage answers a MISSING KEY on HEAD with
  // 400, not 404 — established empirically by the staging matrix (Phase-4 F9,
  // "vanished storage object fails as object_missing"), which is the only place that
  // deletes a real object and watches what the API says.
  //
  // A previous edit here narrowed this to 404-only on the theory that 400 might be a
  // malformed request and accepting it could permanently reject a healthy recording.
  // The theory was wrong about THIS API: with 400 excluded, a genuinely vanished
  // object stopped being rejected at all and instead retried to
  // failed/retries_exhausted — a hung job and a worse outcome for the user than the
  // clean `object_missing` verdict they should get. Restored, and pinned by F9.
  //
  // The residual ambiguity is real but strictly smaller: a malformed request would
  // also be read as absent. It is bounded by construction — bucket and path come from
  // the asset row, not from user input, and encodePath handles the escaping — so a 400
  // here means the key is gone, not that the request was wrong. If that ever needs
  // removing rather than bounding, the fix is a 1-byte ranged GET (which returns a
  // body, unlike HEAD) to read the error code directly; not attempted here because it
  // cannot be verified from the sandbox and a guess already cost one run.
  if (res.status === 404 || res.status === 400) return null
  // Everything else (5xx/429/auth) is UNVERIFIED: throw so the job retries rather than
  // mistaking a transient storage error for a vanished recording.
  if (!res.ok) throw new Error(`storage head ${bucket}/${path}: ${res.status} (transient — object presence unverified)`)
  return {
    sizeBytes: Number(res.headers.get('content-length') ?? '0'),
    etag: res.headers.get('etag'),
  }
}

// Upload a local file (overwrites if present).
export async function uploadObject(bucket: string, path: string, fromFile: string, contentType: string): Promise<void> {
  const body = await readFile(fromFile)
  const res = await fetch(`${base}/object/${bucket}/${encodePath(path)}`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': contentType, 'x-upsert': 'true' },
    body,
  })
  if (!res.ok) throw new Error(`storage upload ${res.status}: ${(await res.text()).slice(0, 160)}`)
}

// Create a time-limited signed URL the browser can play/download.
export async function signObject(bucket: string, path: string, expiresInSecs: number): Promise<string> {
  const res = await fetch(`${base}/object/sign/${bucket}/${encodePath(path)}`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: expiresInSecs }),
  })
  if (!res.ok) throw new Error(`storage sign ${res.status}: ${(await res.text()).slice(0, 160)}`)
  const data = (await res.json()) as { signedURL?: string }
  if (!data.signedURL) throw new Error('storage sign: no signedURL')
  return `${env.supabaseUrl}/storage/v1${data.signedURL}`
}

// Encode each path segment but keep the slashes.
function encodePath(p: string): string {
  return p.split('/').map(encodeURIComponent).join('/')
}

/**
 * Delete an object. Idempotent by design.
 *
 * WHY THIS DID NOT EXIST. Nothing in this repository ever removed a stored
 * object — no `remove`, no object DELETE, anywhere in worker, edge functions
 * or migrations. Deleting a generation cascades the `media_assets` rows;
 * deleting an ACCOUNT cascades from `auth.users` and drops the rows too. The
 * BYTES stayed in both cases: storage has no foreign key to `auth.users`, so
 * every raw take — a recording of a person's face and voice — survived
 * indefinitely, unreferenced and unauditable.
 *
 * A 404 is SUCCESS, not an error. This runs from a retryable job, and a purge
 * that already happened must not fail its retry and dead-letter — "the object
 * is not there" is exactly the state being asked for.
 */
export async function removeObject(bucket: string, path: string): Promise<{ removed: boolean }> {
  const res = await fetch(`${base}/object/${bucket}/${encodePath(path)}`, {
    method: 'DELETE',
    headers: auth,
  })
  if (res.status === 404) return { removed: false }
  if (!res.ok) {
    const body = await res.text()
    // Supabase Storage answers a missing object with HTTP 400 and a JSON body
    // {"statusCode":"404","error":"not_found","code":"NoSuchKey"}. All 3 prod
    // purge_media jobs (Aug) dead-lettered on exactly that, so read the body too.
    if (isMissingObject(body)) return { removed: false }
    throw new Error(`storage delete ${res.status}: ${body.slice(0, 160)}`)
  }
  return { removed: true }
}

export function isMissingObject(body: string): boolean {
  try {
    const j = JSON.parse(body) as { statusCode?: unknown; error?: unknown; code?: unknown }
    return String(j.statusCode) === '404' || j.code === 'NoSuchKey' || j.error === 'not_found'
  } catch {
    return false
  }
}
