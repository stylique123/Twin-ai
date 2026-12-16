-- 0337 — workspace_peers() IS FOR SIGNED-IN USERS ONLY.
--
-- Supabase security advisor (15 Dec 2026): anon can execute the SECURITY DEFINER
-- function public.workspace_peers() through /rest/v1/rpc. It reads auth.uid(),
-- so an anonymous call returns nothing today; this just removes the open door.
-- Signed-in users and the service role keep EXECUTE. Idempotent, and a no-op on
-- a database that does not have the function.

do $$
begin
  if to_regprocedure('public.workspace_peers()') is not null then
    revoke execute on function public.workspace_peers() from public;
    revoke execute on function public.workspace_peers() from anon;
    grant execute on function public.workspace_peers() to authenticated, service_role;
  end if;
end $$;
