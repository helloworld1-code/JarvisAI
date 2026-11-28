-- Lets people delete their own chats (only when they choose to, from the app). Deleting a conversation also deletes
-- its messages through the existing "on delete cascade".
grant delete on public.chat_conversations to authenticated;
grant delete on public.chat_messages to authenticated;

drop policy if exists "Users delete their conversations" on public.chat_conversations;
create policy "Users delete their conversations" on public.chat_conversations
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users delete their messages" on public.chat_messages;
create policy "Users delete their messages" on public.chat_messages
  for delete to authenticated using ((select auth.uid()) = user_id);
