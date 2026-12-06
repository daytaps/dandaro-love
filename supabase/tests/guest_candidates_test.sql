begin;
select plan(7);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-000000000501', 'g1@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000502', 'g2@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000503', 'g3@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000504', 'g4@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000505', 'g5@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000506', 'g6@example.com', now(), now());

alter table public.profiles disable trigger enforce_profile_eligibility;

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
values
 ('00000000-0000-0000-0000-000000000501', 'Ada Lovelace', (current_date - interval '30 years')::date, 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000502', 'Bea Hidden', (current_date - interval '30 years')::date, 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000503', 'No City', (current_date - interval '30 years')::date, 'woman', 'men', null),
 ('00000000-0000-0000-0000-000000000504', 'No Photo', (current_date - interval '30 years')::date, 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000505', 'Incomplete', (current_date - interval '30 years')::date, null, null,
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000506', 'Too Young', (current_date - interval '12 years')::date, 'woman', 'men',
  (select id from public.cities where name = 'Harare'));

alter table public.profiles enable trigger enforce_profile_eligibility;

insert into public.photos (profile_id, storage_path)
select id, id::text || '/1.jpg' from public.profiles
where id <> '00000000-0000-0000-0000-000000000504';

insert into public.settings (user_id, discoverable)
values ('00000000-0000-0000-0000-000000000502', false);

set local role anon;

select results_eq(
  $$ select first_name, age, city_name
       from public.get_guest_candidates(50)
      order by first_name $$,
  $$ values ('Ada', 30, 'Harare') $$,
  'anon sees only complete, discoverable, photo-bearing adults');

select is(
  pg_get_function_result('public.get_guest_candidates(integer)'::regprocedure),
  'TABLE(first_name text, age integer, city_name text)',
  'guest RPC exposes only first name, age, and city');

select throws_ok(
  $$ select public.get_discovery_candidates(10) $$,
  '42501',
  null,
  'anon cannot call the authenticated discovery RPC');

select throws_ok(
  $$ select public.record_swipe('00000000-0000-0000-0000-000000000501', 'like') $$,
  '42501',
  null,
  'anon cannot swipe');

select is(
  (select count(*)::int from storage.objects where bucket_id = 'profile-photos'),
  0,
  'anon cannot list profile photos');

reset role;

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
select gen_random_uuid(), 'bulk' || g || '@example.com', now(), now()
from generate_series(1, 51) g;

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
select u.id,
       'Bulk ' || row_number() over (order by u.email),
       (current_date - interval '30 years')::date,
       'woman',
       'men',
       (select id from public.cities where name = 'Harare')
from auth.users u
where u.email like 'bulk%@example.com';

insert into public.photos (profile_id, storage_path)
select p.id, p.id::text || '/1.jpg'
from public.profiles p
join auth.users u on u.id = p.id
where u.email like 'bulk%@example.com';

set local role anon;

select is(
  (select count(*)::int from public.get_guest_candidates(500)),
  50,
  'over-large limit is clamped to 50');

select is(
  (select count(*)::int from public.get_guest_candidates(0)),
  1,
  'zero limit is clamped to at least one row');

select * from finish();
rollback;
