create or replace function public.haversine_km(
  lat1 double precision,
  lon1 double precision,
  lat2 double precision,
  lon2 double precision
)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select 6371 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2))
      * power(sin(radians(lon2 - lon1) / 2), 2)
  ));
$$;

create or replace function public.is_eligible_candidate(
  p_viewer uuid,
  p_target uuid
)
returns boolean
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_viewer public.profiles%rowtype;
  v_target public.profiles%rowtype;
  v_settings public.settings%rowtype;
  v_has_settings boolean;
  v_viewer_city public.cities%rowtype;
  v_target_city public.cities%rowtype;
  v_target_age int;
  v_distance double precision;
begin
  if p_viewer is null or p_target is null or p_viewer = p_target then
    return false;
  end if;

  select * into v_viewer from public.profiles where id = p_viewer;
  if not found
     or v_viewer.gender is null
     or v_viewer.interested_in is null then
    return false;
  end if;

  select * into v_target from public.profiles where id = p_target;
  if not found then
    return false;
  end if;

  if v_target.gender is null
     or v_target.interested_in is null
     or v_target.city_id is null then
    return false;
  end if;

  if not exists (
    select 1 from public.photos where profile_id = p_target
  ) then
    return false;
  end if;

  if not coalesce(
    (select discoverable from public.settings where user_id = p_target),
    true
  ) then
    return false;
  end if;

  if not (
    v_viewer.interested_in = 'everyone'
    or (v_viewer.interested_in = 'women' and v_target.gender = 'woman')
    or (v_viewer.interested_in = 'men' and v_target.gender = 'man')
  ) then
    return false;
  end if;

  if not (
    v_target.interested_in = 'everyone'
    or (v_target.interested_in = 'women' and v_viewer.gender = 'woman')
    or (v_target.interested_in = 'men' and v_viewer.gender = 'man')
  ) then
    return false;
  end if;

  select * into v_settings from public.settings where user_id = p_viewer;
  v_has_settings := found;

  v_target_age := extract(year from age(current_date, v_target.birth_date))::int;
  if v_target_age < coalesce(v_settings.min_age, 18)
     or v_target_age > coalesce(v_settings.max_age, 99) then
    return false;
  end if;

  select * into v_viewer_city from public.cities where id = v_viewer.city_id;
  select * into v_target_city from public.cities where id = v_target.city_id;
  if v_viewer_city.id is null or v_target_city.id is null then
    return false;
  end if;

  v_distance := public.haversine_km(
    v_viewer_city.latitude,
    v_viewer_city.longitude,
    v_target_city.latitude,
    v_target_city.longitude
  );

  if v_has_settings then
    if v_settings.max_distance_km is not null
       and v_distance > v_settings.max_distance_km then
      return false;
    end if;
  elsif v_distance > 50 then
    return false;
  end if;

  if v_has_settings
     and v_settings.intention is not null
     and v_target.intention is distinct from v_settings.intention then
    return false;
  end if;

  if exists (
    select 1
      from public.likes
     where liker_id = p_target
       and target_id = p_viewer
       and type = 'pass'
  ) then
    return false;
  end if;

  return true;
end;
$$;

create or replace function public.get_discovery_candidates(
  p_limit int default 10
)
returns table (
  profile_id uuid,
  display_name text,
  age int,
  city_name text,
  photo_path text,
  bio text,
  intention text,
  gender text
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_viewer_id uuid := auth.uid();
  v_viewer public.profiles%rowtype;
  v_viewer_city public.cities%rowtype;
  v_limit int;
begin
  if v_viewer_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_viewer from public.profiles where id = v_viewer_id;
  if not found
     or v_viewer.gender is null
     or v_viewer.interested_in is null
     or v_viewer.city_id is null then
    return;
  end if;

  select * into v_viewer_city from public.cities where id = v_viewer.city_id;
  if not found then
    return;
  end if;

  v_limit := greatest(1, least(coalesce(p_limit, 10), 50));

  return query
  select p.id,
         p.display_name,
         extract(year from age(current_date, p.birth_date))::int,
         c.name,
         photo.storage_path,
         p.bio,
         p.intention,
         p.gender
    from public.profiles p
    join public.cities c on c.id = p.city_id
    join lateral (
      select ph.storage_path
        from public.photos ph
       where ph.profile_id = p.id
       order by ph.is_main desc, ph.position, ph.created_at
       limit 1
    ) photo on true
   where p.id <> v_viewer_id
     and public.is_eligible_candidate(v_viewer_id, p.id)
     and not exists (
       select 1
         from public.likes l
        where l.liker_id = v_viewer_id
          and l.target_id = p.id
     )
   order by public.haversine_km(
              v_viewer_city.latitude,
              v_viewer_city.longitude,
              c.latitude,
              c.longitude
            ),
            random()
   limit v_limit;
end;
$$;

revoke all on function public.is_eligible_candidate(uuid, uuid) from public, anon;
revoke all on function public.get_discovery_candidates(int) from public, anon;

grant execute on function public.is_eligible_candidate(uuid, uuid) to authenticated;
grant execute on function public.get_discovery_candidates(int) to authenticated;
