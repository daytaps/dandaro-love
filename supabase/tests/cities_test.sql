begin;
select plan(5);

select results_eq(
  $$ select count(*)::int from public.cities $$,
  array[34], '34 cities seeded');

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values ('00000000-0000-0000-0000-0000000000d1', 'd@example.com', now(), now());

set local role anon;
select results_eq(
  'select count(*)::int from public.cities',
  array[0], 'anonymous cannot read cities');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';

select results_eq(
  'select count(*)::int from public.cities',
  array[34], 'authenticated can read cities');

select throws_ok(
  $$ insert into public.cities (name, country_code, latitude, longitude)
     values ('Test', 'ZA', 0, 0) $$,
  '42501', null, 'authenticated cannot write cities');

select throws_ok(
  $$ insert into public.profiles (id, display_name, birth_date, city_id)
     values ('00000000-0000-0000-0000-0000000000d1', 'D', '2000-01-01',
             '99999999-0000-0000-0000-000000000000') $$,
  '23503', null, 'city_id must reference a city');

select * from finish();
rollback;
