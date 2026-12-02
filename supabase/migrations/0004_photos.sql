create table public.photos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null unique,
  position int not null default 0 check (position >= 0),
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index photos_one_main
  on public.photos (profile_id)
  where is_main;

create index photos_profile_order
  on public.photos (profile_id, position);

alter table public.photos enable row level security;

create policy "photos_select_own" on public.photos
  for select to authenticated using (auth.uid() = profile_id);

create policy "photos_insert_own" on public.photos
  for insert to authenticated with check (auth.uid() = profile_id);

create policy "photos_update_own" on public.photos
  for update to authenticated using (auth.uid() = profile_id)
  with check (auth.uid() = profile_id);

create policy "photos_delete_own" on public.photos
  for delete to authenticated using (auth.uid() = profile_id);

create or replace function public.enforce_photo_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.photos where profile_id = new.profile_id) >= 6 then
    raise exception 'A profile can have at most 6 photos.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger enforce_photo_limit
  before insert on public.photos
  for each row execute function public.enforce_photo_limit();

create or replace function public.set_main_photo(p_photo_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile_id uuid;
begin
  select profile_id into v_profile_id
    from public.photos
   where id = p_photo_id and profile_id = auth.uid();

  if v_profile_id is null then
    raise exception 'Photo not found.' using errcode = 'P0001';
  end if;

  update public.photos set is_main = false
   where profile_id = v_profile_id and is_main;
  update public.photos set is_main = true
   where id = p_photo_id;
end;
$$;

create or replace function public.delete_photo(p_photo_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_path text;
  v_was_main boolean;
begin
  select profile_id, storage_path, is_main
    into v_profile_id, v_path, v_was_main
    from public.photos
   where id = p_photo_id and profile_id = auth.uid();

  if v_profile_id is null then
    raise exception 'Photo not found.' using errcode = 'P0001';
  end if;

  delete from public.photos where id = p_photo_id;

  if v_was_main then
    update public.photos set is_main = true
     where id = (
       select id from public.photos
        where profile_id = v_profile_id
        order by position, created_at
        limit 1
     );
  end if;

  return v_path;
end;
$$;

grant execute on function public.set_main_photo(uuid) to authenticated;
grant execute on function public.delete_photo(uuid) to authenticated;
