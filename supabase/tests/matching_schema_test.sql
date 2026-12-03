begin;
select plan(9);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-0000000000e1', 'e1@example.com', now(), now()),
 ('00000000-0000-0000-0000-0000000000e2', 'e2@example.com', now(), now()),
 ('00000000-0000-0000-0000-0000000000e3', 'e3@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date)
values
 ('00000000-0000-0000-0000-0000000000e1', 'E1', '2000-01-01'),
 ('00000000-0000-0000-0000-0000000000e2', 'E2', '2000-01-01'),
 ('00000000-0000-0000-0000-0000000000e3', 'E3', '2000-01-01');

insert into public.settings (user_id)
values ('00000000-0000-0000-0000-0000000000e1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}';

select results_eq('select count(*)::int from public.settings', array[1], 'own settings visible');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated"}';

select results_eq('select count(*)::int from public.settings', array[0], 'other settings hidden');

select throws_ok(
  $$ insert into public.settings (user_id)
     values ('00000000-0000-0000-0000-0000000000e1') $$,
  '42501', null, 'cannot insert settings for another user');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}';

select throws_ok(
  $$ insert into public.likes (liker_id, target_id, type)
     values ('00000000-0000-0000-0000-0000000000e1',
             '00000000-0000-0000-0000-0000000000e2', 'like') $$,
  '42501', null, 'direct like insert denied');

reset role;
select throws_ok(
  $$ insert into public.likes (liker_id, target_id, type)
     values ('00000000-0000-0000-0000-0000000000e1',
             '00000000-0000-0000-0000-0000000000e1', 'like') $$,
  '23514', null, 'self like rejected');

reset role;
insert into public.likes (liker_id, target_id, type)
values ('00000000-0000-0000-0000-0000000000e1',
        '00000000-0000-0000-0000-0000000000e2', 'like');

select throws_ok(
  $$ insert into public.likes (liker_id, target_id, type)
     values ('00000000-0000-0000-0000-0000000000e1',
             '00000000-0000-0000-0000-0000000000e2', 'pass') $$,
  '23505', null, 'duplicate swipe rejected');

insert into public.matches (id, user_a, user_b)
values ('20000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-0000000000e1',
        '00000000-0000-0000-0000-0000000000e2');

select throws_ok(
  $$ insert into public.matches (user_a, user_b)
     values ('00000000-0000-0000-0000-0000000000e2',
             '00000000-0000-0000-0000-0000000000e1') $$,
  '23514', null, 'match order is enforced');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000e3","role":"authenticated"}';

select results_eq(
  $$ select count(*)::int from public.matches $$,
  array[0], 'unrelated user sees no match');

select throws_ok(
  $$ insert into public.conversations (match_id)
     values ('20000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'direct conversation insert denied');

select * from finish();
rollback;
