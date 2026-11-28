-- A token budget per 5 hours for each user. The window starts with the first reply after the last one ended and
-- resets in full 5 hours later. The chat function checks it before calling a model and records what a reply used.
-- Nobody reads or writes the table directly: only these functions, which act for the signed-in user.

create table if not exists public.usage_windows (
  user_id uuid primary key references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  tokens integer not null default 0 check (tokens >= 0)
);

alter table public.usage_windows enable row level security;
-- (no policies: direct access is closed; the functions below are the only way in)

-- The budget: change this number to raise or lower everyone's limit.
create or replace function public.jarvis_usage_cap()
returns integer
language sql
immutable
as $$ select 200000 $$;

-- How much the signed-in user has used in the current window, the cap, and when it resets (null when no window
-- is running, i.e. the full budget is available).
create or replace function public.jarvis_my_usage()
returns table (used integer, cap integer, resets_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(case when w.started_at + interval '5 hours' > now() then w.tokens end, 0) as used,
    public.jarvis_usage_cap() as cap,
    case when w.started_at + interval '5 hours' > now() then w.started_at + interval '5 hours' end as resets_at
  from (select auth.uid() as uid) me
  left join public.usage_windows w on w.user_id = me.uid
  where me.uid is not null
$$;

-- Adds what a reply used. Only ever adds (a positive number), so calling it can't lower anyone's usage; a window
-- that has run out starts over from this reply.
create or replace function public.jarvis_add_usage(p_tokens integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_tokens is null or p_tokens <= 0 then
    return;
  end if;
  insert into public.usage_windows as w (user_id, started_at, tokens)
  values (auth.uid(), now(), p_tokens)
  on conflict (user_id) do update
    set started_at = case when w.started_at + interval '5 hours' <= now() then now() else w.started_at end,
        tokens = case when w.started_at + interval '5 hours' <= now() then excluded.tokens else w.tokens + excluded.tokens end;
end;
$$;

revoke all on function public.jarvis_my_usage() from public, anon;
revoke all on function public.jarvis_add_usage(integer) from public, anon;
grant execute on function public.jarvis_my_usage() to authenticated;
grant execute on function public.jarvis_add_usage(integer) to authenticated;
grant execute on function public.jarvis_usage_cap() to authenticated;
