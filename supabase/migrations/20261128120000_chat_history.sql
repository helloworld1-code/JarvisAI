-- Jarvis chat history: every normal (non-incognito) conversation, saved per user.

create table if not exists public.chat_conversations (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_conversations_user_updated_idx
  on public.chat_conversations (user_id, updated_at desc);

create table if not exists public.chat_messages (
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  position integer not null check (position >= 0),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  -- Attachment names and types only; image and file contents are not stored.
  attachments jsonb,
  created_at timestamptz not null default now(),
  primary key (conversation_id, position)
);

create index if not exists chat_messages_user_idx on public.chat_messages (user_id);

-- This project does not expose new tables automatically: allow signed-in users only.
grant select, insert, update on public.chat_conversations to authenticated;
grant select, insert, update on public.chat_messages to authenticated;

alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists "Users read their conversations" on public.chat_conversations;
create policy "Users read their conversations" on public.chat_conversations
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add their conversations" on public.chat_conversations;
create policy "Users add their conversations" on public.chat_conversations
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users update their conversations" on public.chat_conversations;
create policy "Users update their conversations" on public.chat_conversations
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users read their messages" on public.chat_messages;
create policy "Users read their messages" on public.chat_messages
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add their messages" on public.chat_messages;
create policy "Users add their messages" on public.chat_messages
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.chat_conversations conversation
      where conversation.id = conversation_id and conversation.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users update their messages" on public.chat_messages;
create policy "Users update their messages" on public.chat_messages
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- No delete policies: the app never removes saved chats.
