-- Owner, 11 Dec: onboarding asks who her videos are for (Persona §4, Q1-Q3) and,
-- optionally, up to 2 creators she wants to be like (Idol). Widens the brief CHECK
-- by name: `audienceFace` ('learners' | 'buyers' | 'both'), `audienceBlocker`
-- (non-empty string) and `roleModels` (non-empty array of at most 2 strings,
-- each at most 80 characters). Everything else is exactly 0285's CHECK.
-- Read-only for existing rows: the CHECK only widens, so no stored brief fails it.
create or replace function public.is_pre_script_brief(p jsonb)
returns boolean
language sql
immutable
set search_path to 'pg_catalog', 'public'
as $function$
  select p is null
      or (
        jsonb_typeof(p) = 'object'
        and not exists (
          select 1 from jsonb_object_keys(p) k
           where k not in (
             'goal', 'audience', 'workKind', 'workKindOther', 'offer',
             'forbiddenClaims', 'promotes', 'alsoWantsToMake', 'productEvidence',
             'audienceKnowledge', 'contentGoals', 'desiredFormats',
             'formatExploration', 'commercialTies',
             'ownProductKind', 'ownServiceKind',
             'defaultCta',
             'onCamera',
             'confirmedAudiencePain', 'confirmedDreamOutcome',
             'productFacts',
             'contentPillars', 'background',
             'audienceFace', 'audienceBlocker', 'roleModels'
           )
        )
        and not exists (
          select 1 from jsonb_each(p) e
           where e.key <> 'productEvidence'
             and e.key not in ('contentGoals', 'desiredFormats', 'commercialTies', 'contentPillars', 'roleModels')
             and (jsonb_typeof(e.value) <> 'string' or btrim(e.value #>> '{}') = '')
        )
        and not exists (
          select 1 from jsonb_each(p) e
           where e.key in ('contentGoals', 'desiredFormats', 'commercialTies', 'contentPillars', 'roleModels')
             and (
               jsonb_typeof(e.value) <> 'array'
               or jsonb_array_length(e.value) = 0
               or exists (
                 select 1 from jsonb_array_elements(e.value) x
                  where jsonb_typeof(x) <> 'string' or btrim(x #>> '{}') = ''
               )
             )
        )
        and (
          not p ? 'audienceFace'
          or p ->> 'audienceFace' in ('learners', 'buyers', 'both')
        )
        and (
          not p ? 'roleModels'
          or case when jsonb_typeof(p -> 'roleModels') = 'array' then
               jsonb_array_length(p -> 'roleModels') <= 2
               and not exists (
                 select 1 from jsonb_array_elements(p -> 'roleModels') r
                  where jsonb_typeof(r) <> 'string' or length(r #>> '{}') > 80
               )
             else false end
        )
        and (
          not p ? 'productEvidence'
          or p -> 'productEvidence' = '"declined"'::jsonb
          or jsonb_typeof(p -> 'productEvidence') = 'object'
        )
      );
$function$;
