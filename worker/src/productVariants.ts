// Options and prices for a product, read from the shop's own data and the
// page's schema.org data, never from a model and never invented. One row per
// option (size, colour, set, any SKU) with its own price. Stored in
// product_variants so the creator can check them, edit them and switch them
// off, and so the writer can show each option with the price it really has.
import type { ShopProduct } from './shopProductLookup.js'

export type VariantKind = 'size' | 'colour' | 'set' | 'grind' | 'other'
export interface VariantRow {
  kind: VariantKind
  label: string
  price_text: string | null
  price_amount: number | null
  currency: string | null
}

export const MAX_VARIANTS = 40

function kindOfOption(name: string): VariantKind {
  const n = name.toLowerCase()
  if (/size|weight|volume|\boz\b|gram|\bml\b|length|capacity/.test(n)) return 'size'
  if (/colou?r|shade|finish|style|pattern/.test(n)) return 'colour'
  if (/set|pack|bundle|count|quantity|kit/.test(n)) return 'set'
  if (/grind/.test(n)) return 'grind'
  return 'other'
}

function amountOf(text: string): number | null {
  const m = text.replace(/,/g, '').match(/\d+(?:\.\d+)?/)
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) ? n : null
}

function currencyOf(text: string): string | null {
  const m = text.match(/(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])/) ?? text.match(/[$€£¥₹]/)
  return m ? m[0] : null
}

/** One row per variant of a shop product. A product with a single default option has none. */
export function rowsFromShopProduct(p: ShopProduct): VariantRow[] {
  const vs = p.variants.filter((v) => v.title.trim() !== '' && v.title !== 'Default Title')
  if (vs.length === 0) return []
  const kind: VariantKind = p.options.length === 1 ? kindOfOption(p.options[0]) : 'other'
  const rows: VariantRow[] = []
  for (const v of vs) {
    const price = v.price.trim()
    rows.push({
      kind,
      label: v.title.trim().slice(0, 160),
      price_text: price || null,
      price_amount: price ? amountOf(price) : null,
      currency: price ? currencyOf(price) : null,
    })
  }
  return dedupe(rows)
}

/** From ldPriceLines(): "Small — 12.50USD". A lone price with no label is not an option. */
export function rowsFromPriceLines(lines: string[]): VariantRow[] {
  const rows: VariantRow[] = []
  for (const line of lines) {
    const i = line.lastIndexOf(' — ')
    if (i <= 0) continue
    const label = line.slice(0, i).trim()
    const price = line.slice(i + 3).trim()
    if (!label || !price) continue
    rows.push({
      kind: 'other', label: label.slice(0, 160), price_text: price.slice(0, 60),
      price_amount: amountOf(price), currency: currencyOf(price),
    })
  }
  return dedupe(rows)
}

function dedupe(rows: VariantRow[]): VariantRow[] {
  const seen = new Set<string>()
  const out: VariantRow[] = []
  for (const r of rows) {
    const k = r.label.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(r)
  }
  return out.slice(0, MAX_VARIANTS)
}

interface Db { from: (t: string) => any }

/**
 * Save what the page showed. Rules: a row the creator typed (source 'user') is
 * never touched; a page row keeps the `enabled` switch she set (the column is
 * left out of the upsert); a page row the page no longer shows is removed.
 * Returns how many page rows now exist.
 */
export async function syncProductVariants(
  db: Db, productId: string, ownerId: string, rows: VariantRow[],
): Promise<number> {
  if (!productId || !ownerId || rows.length === 0) return 0
  const { data: existing, error: readErr } = await db.from('product_variants')
    .select('id, label, source').eq('product_id', productId)
  if (readErr) throw new Error(`product_variants read failed: ${readErr.message}`)
  const have = (existing ?? []) as { id: string; label: string; source: string }[]
  const userLabels = new Set(have.filter((e) => e.source === 'user').map((e) => e.label.toLowerCase()))
  const fresh = rows.filter((r) => !userLabels.has(r.label.toLowerCase()))
  if (fresh.length > 0) {
    const payload = fresh.map((r, position) => ({
      product_id: productId, owner_id: ownerId, source: 'page', position,
      kind: r.kind, label: r.label, price_text: r.price_text, price_amount: r.price_amount,
      currency: r.currency, updated_at: new Date().toISOString(),
    }))
    const { error } = await db.from('product_variants').upsert(payload, { onConflict: 'product_id,label' })
    if (error) throw new Error(`product_variants upsert failed: ${error.message}`)
  }
  const keep = new Set(rows.map((r) => r.label.toLowerCase()))
  const stale = have.filter((e) => e.source === 'page' && !keep.has(e.label.toLowerCase())).map((e) => e.id)
  if (stale.length > 0) await db.from('product_variants').delete().in('id', stale)
  return fresh.length
}
