-- HER TYPED "USUAL ENDING" JOINS HER ENDINGS LIST (13 Dec).
--
-- Since #1538/#1582 the one store for how she ends her videos is
-- brand_voices.profile.recurring_ctas (max 3). The old typed field
-- pre_script_brief.defaultCta is read by nothing any more.
--
-- ⚠️ MEASURED IN PRODUCTION, 2026-12-13 10:54Z (read-only): 8 voices hold a
-- non-empty typed defaultCta. Without this, those creators' own answers are lost.
--
-- Rule: her typed line goes FIRST (she wrote it; a scan only heard the others),
-- then her existing endings in order, skipping a case-insensitive duplicate.
-- No line is cut: readers use the first 3, so hers is always among them, and the
-- scanned lines past 3 stay stored (no data dropped). ctas_confirmed is NOT set:
-- the scanned ones are still unconfirmed.
-- Preview on prod (read-only, 10:58Z): 7 voices change (1 already had the line);
-- list lengths 4,4,2,3,2,0,0 -> 5,5,3,4,3,1,1.
-- Idempotent: a second run finds the line already present and changes nothing.
-- The defaultCta key itself is kept (no data dropped).

update brand_voices bv
set profile = jsonb_set(
  coalesce(bv.profile, '{}'::jsonb),
  '{recurring_ctas}',
  (
    select coalesce(jsonb_agg(x.e order by x.ord), '[]'::jsonb)
    from (
      select e, ord
      from (
        select distinct on (lower(btrim(e))) btrim(e) as e, ord
        from (
          select btrim(bv.pre_script_brief->>'defaultCta') as e, 0 as ord
          union all
          select t.e, t.ord
          from jsonb_array_elements_text(
                 case when jsonb_typeof(bv.profile->'recurring_ctas') = 'array'
                      then bv.profile->'recurring_ctas' else '[]'::jsonb end
               ) with ordinality as t(e, ord)
        ) all_lines
        where btrim(e) <> ''
        order by lower(btrim(e)), ord
      ) dedup
      order by ord
    ) x
  )
)
where btrim(coalesce(bv.pre_script_brief->>'defaultCta', '')) <> ''
  and not exists (
    select 1
    from jsonb_array_elements_text(
           case when jsonb_typeof(bv.profile->'recurring_ctas') = 'array'
                then bv.profile->'recurring_ctas' else '[]'::jsonb end
         ) as have(e)
    where lower(btrim(have.e)) = lower(btrim(bv.pre_script_brief->>'defaultCta'))
  );
