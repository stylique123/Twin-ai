-- 0317 — SECURITY ADVISOR HARDENING (security thread, 10–11 Dec 2026).
--
-- Supabase's security advisor on prod flagged:
--   * 13 SECURITY DEFINER functions callable by `anon` over /rest/v1/rpc,
--   * 18 functions with a role-mutable search_path.
-- Each anon-callable RPC was read on prod: every one checks auth.uid() or is a
-- trigger function, so NO data was reachable. This removes the surface anyway.
--
-- NOT TOUCHED, ON PURPOSE:
--   * brand_report(text): the public brand share link; anon must call it.
--   * workspace_peers(): called by 22 RLS policies. Revoking anon EXECUTE would
--     turn an anon read of those tables from "no rows" into an error.
--   * is_platform_admin / is_superadmin: called by 8 RLS policies.
--
-- Every statement is guarded with to_regprocedure, so a function removed by a
-- later clean-up does not break a fresh build.

do $$
declare
  f text;
begin
  -- 1. Signed-in-only RPCs: no anon EXECUTE. authenticated + service_role keep it.
  foreach f in array array[
    'public.accept_workspace_invite(text)',
    'public.answer_panel_question(uuid, integer, text)',
    'public.brand_stats(uuid)',
    'public.create_workspace_invite()',
    'public.ensure_brand_share_token(uuid)',
    'public.voice_ownership_conflicts()'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('revoke execute on function %s from public, anon', f);
      execute format('grant execute on function %s to authenticated, service_role', f);
    end if;
  end loop;

  -- 2. Trigger functions are never an RPC. Triggers do not check EXECUTE when
  --    they fire, so writes behave exactly as before.
  foreach f in array array[
    'public.brand_voice_ownership_restamp()',
    'public.creator_knowledge_scope()',
    'public.enqueue_gallery_visual_analysis()',
    'public.product_entity_touch()',
    'public.reference_assessment_merge()'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', f);
    end if;
  end loop;

  -- 3. Pin search_path. `public, extensions` is what callers resolve today
  --    (pgcrypto and friends live in `extensions`), so no name changes meaning.
  foreach f in array array[
    'public.refuse_label_after_lock()',
    'public.refuse_sample_change_after_freeze()',
    'public.creator_knowledge_permits_are_private()',
    'public.refuse_observation_after_lock()',
    'public.refuse_evidence_change_after_finish()',
    'public.touch_subscription_updated_at()',
    'public.workspace_seat_limit(uuid)',
    'public.reject_new_autoedit_job()',
    'public.corpus_reads_count_attempt()',
    'public.editor_capture_segments_canonical(jsonb)',
    'public.editor_capture_intent_input_canonical(jsonb)',
    'public.editor_capture_intent_canonical(jsonb)',
    'public.editor_validate_capture_input(jsonb, uuid, uuid, boolean)',
    'public.editor_build_stored_intent(jsonb, uuid, uuid, uuid, text)',
    'public.editor_snapshot_normalize(text)',
    'public.editor_recording_script_canonical(uuid, jsonb, text)',
    'public.editor_persist_script_binding(uuid, uuid, uuid, text, text, text, text, jsonb, jsonb)',
    'public.publish_intents_touch()'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('alter function %s set search_path = public, extensions, pg_temp', f);
    end if;
  end loop;
end
$$;
