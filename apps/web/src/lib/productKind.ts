// What a library item IS, in the words both product screens use.
//
// ⚖️ ONE SOURCE FOR THE PICKER AND THE LIBRARY. The phone's grouped product
// picker (Create, #1568) and the laptop "Brands & products" page show the same
// icon, the same tag and the same disclosure line for the same row. Before this
// each screen spelled them out itself, and the two drifted (a recommended,
// unpaid item was told "Twin adds the disclosure line", which is not true:
// `disclosureRequiredFor('REVIEW_ONLY')` is false).
import type { EntityRelationship } from '@twinai/shared'

export type ProductKind = 'brand' | 'product' | 'service' | 'affiliate' | 'sponsor' | 'recommended'

export const KIND_TAG: Record<ProductKind, string> = {
  brand: 'BRAND', product: 'PRODUCT', service: 'SERVICE',
  affiliate: 'AFFILIATE', sponsor: 'SPONSORED', recommended: 'RECOMMENDED',
}

/** What Twin does about a tie she does not own. Null for her own things. */
export const KIND_PROMISE: Partial<Record<ProductKind, string>> = {
  affiliate: 'Twin adds the disclosure line',
  sponsor: 'Twin adds #ad',
  recommended: 'You recommend it. Nobody pays you for it',
}

/** The amber line an own product shows while it has no price. */
export const NO_PRICE_LINE = 'No price yet, so Twin can’t say what it costs'

export function productKindOf(e: { relationship?: EntityRelationship | null }): ProductKind {
  switch (e.relationship) {
    case 'OWN_SERVICE': return 'service'
    case 'SPONSOR': return 'sponsor'
    case 'AFFILIATE': return 'affiliate'
    case 'REVIEW_ONLY': return 'recommended'
    default: return 'product'
  }
}
