// CREATOR TYPE NAMES — the W12.2 creator types and the legacy names that map
// onto them. The flag-gated writer blocks that used to live here (creator-type
// hook block, niche packs, banned-claim report) had no caller and were removed
// on 13 Dec 2026.
export const CREATOR_TYPE_VALUES = ['coach', 'maker', 'local_business', 'educator', 'community', 'entertainer'] as const
export type CreatorTypeValue = (typeof CREATOR_TYPE_VALUES)[number]

/**
 * Older names for a creator's type, found in fixtures and eval settings, mapped
 * onto the W12.2 types. Software sellers are product sellers in the research
 * families (docs/research/niche-scripts-2026-10-01.md §4.3 A), so they map to maker.
 */
export const LEGACY_CREATOR_TYPES: Readonly<Record<string, CreatorTypeValue>> = {
  physical_product: 'maker',
  product_seller: 'maker',
  product: 'maker',
  software: 'maker',
  digital_product: 'maker',
  service_coach: 'coach',
  coach_consultant: 'coach',
  coach_expert: 'coach',
  consultant: 'coach',
  local: 'local_business',
  local_service: 'local_business',
  teacher: 'educator',
  personal_brand: 'community',
}

/** A stored or legacy value as a W12.2 creator type; null when unknown. */
export function normalizeCreatorType(v: unknown): CreatorTypeValue | null {
  if (typeof v !== 'string') return null
  const k = v.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if ((CREATOR_TYPE_VALUES as readonly string[]).includes(k)) return k as CreatorTypeValue
  return LEGACY_CREATOR_TYPES[k] ?? null
}
