// THE WEEKLY PRODUCT RESEARCH RUNNER. One product per check, every 10 minutes,
// each product refreshed every 7 days, never-researched first. Kept only when
// Google attached real sources. Spend goes to the learning ledger and the cap.

import { db } from '../db.js'
import { geminiGroundedSearch, type GeminiUsage } from '../gemini.js'
import { modelForTask } from '../modelRouting.js'
import { canSpend, recordSpend } from './spend.js'
import {
  PRODUCT_SEARCHES_PER_MONTH, PRODUCT_SYSTEM, parseProductResearch, productPrompt, productResearchEnabled,
} from './productResearchParse.js'

type Log = (level: string, msg: string, extra?: Record<string, unknown>) => void
export const PRODUCT_CHECK_MS = 10 * 60 * 1000
export const PRODUCT_TTL_DAYS = 7
let lastCheck = 0

interface Due { product_entity_id: string; owner_id: string | null; name: string; type: string | null; niche: string | null; product_url: string | null }

async function searchesThisMonth(): Promise<number | null> {
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0)
  const { count, error } = await db.from('learning_spend').select('id', { count: 'exact', head: true })
    .eq('feature', 'product_research').gte('at', start.toISOString())
  return error ? null : (count ?? 0)
}

export async function runProductResearch(log: Log): Promise<void> {
  if (!productResearchEnabled()) return
  if (Date.now() - lastCheck < PRODUCT_CHECK_MS) return
  lastCheck = Date.now()
  const used = await searchesThisMonth()
  if (used === null || used >= PRODUCT_SEARCHES_PER_MONTH) return
  if (!(await canSpend())) return
  const { data, error } = await db.rpc('product_research_due', { p_ttl_days: PRODUCT_TTL_DAYS, p_limit: 1 })
  if (error) { log('error', 'product_research_due_failed', { error: error.message }); return }
  const due = ((Array.isArray(data) ? data : []) as Due[])[0]
  if (!due) return
  const model = modelForTask('search')
  let usage: GeminiUsage = { input: 0, output: 0, thoughts: 0 }
  try {
    const ans = await geminiGroundedSearch(PRODUCT_SYSTEM, productPrompt(due, new Date().toISOString().slice(0, 10)), model, 45_000, (u) => { usage = u })
    await recordSpend('product_research', model, usage, due.product_entity_id, { searches: 1 }).catch(() => 0)
    const items = ans.sources.length > 0 ? parseProductResearch(ans.text) : []
    await db.from('product_research').upsert({
      product_entity_id: due.product_entity_id, owner_id: due.owner_id, items,
      sources: ans.sources.slice(0, 12).map((s) => ({ title: s.title ?? null, url: s.uri ?? null })),
      model, researched_at: new Date().toISOString(),
    }, { onConflict: 'product_entity_id' })
    log('info', 'product_research', { event: 'product_research', items: items.length, sources: ans.sources.length })
  } catch (err) {
    log('error', 'product_research_failed', { error: err instanceof Error ? err.message.slice(0, 200) : String(err) })
  }
}
