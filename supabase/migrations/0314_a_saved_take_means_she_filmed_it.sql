-- A SAVED TAKE MEANS SHE FILMED IT (learning loop W2, 10 Dec).
-- generation_outcomes.was_filmed has been 0 for all time (prod, read-only, 10 Dec):
-- the only writer is set_generation_filmed (0192), which runs when she answers
-- "did you film it" on the old Result page. That question waits 3 days or for a
-- take, and it has never once been answered. The new Record / Upload / Review
-- screens never ask it. So brain_learn() (0261) credited 0 notes as filmed, and
-- the niche brain could not learn from what creators actually film.
--
-- A take, a source video, an approved output, an accepted final, or an edit
-- project for the script is proof she filmed it. When one is saved, the outcome
-- row is marked filmed. was_filmed and filmed_answered_at move together, as 0192
-- requires: the take is her answer, and filmed_answered_at is when it landed.
--
-- Only an unanswered row (was_filmed is null) is set. Her own answer is never
-- overwritten. No outcome row is ever created here: 0191's rule (a row is written
-- at generation time with its context frozen) stands.
-- Files only; applied by hand.

create or replace function public.mark_generation_filmed(p_generation uuid)
returns void language sql security definer set search_path = public as $$
  update public.generation_outcomes
     set was_filmed = true, filmed_answered_at = now(), updated_at = now()
   where generation_id = p_generation and was_filmed is null;
$$;
revoke all on function public.mark_generation_filmed(uuid) from public, anon, authenticated;

create or replace function public.generation_filmed_on_take()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.take_path is not null or new.source_asset_id is not null
     or new.approved_output_asset_id is not null or new.accepted_final_at is not null then
    perform public.mark_generation_filmed(new.id);
  end if;
  return new;
end $$;
revoke all on function public.generation_filmed_on_take() from public, anon, authenticated;

drop trigger if exists generations_filmed_on_take on public.generations;
create trigger generations_filmed_on_take
  after insert or update of take_path, source_asset_id, approved_output_asset_id, accepted_final_at on public.generations
  for each row execute function public.generation_filmed_on_take();

create or replace function public.edit_project_marks_filmed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.mark_generation_filmed(new.generation_id);
  return new;
end $$;
revoke all on function public.edit_project_marks_filmed() from public, anon, authenticated;

drop trigger if exists edit_projects_mark_filmed on public.edit_projects;
create trigger edit_projects_mark_filmed
  after insert on public.edit_projects
  for each row execute function public.edit_project_marks_filmed();

-- The scripts already filmed: the same rule, once, for unanswered rows only.
update public.generation_outcomes o
   set was_filmed = true, filmed_answered_at = now(), updated_at = now()
  from public.generations g
 where g.id = o.generation_id and o.was_filmed is null
   and (g.take_path is not null or g.source_asset_id is not null or g.approved_output_asset_id is not null
        or g.accepted_final_at is not null
        or exists (select 1 from public.edit_projects ep where ep.generation_id = g.id));

comment on function public.mark_generation_filmed(uuid) is
  'A saved take, source video, approved output, accepted final or edit project marks the script filmed '
  '(was_filmed and filmed_answered_at together), only while she has not answered herself.';
