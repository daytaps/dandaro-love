begin;
select plan(8);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000001', 'user-a@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000002', 'user-b@example.com', now(), now()),
  ('00000000-0000-0000-0000-000000000003', 'user-c@example.com', now(), null),
  ('00000000-0000-0000-0000-000000000004', 'user-d@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date)
values ('00000000-0000-0000-0000-000000000001', 'User A', '2000-01-01');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';

select results_eq(
  'select count(*)::int from public.profiles',
  array[1],
  'user A sees only their own profile'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';

select results_eq(
  'select count(*)::int from public.profiles',
  array[0],
  'user B sees no profiles belonging to others'
);

select throws_ok(
  $$ insert into public.profiles (id, display_name, birth_date)
     values ('00000000-0000-0000-0000-000000000001', 'Hacker', '2000-01-01') $$,
  '42501',
  null,
  'user B cannot insert a profile for user A'
);

select is_empty(
  $$ update public.profiles set display_name = 'Hacked'
     where id = '00000000-0000-0000-0000-000000000001'
     returning id $$,
  'user B cannot update user A profile'
);

reset role;

select throws_ok(
  $$ insert into public.profiles (id, display_name, birth_date)
     values ('00000000-0000-0000-0000-000000000003', 'Phone Only', '2000-01-01') $$,
  'P0001',
  null,
  'phone-only verified user cannot create a profile'
);

select throws_ok(
  $$ insert into public.profiles (id, display_name, birth_date)
     values ('00000000-0000-0000-0000-000000000004', 'Too Young', (now() - interval '10 years')::date) $$,
  'P0001',
  null,
  'underage user cannot create a profile'
);

select throws_ok(
  $$ insert into public.profiles (id, display_name, birth_date)
     values ('00000000-0000-0000-0000-000000000004', 'Future', '2999-01-01') $$,
  'P0001',
  null,
  'future birth date is rejected'
);

delete from auth.users where id = '00000000-0000-0000-0000-000000000001';

select results_eq(
  $$ select count(*)::int from public.profiles
     where id = '00000000-0000-0000-0000-000000000001' $$,
  array[0],
  'deleting a user cascades to their profile'
);

select * from finish();
rollback;
