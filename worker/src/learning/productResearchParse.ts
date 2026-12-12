// Pure half of the weekly PRODUCT research (owner, 2026-12-10): for each
// creator's product, what a creator would look up before filming about it —
// competitors, "this vs that" comparisons, what buyers complain about, the gaps
// nobody covers, recent news, and questions buyers ask. From Google with real
// sources only; an answer Google attached no source to is dropped.
//
// ⚖️ CONTEXT, NEVER HER FACTS. Nothing here is about the creator or becomes a
// claim in her mouth; the writer may use it to pick an angle or a question.

export const PRODUCT_KINDS = ['competitor', 'comparison', 'complaint', 'gap', 'news', 'question'] as const
export type ProductKind = (typeof PRODUCT_KINDS)[number]
export interface ProductItem { kind: ProductKind; name: string; detail: string | null }
export const MAX_PRODUCT_ITEMS = 12

export const PRODUCT_SYSTEM = [
  'You research one product the way a short-form creator would before filming about it. Search the web.',
  'Find, ONLY from search results (never from memory):',
  '- COMPETITOR: products or brands people compare it with, and what each is known for (public facts only).',
  '- COMPARISON: "this vs that" debates people actually have about this kind of product, and what decides them.',
  '- COMPLAINT: what buyers of this kind of product complain about.',
  '- GAP: what buyers want that the category does not answer well.',
  '- NEWS: what changed for this product or its category in the last 8 weeks.',
  '- QUESTION: questions buyers keep asking before they buy.',
  'Answer with up to 12 lines, each exactly: <KIND>: <name> | DETAIL: <one plain sentence>',
  'If the product cannot be identified or nothing specific was found, answer exactly: NONE',
].join('\n')

export function productPrompt(p: { name: string; type?: string | null; niche?: string | null; product_url?: string | null }, today: string): string {
  const bits = [`Today is ${today}.`, `Product: ${p.name.slice(0, 120)}`]
  if (p.type) bits.push(`Kind: ${String(p.type).slice(0, 60)}`)
  if (p.niche) bits.push(`Sold in the niche: ${String(p.niche).slice(0, 120)}`)
  if (p.product_url && /^https?:\/\//.test(p.product_url)) bits.push(`Product page: ${p.product_url.slice(0, 200)}`)
  bits.push('Research its competitors, comparisons, complaints, gaps, news and buyer questions.')
  return bits.join('\n')
}

export function parseProductResearch(text: string): ProductItem[] {
  if (!text || /^\s*NONE\s*$/i.test(text)) return []
  const out: ProductItem[] = []
  for (const line of text.split('\n')) {
    const m = line.replace(/[*_`]/g, '').match(/^\W*(COMPETITOR|COMPARISON|COMPLAINT|GAP|NEWS|QUESTION):\s*(.+?)\s*\|\s*DETAIL:\s*(.+)$/i)
    if (!m) continue
    const name = m[2].trim().slice(0, 140)
    if (name.length < 3) continue
    out.push({ kind: m[1].toLowerCase() as ProductKind, name, detail: m[3].trim().slice(0, 260) || null })
    if (out.length >= MAX_PRODUCT_ITEMS) break
  }
  return out
}

/** On unless PRODUCT_RESEARCH is exactly 'false'. */
export function productResearchEnabled(v: string | undefined = process.env.PRODUCT_RESEARCH): boolean {
  return String(v ?? '').trim().toLowerCase() !== 'false'
}

/** Google's free tier is 5,000 grounded searches a month, shared with the niche
 *  research and the moment watcher (~300 a month together). This job keeps its
 *  own share under 1,000: 128 products weekly is ~560. */
export const PRODUCT_SEARCHES_PER_MONTH = 1000
