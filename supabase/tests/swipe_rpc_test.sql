begin;
select plan(10);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-000000000201', 's1@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000202', 's2@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000203', 's3@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000204', 's4@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000205', 's5@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
select id, 'S' || right(id::text, 1), '1996-01-01',
       case when id = '00000000-0000-0000-0000-000000000201' then 'woman' else 'man' end,
       case when id = '00000000-0000-0000-0000-000000000201' then 'men' else 'women' end,
       (select id from public.cities where name = 'Harare')
from auth.users where email like 's%@example.com';

insert into public.photos (profile_id, storage_path)
select id, id::text || '/1.jpg' from public.profiles where id::text like '00000000-0000-0000-0000-0000000002%';

insert into public.settings (user_id, discoverable)
values ('00000000-0000-0000-0000-000000000204', false);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000201","role":"authenticated"}';

select results_eq(
  $$ select (public.record_swipe('00000000-0000-0000-0000-000000000202', 'like')->>'matched')::boolean $$,
  array[false], 'one-way like is not a match');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000202","role":"authenticated"}';

select results_eq(
  $$ select (public.record_swipe('00000000-0000-0000-0000-000000000201', 'like')->>'matched')::boolean $$,
  array[true], 'mutual like matches');

select results_eq(
  $$ select count(*)::int from public.conversations $$,
  array[1], 'match creates one conversation');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000201","role":"authenticated"}';

select throws_ok(
  $$ select public.record_swipe('00000000-0000-0000-0000-000000000202', 'like') $$,
  'P0001', null, 'duplicate swipe rejected');

select results_eq(
  $$ select (public.record_swipe('00000000-0000-0000-0000-000000000203', 'pass')->>'matched')::boolean $$,
  array[false], 'pass records no match');

select results_eq(
  $$ select type from public.likes
      where liker_id = '00000000-0000-0000-0000-000000000201'
        and target_id = '00000000-0000-0000-0000-000000000203' $$,
  array['pass'::text], 'pass row stored');

select results_eq(
  $$ select (public.record_swipe('00000000-0000-0000-0000-000000000204', 'like')->>'stale')::boolean $$,
  array[true], 'hidden target returns stale');

select is_empty(
  $$ select 1 from public.likes
      where liker_id = '00000000-0000-0000-0000-000000000201'
        and target_id = '00000000-0000-0000-0000-000000000204' $$,
  'stale swipe writes no like');

reset role;

-- daily like cap: user 301 already has 200 likes today
insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
select ('00000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid,
       'r' || g || '@example.com', now(), now()
from generate_series(301, 502) g;

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
select u.id,
       'R' || right(u.id::text, 3),
       '1996-01-01',
       case when u.id = ('00000000-0000-0000-0000-' || lpad('301', 12, '0'))::uuid
            then 'woman' else 'man' end,
       case when u.id = ('00000000-0000-0000-0000-' || lpad('301', 12, '0'))::uuid
            then 'men' else 'women' end,
       (select id from public.cities where name = 'Harare')
from auth.users u
where u.email like 'r%@example.com';

insert into public.photos (profile_id, storage_path)
select id, id::text || '/1.jpg' from public.profiles
where id in (
  select ('00000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid
  from generate_series(301, 502) g
);

insert into public.likes (liker_id, target_id, type)
select ('00000000-0000-0000-0000-' || lpad('301', 12, '0'))::uuid,
       ('00000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid,
       'like'
from generate_series(302, 501) g;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000301","role":"authenticated"}';

select throws_ok(
  $$ select public.record_swipe(
       ('00000000-0000-0000-0000-' || lpad('502', 12, '0'))::uuid, 'like') $$,
  'P0001', 'Daily like limit reached.', 'like over the daily cap rejected');

select results_eq(
  $$ select (public.record_swipe(
       ('00000000-0000-0000-0000-' || lpad('502', 12, '0'))::uuid, 'pass')->>'matched')::boolean $$,
  array[false], 'pass still allowed after the cap');

select * from finish();
rollback;
