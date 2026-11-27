-- Jarvis projects: named groups of chats with instructions Jarvis follows in each of them.

create table if not exists public.chat_projects (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_projects_user_updated_idx
  on public.chat_projects (user_id, updated_at desc);

alter table public.chat_conversations
  add column if not exists project_id uuid references public.chat_projects (id) on delete set null;

create index if not exists chat_conversations_project_idx on public.chat_conversations (project_id);

grant select, insert, update on public.chat_projects to authenticated;

alter table public.chat_projects enable row level security;

drop policy if exists "Users read their projects" on public.chat_projects;
create policy "Users read their projects" on public.chat_projects
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add their projects" on public.chat_projects;
create policy "Users add their projects" on public.chat_projects
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users update their projects" on public.chat_projects;
create policy "Users update their projects" on public.chat_projects
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- A chat may only be filed under one of its owner's own projects.
drop policy if exists "Users add their conversations" on public.chat_conversations;
create policy "Users add their conversations" on public.chat_conversations
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      project_id is null
      or exists (
        select 1 from public.chat_projects project
        where project.id = project_id and project.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "Users update their conversations" on public.chat_conversations;
create policy "Users update their conversations" on public.chat_conversations
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      project_id is null
      or exists (
        select 1 from public.chat_projects project
        where project.id = project_id and project.user_id = (select auth.uid())
      )
    )
  );
