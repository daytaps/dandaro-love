create or replace function public.can_view_profile_photo(object_name text)
returns boolean
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    return false;
  end if;

  begin
    v_owner := split_part(object_name, '/', 1)::uuid;
  exception when others then
    return false;
  end;

  if v_owner is null then
    return false;
  end if;

  if v_owner = v_uid then
    return true;
  end if;

  if exists (
    select 1
      from public.matches m
     where (m.user_a = v_uid and m.user_b = v_owner)
        or (m.user_b = v_uid and m.user_a = v_owner)
  ) then
    return true;
  end if;

  return (
    exists (
      select 1
        from public.profiles p
       where p.id = v_owner
         and p.city_id is not null
    )
    and exists (
      select 1
        from public.photos ph
       where ph.profile_id = v_owner
    )
    and coalesce(
      (select s.discoverable from public.settings s where s.user_id = v_owner),
      true
    )
  );
end;
$$;

drop policy if exists "profile_photos_select_own" on storage.objects;

create policy "profile_photos_select_visible" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and public.can_view_profile_photo(name)
  );

create or replace function public.get_public_profile(p_profile_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_visible boolean;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_profile_id is null then
    return null;
  end if;

  select (
    p_profile_id = v_uid
    or exists (
      select 1
        from public.matches m
       where (m.user_a = v_uid and m.user_b = p_profile_id)
          or (m.user_b = v_uid and m.user_a = p_profile_id)
    )
    or (
      exists (
        select 1
          from public.profiles p
         where p.id = p_profile_id
           and p.city_id is not null
      )
      and exists (
        select 1
          from public.photos ph
         where ph.profile_id = p_profile_id
      )
      and coalesce(
        (select s.discoverable from public.settings s where s.user_id = p_profile_id),
        true
      )
    )
  ) into v_visible;

  if not v_visible then
    return null;
  end if;

  select jsonb_build_object(
           'profile_id', p.id,
           'display_name', p.display_name,
           'age', extract(year from age(current_date, p.birth_date))::int,
           'city_name', c.name,
           'bio', p.bio,
           'intention', p.intention,
           'gender', p.gender,
           'photo_paths', coalesce(
             (
               select jsonb_agg(ph.storage_path
                                 order by ph.is_main desc, ph.position, ph.created_at)
                 from public.photos ph
                where ph.profile_id = p.id
             ),
             '[]'::jsonb
           )
         )
    into v_result
    from public.profiles p
    left join public.cities c on c.id = p.city_id
   where p.id = p_profile_id;

  return v_result;
end;
$$;

create or replace function public.get_my_matches()
returns table (
  match_id uuid,
  profile_id uuid,
  display_name text,
  photo_path text,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  return query
  select m.id,
         other.id,
         p.display_name,
         photo.storage_path,
         m.created_at
    from public.matches m
    cross join lateral (
      select case when m.user_a = v_uid then m.user_b else m.user_a end as id
    ) other
    join public.profiles p on p.id = other.id
    left join lateral (
      select ph.storage_path
        from public.photos ph
       where ph.profile_id = other.id
       order by ph.is_main desc, ph.position, ph.created_at
       limit 1
    ) photo on true
   where m.user_a = v_uid
      or m.user_b = v_uid
   order by m.created_at desc, m.id;
end;
$$;

revoke all on function public.can_view_profile_photo(text) from public;
grant execute on function public.can_view_profile_photo(text) to anon, authenticated;

revoke all on function public.get_public_profile(uuid) from public, anon;
grant execute on function public.get_public_profile(uuid) to authenticated;

revoke all on function public.get_my_matches() from public, anon;
grant execute on function public.get_my_matches() to authenticated;
