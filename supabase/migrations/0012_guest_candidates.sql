create or replace function public.get_guest_candidates(
  p_limit int default 20
)
returns table (
  first_name text,
  age int,
  city_name text
)
language plpgsql
security definer
volatile
set search_path = ''
as $$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
begin
  return query
  select split_part(btrim(p.display_name), ' ', 1),
         extract(year from age(current_date, p.birth_date))::int,
         c.name
    from public.profiles p
    join public.cities c on c.id = p.city_id
   where p.city_id is not null
     and p.gender is not null
     and p.interested_in is not null
     and exists (select 1 from public.photos ph where ph.profile_id = p.id)
     and coalesce(
           (select s.discoverable from public.settings s where s.user_id = p.id),
           true
         )
     and extract(year from age(current_date, p.birth_date)) >= 18
   order by random()
   limit v_limit;
end;
$$;

revoke all on function public.get_guest_candidates(int) from public;
grant execute on function public.get_guest_candidates(int) to anon, authenticated;
