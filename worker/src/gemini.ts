import { env } from './env.js'
import { modelForTask } from './modelRouting.js'
import { noteQuotaRefusal, parseGeminiError, planRetry, quotaCooldownError, quotaSummary } from './geminiQuota.js'
import { readGroundedResponse, type GroundedAnswer } from './productWebSearch.js'

// Minimal Gemini JSON client for the worker (structure derivation, later steps).
// Provider is isolated here so it can be swapped without touching job handlers.
const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: 'OBJECT', properties, required })
const arr = (items: unknown) => ({ type: 'ARRAY', items })
const str = { type: 'STRING' }
const num = { type: 'NUMBER' }
const bool = { type: 'BOOLEAN' }
/** A closed string vocabulary. The type stays 'STRING' — `enum` narrows it
 *  rather than replacing it, and a schema that omits the type is accepted and
 *  then ignored, which reads as a constraint and enforces nothing. */
const oneOf = (values: readonly string[]) => ({ type: 'STRING', enum: [...values] })

export { obj, arr, str, num, bool, oneOf }

// An image sent inline as base64 so the model can read it (Gemini vision) — e.g.
// a creator's post thumbnail, for reading their real brand palette from pixels.
export interface InlineImage { mimeType: string; data: string }

/** Tokens one call used, as Google reported them (usageMetadata). For callers
 *  that keep a spend ledger; absent fields read as 0. */
export interface GeminiUsage { input: number; output: number; thoughts: number }
export type OnUsage = (u: GeminiUsage) => void

/** Read usageMetadata leniently: a missing or odd field is 0, never a throw. */
export function readUsage(data: unknown): GeminiUsage {
  const u = (data as { usageMetadata?: Record<string, unknown> } | null)?.usageMetadata ?? {}
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
  return { input: n(u.promptTokenCount), output: n(u.candidatesTokenCount), thoughts: n(u.thoughtsTokenCount) }
}

export async function geminiJson(
  system: string,
  prompt: string,
  schema: unknown,
  timeoutMs = 60_000,
  thinkingBudget?: number,
  model?: string,
  images: InlineImage[] = [],
  /** Sampling temperature. Default 0.4; the invention re-check passes 0 to match the edge judge. */
  temperature = 0.4,
  /** Optional: told the tokens this call used (learning-loop spend ledger). */
  onUsage?: OnUsage,
): Promise<unknown> {
  if (!env.geminiKey) throw new Error('GEMINI_API_KEY not configured')
  // Per-call model wins, else the TASK CLASS decides (§2.4).
  //
  // This used to fall through to `process.env.GEMINI_MODEL ?? 'gemini-3.1-…'`,
  // which made "which model runs this" a property of whoever forgot to pass one
  // — a choice by omission. `profile` resolves to the same id and honours the
  // same env var, so nothing moves; what changes is that the choice is now
  // written down in model_routing_v1.json where it can be seen and argued with.
  const m = model ?? modelForTask('profile')
  // A model Google just refused for the day (or for a named long wait) is not asked again.
  const cooling = quotaCooldownError(m)
  if (cooling) throw cooling
  // SPEED: cap the thinking model's reasoning. Unbounded thinking is the biggest
  // latency sink — these are schema-constrained JSON tasks that don't need deep
  // reasoning. Per-call budget wins; else env GEMINI_THINKING_BUDGET; else 2048.
  const budget = thinkingBudget ?? Number(process.env.GEMINI_THINKING_BUDGET ?? '2048')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const parts: Array<Record<string, unknown>> = [{ text: prompt }]
  for (const img of images) parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } })
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature,
      maxOutputTokens: 16384,
      responseMimeType: 'application/json',
      responseSchema: schema,
      ...(budget >= 0 ? { thinkingConfig: { thinkingBudget: budget } } : {}),
    },
  })
  try {
    // Retry transient rate-limit / server errors with backoff so a spike doesn't
    // hard-fail DNA/structure jobs.
    let res: Response | null = null
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,
        { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiKey }, body },
      )
      if (res.ok) break

      // ⚠️ A 429 IS NOT A 500, AND THIS LOOP USED TO TREAT THEM IDENTICALLY.
      // A server error is transient by nature and worth a blind backoff. A quota
      // refusal is a STATEMENT about an allowance, and Google says which one in
      // `error.details[]` — including how long to wait. Retrying a per-DAY
      // exhaustion three times at 1s and 4s is not resilience: in this pipeline
      // every attempt re-downloads the video and re-runs whisper, so it spends
      // real acquisition to rediscover a wall that will not move until the quota
      // resets.
      //
      // ⚖️ AND THE BODY IS READ BEFORE IT IS THROWN, ONCE. `res.text()` can only
      // be consumed once, so the old code's "retry, then on the last attempt
      // read the body" shape meant the diagnostic was only ever available for
      // the attempt that had already given up.
      if (res.status === 429) {
        const quota = parseGeminiError(res.status, await res.text())
        const plan = planRetry(quota, attempt)
        if (plan.retry) {
          await new Promise((r) => setTimeout(r, plan.delayMs))
          continue
        }
        // ⚠️ THE DISCRIMINATING FIELDS GO FIRST. Whatever truncates this
        // downstream keeps the front of the string, and the front is now the
        // quota class and its id rather than a sentence identical across every
        // quota Google has.
        noteQuotaRefusal(m, quota)
        throw new Error(`${quotaSummary(quota)} — ${plan.reason}`)
      }

      if (res.status >= 500 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1) * (attempt + 1)))
        continue
      }
      throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`)
    }
    if (!res || !res.ok) throw new Error('Gemini request failed')
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[]
    }
    if (onUsage) { try { onUsage(readUsage(data)) } catch { /* a ledger hook never costs the answer */ } }
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')
    if (!text) throw new Error('Empty response from model')
    return JSON.parse(text)
  } finally {
    clearTimeout(timer)
  }
}

// ── GROUNDED WEB SEARCH ─────────────────────────────────────────────────────
//
// ⚖️ THE SAME KEY, ENDPOINT AND QUOTA HANDLING AS `geminiJson`, with Gemini's
// built-in Google Search tool switched on. Returned RAW (text + the grounding
// sources Google attached) because the caller must decide what to believe from
// the SOURCES, never from the text: a URL the model wrote is a claim, a URL in
// `groundingChunks` is a page Google actually retrieved.
//
// ⚠️ NO responseSchema: structured output and the search tool are not reliably
// combinable on every model, so the caller parses the text leniently.

export async function geminiGroundedSearch(
  system: string,
  prompt: string,
  model: string,
  timeoutMs = 45_000,
  onUsage?: OnUsage,
): Promise<GroundedAnswer> {
  if (!env.geminiKey) throw new Error('GEMINI_API_KEY not configured')
  const cooling = quotaCooldownError(model)
  if (cooling) throw cooling
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 2048 },
  })
  try {
    let res: Response | null = null
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiKey }, body },
      )
      if (res.ok) break
      // Same quota discipline as `geminiJson`: the class decides, not the hint.
      if (res.status === 429) {
        const quota = parseGeminiError(res.status, await res.text())
        const plan = planRetry(quota, attempt)
        if (plan.retry) { await new Promise((r) => setTimeout(r, plan.delayMs)); continue }
        noteQuotaRefusal(model, quota)
        throw new Error(`${quotaSummary(quota)} — ${plan.reason}`)
      }
      if (res.status >= 500 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1) * (attempt + 1)))
        continue
      }
      throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`)
    }
    if (!res || !res.ok) throw new Error('Gemini request failed')
    const data = await res.json()
    if (onUsage) { try { onUsage(readUsage(data)) } catch { /* never costs the answer */ } }
    return readGroundedResponse(data)
  } finally {
    clearTimeout(timer)
  }
}

// ── EMBEDDINGS ──────────────────────────────────────────────────────────────
//
// For the niche brain's "have I seen this idea before?" search. 768 dims to
// match `brain_notes.embedding`. ⚖️ RETURNS null ON ANY FAILURE instead of
// throwing: an unembedded note still lands (the librarian falls back to its
// exact key), so a missing embedding model degrades sorting, never the read.
export const EMBED_DIMS = 768
export async function geminiEmbed(text: string, timeoutMs = 20_000): Promise<number[] | null> {
  if (!env.geminiKey || !text.trim()) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelForTask('embed')}:embedContent`,
      {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiKey },
        body: JSON.stringify({
          content: { parts: [{ text: text.slice(0, 2000) }] },
          taskType: 'SEMANTIC_SIMILARITY',
          outputDimensionality: EMBED_DIMS,
        }),
      },
    )
    if (!res.ok) return null
    const data = (await res.json()) as { embedding?: { values?: number[] } }
    const v = data?.embedding?.values
    return Array.isArray(v) && v.length === EMBED_DIMS ? v : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
