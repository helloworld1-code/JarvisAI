-- Fixes from the Supabase Security Advisor before launch.

-- 1. jarvis_usage_cap() had no fixed search_path ("Function Search Path Mutable").
alter function public.jarvis_usage_cap() set search_path = public;

-- 2. handle_new_user() is the trigger that makes a profile when someone signs up. Triggers still run it, but nobody
--    should be able to call it directly through the API.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'handle_new_user') then
    revoke execute on function public.handle_new_user() from public, anon, authenticated;
  end if;
end
$$;

-- 3. usage_windows had row level security with no policy ("RLS Enabled No Policy"), and jarvis_my_usage() ran with
--    owner rights to get around that. Let people read only their own row and run the function as the caller.
--    Writes still go only through jarvis_add_usage(), which can only add to your own usage.
grant select on public.usage_windows to authenticated;

drop policy if exists "Users read their usage" on public.usage_windows;
create policy "Users read their usage" on public.usage_windows
  for select to authenticated using ((select auth.uid()) = user_id);

alter function public.jarvis_my_usage() security invoker;

-- 4. Editing a message could move it into a conversation that isn't yours. Check the conversation too, like the
--    insert rule already does.
drop policy if exists "Users update their messages" on public.chat_messages;
create policy "Users update their messages" on public.chat_messages
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.chat_conversations conversation
      where conversation.id = conversation_id and conversation.user_id = (select auth.uid())
    )
  );
