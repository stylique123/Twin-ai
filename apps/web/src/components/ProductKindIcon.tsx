// The tinted icon tile and the small caps tag for one library item. Shared by
// Create's grouped product picker and the "Brands & products" page, so the same
// thing looks the same on both (see lib/productKind.ts).
import { Link2, Store, ShoppingBag, UserRound, Star, ThumbsUp } from 'lucide-react'
import { cn } from '../lib/cn'
import { KIND_TAG, type ProductKind } from '../lib/productKind'

const ICON = { brand: Store, product: ShoppingBag, service: UserRound, affiliate: Link2, sponsor: Star, recommended: ThumbsUp } as const

const TINT: Record<ProductKind, string> = {
  brand: 'bg-[rgba(101,229,216,0.12)] text-teal',
  product: 'bg-[rgba(255,179,71,0.12)] text-amber',
  service: 'bg-[rgba(255,179,71,0.12)] text-amber',
  affiliate: 'bg-white/[0.06] text-sand',
  sponsor: 'bg-white/[0.06] text-sand',
  recommended: 'bg-white/[0.06] text-sand',
}

export function ProductKindIcon({ kind, size = 'sm' }: { kind: ProductKind; size?: 'sm' | 'md' }) {
  const Icon = ICON[kind]
  return (
    <span aria-hidden="true" className={cn('grid shrink-0 place-items-center', TINT[kind],
      size === 'md' ? 'h-10 w-10 rounded-[13px]' : 'h-9 w-9 rounded-[11px]')}>
      <Icon size={size === 'md' ? 20 : 18} />
    </span>
  )
}

export function ProductKindTag({ kind }: { kind: ProductKind }) {
  return (
    <span className="shrink-0 rounded-[6px] bg-white/[0.08] px-[6px] py-[1px] text-[10px] font-bold tracking-[0.06em] text-sand md:text-[10.5px]">{KIND_TAG[kind]}</span>
  )
}
