begin;
select plan(2);

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000000001', 'user-a@example.com'),
  ('00000000-0000-0000-0000-000000000002', 'user-b@example.com');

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

select * from finish();
rollback;
