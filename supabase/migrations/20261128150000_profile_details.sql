-- Profile details (name, birthdate, mobile number, address, profile and cover photos), visible only to their owner.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade
);

alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists birthdate date;
-- the number's country (ISO code, e.g. PH) and the number without its country code
alter table public.profiles add column if not exists phone_country text;
alter table public.profiles add column if not exists phone_number text;
alter table public.profiles add column if not exists address text;
-- storage paths in the profile-media bucket (avatar_url may also hold an older full URL)
alter table public.profiles add column if not exists cover_path text;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_phone_number_digits') then
    alter table public.profiles
      add constraint profiles_phone_number_digits check (phone_number is null or phone_number ~ '^[0-9]{4,15}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_full_name_length') then
    alter table public.profiles
      add constraint profiles_full_name_length check (full_name is null or char_length(full_name) <= 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_address_length') then
    alter table public.profiles
      add constraint profiles_address_length check (address is null or char_length(address) <= 300);
  end if;
end $$;

grant select, insert, update on public.profiles to authenticated;
alter table public.profiles enable row level security;

drop policy if exists "Users read their profile" on public.profiles;
create policy "Users read their profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "Users add their profile" on public.profiles;
create policy "Users add their profile" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);

drop policy if exists "Users update their profile" on public.profiles;
create policy "Users update their profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Photos: a private bucket; each user can only touch files in their own folder (<user id>/avatar.jpg, cover.jpg)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-media', 'profile-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Users read their profile media" on storage.objects;
create policy "Users read their profile media" on storage.objects
  for select to authenticated
  using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users add their profile media" on storage.objects;
create policy "Users add their profile media" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users replace their profile media" on storage.objects;
create policy "Users replace their profile media" on storage.objects
  for update to authenticated
  using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users remove their profile media" on storage.objects;
create policy "Users remove their profile media" on storage.objects
  for delete to authenticated
  using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
