begin;
select plan(7);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
select ('00000000-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid,
       'd' || g || '@example.com', now(), now()
from generate_series(1, 11) g;

-- a1 viewer: woman interested in men, Harare
-- a2, a3 eligible men in Harare
-- a4 man in Cape Town (far, short_term)
-- a5 eligible man but hidden
-- a6 woman in Harare (wrong mutual gender)
-- a7 man in Harare with no photo
-- a8 man in Harare who passed a1
-- a9 man in Harare already liked by a1
-- a10 man in Harare with short_term intention

insert into public.profiles (id, display_name, birth_date, gender, interested_in, intention, city_id)
select u.id,
       'D' || u.id::text,
       '1996-01-01',
       case when u.id = '00000000-0000-0000-0000-000000000101' then 'woman'
            when u.id = '00000000-0000-0000-0000-000000000106' then 'woman'
            when u.id = '00000000-0000-0000-0000-000000000111' then null
            else 'man' end,
       case when u.id = '00000000-0000-0000-0000-000000000101' then 'men'
            when u.id = '00000000-0000-0000-0000-000000000106' then 'everyone'
            when u.id = '00000000-0000-0000-0000-000000000111' then null
            else 'women' end,
       case when u.id = '00000000-0000-0000-0000-000000000104' then 'short_term'
            when u.id = '00000000-0000-0000-0000-000000000110' then 'short_term'
            else 'long_term' end,
       (select id from public.cities where name = case
          when u.id = '00000000-0000-0000-0000-000000000104' then 'Cape Town'
          when u.id = '00000000-0000-0000-0000-000000000111' then null
          else 'Harare' end)
from auth.users u
where u.email like 'd%@example.com';

insert into public.photos (profile_id, storage_path)
select id, id::text || '/1.jpg' from public.profiles
where id <> '00000000-0000-0000-0000-000000000107';

insert into public.settings (user_id, discoverable)
values ('00000000-0000-0000-0000-000000000105', false);

insert into public.likes (liker_id, target_id, type)
values ('00000000-0000-0000-0000-000000000108', '00000000-0000-0000-0000-000000000101', 'pass'),
       ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000109', 'like');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}';

select results_eq(
  $$ select profile_id from public.get_discovery_candidates(10) order by profile_id $$,
  array['00000000-0000-0000-0000-000000000102'::uuid,
        '00000000-0000-0000-0000-000000000103'::uuid,
        '00000000-0000-0000-0000-000000000110'::uuid],
  'defaults exclude far, hidden, no-photo, wrong-gender, passed, and decided profiles');

select results_eq(
  $$ select distinct city_name from public.get_discovery_candidates(10) $$,
  array['Harare'::text],
  'default 50 km keeps only the same city');

reset role;
insert into public.settings (user_id, max_distance_km)
values ('00000000-0000-0000-0000-000000000101', null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}';

select results_eq(
  $$ select count(*)::int from public.get_discovery_candidates(10) $$,
  array[4], 'null distance means any distance');

select results_eq(
  $$ select city_name from public.get_discovery_candidates(10) limit 1 $$,
  array['Harare'::text], 'nearer city comes first');

reset role;
update public.settings set intention = 'long_term'
where user_id = '00000000-0000-0000-0000-000000000101';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}';

select results_eq(
  $$ select count(*)::int from public.get_discovery_candidates(10) $$,
  array[2], 'intention filter removes short_term profiles');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000111","role":"authenticated"}';

select is_empty(
  $$ select * from public.get_discovery_candidates(10) $$,
  'viewer with incomplete profile gets no deck');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok(
  $$ select * from public.get_discovery_candidates(10) $$,
  '42501', null, 'anonymous call rejected');

select * from finish();
rollback;
