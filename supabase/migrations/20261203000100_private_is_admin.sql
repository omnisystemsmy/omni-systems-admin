-- Move is_admin() out of the exposed API schema (it was callable via /rest/v1/rpc/is_admin).
-- Policies reference the function itself, so they keep working after the move.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

alter function public.is_admin() set schema private;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

-- The admin dashboard checks access by reading its own row.
drop policy if exists "Users can see their own admin row" on public.admin_users;
create policy "Users can see their own admin row" on public.admin_users
  for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.admin_users to authenticated;
