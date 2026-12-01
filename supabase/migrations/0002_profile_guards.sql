create or replace function public.enforce_profile_eligibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone_confirmed_at timestamptz;
  v_email_confirmed_at timestamptz;
begin
  if new.birth_date > (now() - interval '18 years')::date then
    raise exception 'Profile owner must be at least 18 years old.' using errcode = 'P0001';
  end if;

  select u.phone_confirmed_at, u.email_confirmed_at
    into v_phone_confirmed_at, v_email_confirmed_at
    from auth.users u
    where u.id = new.id;

  if v_phone_confirmed_at is null or v_email_confirmed_at is null then
    raise exception 'Profile owner must verify both phone and email.' using errcode = 'P0001';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists enforce_profile_eligibility on public.profiles;
create trigger enforce_profile_eligibility
  before insert or update on public.profiles
  for each row execute function public.enforce_profile_eligibility();
