// Options, prices and field switches for one product (migration 0337).
// Plain reads and writes under her own row-level security, so every call is
// scoped to her. A database without 0337 answers with an error, which each
// function turns into "nothing there" rather than a broken screen.
// Lazy: importing ./supabase initialises the shared API client, which makes
// every page test that imports this file hit the network.
const db = async () => (await import('./supabase')).supabase

export interface VariantRow {
  id: string
  label: string
  kind: string
  priceText: string
  enabled: boolean
  source: 'page' | 'user'
}

/** What she can switch off for a product. Her claim bans and facts are not on this list: they protect her. */
export const SWITCHES: Array<{ field: 'price' | 'options' | 'reviews' | 'photos'; title: string; line: string }> = [
  { field: 'price', title: 'Prices', line: 'Twin never says what it costs.' },
  { field: 'options', title: 'Options and sizes', line: 'Twin does not list sizes, colours or sets.' },
  { field: 'reviews', title: 'Customer reviews', line: 'Twin does not quote what buyers said.' },
  { field: 'photos', title: 'Photos', line: 'Twin does not use your product photos.' },
]

export async function loadVariants(productId: string): Promise<VariantRow[]> {
  const { data, error } = await (await db()).from('product_variants')
    .select('id, label, kind, price_text, enabled, source').eq('product_id', productId)
    .order('position', { ascending: true }).limit(60)
  if (error || !data) return []
  return (data as Array<{ id: string; label: string; kind: string; price_text: string | null; enabled: boolean; source: string }>).map((r) => ({
    id: r.id, label: r.label, kind: r.kind, priceText: r.price_text ?? '', enabled: r.enabled, source: r.source === 'user' ? 'user' : 'page',
  }))
}

export async function setVariantEnabled(id: string, enabled: boolean): Promise<void> {
  const { error } = await (await db()).from('product_variants').update({ enabled, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error('That could not be saved.')
}

/** Editing a row makes it hers: a page re-read will not overwrite it. */
export async function saveVariantText(id: string, label: string, priceText: string): Promise<void> {
  const clean = label.trim()
  if (clean === '') throw new Error('Give the option a name.')
  const price = priceText.trim()
  const amount = price.replace(/,/g, '').match(/\d+(?:\.\d+)?/)
  const { error } = await (await db()).from('product_variants').update({
    label: clean.slice(0, 160), price_text: price ? price.slice(0, 60) : null,
    price_amount: amount ? Number(amount[0]) : null, source: 'user', updated_at: new Date().toISOString(),
  }).eq('id', id)
  if (error) throw new Error('That could not be saved.')
}

export async function addVariant(productId: string, ownerId: string, label: string, priceText: string, position: number): Promise<void> {
  const clean = label.trim()
  if (clean === '') throw new Error('Give the option a name.')
  const price = priceText.trim()
  const amount = price.replace(/,/g, '').match(/\d+(?:\.\d+)?/)
  const { error } = await (await db()).from('product_variants').insert({
    product_id: productId, owner_id: ownerId, label: clean.slice(0, 160), kind: 'other', source: 'user', position,
    price_text: price ? price.slice(0, 60) : null, price_amount: amount ? Number(amount[0]) : null,
  })
  if (error) throw new Error(error.code === '23505' ? 'You already have an option with that name.' : 'That could not be saved.')
}

export async function deleteVariant(id: string): Promise<void> {
  const { error } = await (await db()).from('product_variants').delete().eq('id', id)
  if (error) throw new Error('That could not be removed.')
}

export async function loadHidden(productId: string): Promise<string[]> {
  const { data, error } = await (await db()).from('product_entities').select('hidden_fields').eq('id', productId).maybeSingle()
  if (error || !data) return []
  const h = (data as { hidden_fields?: unknown }).hidden_fields
  return Array.isArray(h) ? h.filter((x): x is string => typeof x === 'string') : []
}

export async function saveHidden(productId: string, fields: string[]): Promise<void> {
  const { error } = await (await db()).from('product_entities').update({ hidden_fields: fields }).eq('id', productId)
  if (error) throw new Error('That could not be saved.')
}

/**
 * Wait (politely) for the page read: resolves once the product holds facts or
 * the read failed, or after `ms`. The worker does the reading; this only looks.
 */
export async function waitForPageRead(productId: string, ms = 60_000): Promise<'read' | 'failed' | 'waiting'> {
  const stop = Date.now() + ms
  while (Date.now() < stop) {
    const { data } = await (await db()).from('product_entities')
      .select('knowledge_extracted_at, knowledge_failed_at').eq('id', productId).maybeSingle()
    const r = data as { knowledge_extracted_at?: string | null; knowledge_failed_at?: string | null } | null
    if (r?.knowledge_failed_at) return 'failed'
    if (r?.knowledge_extracted_at) return 'read'
    await new Promise((res) => setTimeout(res, 3000))
  }
  return 'waiting'
}

export type { BrandTie } from '@twinai/shared'
export { loadBrandTies, saveBrandTie } from '@twinai/shared'
