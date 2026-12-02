alter table public.profiles
  drop constraint profiles_intention_check;

update public.profiles
   set intention = case intention
                     when 'dating' then 'short_term'
                     when 'friendship' then 'friends'
                     when 'unsure' then 'figuring_out'
                     else intention
                   end
 where intention in ('dating', 'friendship', 'unsure');

alter table public.profiles
  add constraint profiles_intention_check
  check (intention in ('long_term', 'short_term', 'friends', 'figuring_out'));

update public.photos p
   set is_main = true
  from (
    select distinct on (ph.profile_id) ph.id
      from public.photos ph
     where not exists (
             select 1
               from public.photos m
              where m.profile_id = ph.profile_id
                and m.is_main
           )
     order by ph.profile_id, ph.position, ph.created_at
  ) pick
 where p.id = pick.id;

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
  if (select count(*) from public.photos where profile_id = new.profile_id) = 0 then
    new.is_main := true;
  end if;
  return new;
end;
$$;
