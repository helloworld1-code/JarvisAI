-- Jarvis Library: replies the user saved, kept per account.

create table if not exists public.saved_replies (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Identifies the reply ("<conversation id>:<message position>") so it can only be saved once.
  source_key text not null,
  conversation_id uuid,
  conversation_title text not null default '',
  content text not null check (char_length(content) <= 40000),
  created_at timestamptz not null default now(),
  unique (user_id, source_key)
);

create index if not exists saved_replies_user_created_idx
  on public.saved_replies (user_id, created_at desc);

-- Unsaving removes only the bookmark; the chat itself is never deleted.
grant select, insert, delete on public.saved_replies to authenticated;

alter table public.saved_replies enable row level security;

drop policy if exists "Users read their saved replies" on public.saved_replies;
create policy "Users read their saved replies" on public.saved_replies
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users save replies" on public.saved_replies;
create policy "Users save replies" on public.saved_replies
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users unsave replies" on public.saved_replies;
create policy "Users unsave replies" on public.saved_replies
  for delete to authenticated using ((select auth.uid()) = user_id);
