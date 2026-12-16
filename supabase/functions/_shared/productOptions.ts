// GENERATED FROM packages/shared/src/script/productOptions.ts — DO NOT EDIT.
// Run: node scripts/ci/generate_shared_pilot_core.mjs
// Edit the source instead. CI regenerates this file and fails on a diff.
// @ts-nocheck
// The options and prices of the product a script is about, as one block for the
// writer: each option named with ITS OWN price, nothing else. Rows come from the
// shop's page or from the creator (product_variants); she can switch a row off,
// or a whole field off (product_entities.hidden_fields), and Twin then never
// mentions it. Pure and fail-open: no rows, or everything off, gives ''.

export interface OptionRow {
  label: string
  kind?: string | null
  price_text?: string | null
  enabled?: boolean | null
}

/** Fields she can switch off for a product. Her claim bans (never say) and her own facts are never switchable: they protect her. */
export const HIDEABLE_FIELDS = ['price', 'options', 'reviews', 'photos'] as const
export type HideableField = (typeof HIDEABLE_FIELDS)[number]

export function isHidden(hidden: readonly string[] | null | undefined, field: HideableField): boolean {
  return Array.isArray(hidden) && hidden.includes(field)
}

const MAX_ROWS = 12
const clean = (s: string) => s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()

export function optionsBlock(
  rows: readonly OptionRow[] | null | undefined,
  hidden: readonly string[] | null | undefined,
): string {
  if (!rows || rows.length === 0 || isHidden(hidden, 'options')) return ''
  const showPrice = !isHidden(hidden, 'price')
  const lines: string[] = []
  for (const r of rows) {
    if (r.enabled === false) continue
    const label = clean(String(r.label ?? ''))
    if (!label) continue
    const price = showPrice && r.price_text ? clean(String(r.price_text)) : ''
    lines.push(price ? `- ${label}: ${price}` : `- ${label}`)
    if (lines.length >= MAX_ROWS) break
  }
  if (lines.length === 0) return ''
  return (
    '\n\nOPTIONS' + (showPrice ? ' AND PRICES' : '') +
    " (the creator's own, read from her page; use only these):\n" + lines.join('\n') +
    '\nName an option only with the price listed beside it. Never invent an option, a size, a set or a price that is not listed here.' +
    ' You do not have to mention them all.'
  )
}
