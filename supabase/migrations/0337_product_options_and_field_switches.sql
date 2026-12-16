-- Options and prices for a product (sizes, colours, sets, every SKU with its own
-- price), and the switches a creator uses to turn off what Twin may use.
-- Rows come from the product page (source 'page', never invented) or from the
-- creator (source 'user'). A page re-read never overwrites a user's row or
-- switches back on something she turned off.

create table if not exists public.product_variants (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.product_entities(id) on delete cascade,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  kind         text not null default 'other'
               check (kind in ('size','colour','set','grind','other')),
  label        text not null check (char_length(label) between 1 and 160),
  price_text   text check (price_text is null or char_length(price_text) <= 60),
  price_amount numeric(12,2) check (price_amount is null or price_amount >= 0),
  currency     text check (currency is null or char_length(currency) <= 8),
  in_stock     boolean,
  source       text not null default 'user' check (source in ('page','user')),
  enabled      boolean not null default true,
  position     int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (product_id, label)
);

create index if not exists product_variants_product_idx on public.product_variants (product_id, position);
create index if not exists product_variants_owner_idx on public.product_variants (owner_id);

alter table public.product_variants enable row level security;

drop policy if exists "own variants read" on public.product_variants;
create policy "own variants read"
  on public.product_variants for select using (auth.uid() = owner_id);
drop policy if exists "own variants insert" on public.product_variants;
create policy "own variants insert"
  on public.product_variants for insert with check (
    auth.uid() = owner_id
    and exists (select 1 from public.product_entities p where p.id = product_id and p.owner_id = auth.uid())
  );
drop policy if exists "own variants update" on public.product_variants;
create policy "own variants update"
  on public.product_variants for update
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "own variants delete" on public.product_variants;
create policy "own variants delete"
  on public.product_variants for delete using (auth.uid() = owner_id);

grant select, insert, update, delete on public.product_variants to authenticated;

-- Fields she switched off. Names: price, options, photos, facts, reviews, never_say.
alter table public.product_entities
  add column if not exists hidden_fields text[] not null default '{}';
grant update (hidden_fields) on public.product_entities to authenticated;

-- A brand is her own, one she promotes as an affiliate, or one that sponsors her.
-- Existing brands are hers. Products added under a brand start from its tie.
alter table public.brands
  add column if not exists tie text not null default 'own'
  check (tie in ('own','affiliate','sponsored'));
