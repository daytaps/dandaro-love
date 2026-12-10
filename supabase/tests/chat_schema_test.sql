begin;
select plan(8);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-000000000601', 'c1@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000602', 'c2@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000603', 'c3@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
values
 ('00000000-0000-0000-0000-000000000601', 'Ada', '1996-01-01', 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000602', 'Bea', '1996-01-01', 'man', 'women',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000603', 'Cara', '1996-01-01', 'woman', 'men',
  (select id from public.cities where name = 'Harare'));

insert into public.matches (id, user_a, user_b)
values ('00000000-0000-0000-0000-000000000610',
        '00000000-0000-0000-0000-000000000601',
        '00000000-0000-0000-0000-000000000602');

insert into public.conversations (id, match_id)
values ('00000000-0000-0000-0000-000000000620',
        '00000000-0000-0000-0000-000000000610');

insert into public.messages (id, conversation_id, sender_id, body)
values ('00000000-0000-0000-0000-000000000630',
        '00000000-0000-0000-0000-000000000620',
        '00000000-0000-0000-0000-000000000601',
        'Hello');

select has_column('public', 'conversations', 'last_message_at',
  'conversations tracks last activity');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000601","role":"authenticated"}';
select results_eq(
  $$ select count(*)::int from public.messages $$,
  array[1], 'sender reads the message');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000602","role":"authenticated"}';
select results_eq(
  $$ select count(*)::int from public.messages $$,
  array[1], 'other member reads the message');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000603","role":"authenticated"}';
select results_eq(
  $$ select count(*)::int from public.messages $$,
  array[0], 'outsider reads no message');

reset role;
set local role anon;
select throws_ok(
  $$ select count(*) from public.messages $$,
  '42501', null, 'anon cannot read messages');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000601","role":"authenticated"}';
select throws_ok(
  $$ insert into public.messages (id, conversation_id, sender_id, body)
     values ('00000000-0000-0000-0000-000000000631',
             '00000000-0000-0000-0000-000000000620',
             '00000000-0000-0000-0000-000000000601', 'Direct') $$,
  '42501', null, 'authenticated cannot insert directly');

reset role;
select throws_ok(
  $$ insert into public.messages (id, conversation_id, sender_id, body)
     values ('00000000-0000-0000-0000-000000000632',
             '00000000-0000-0000-0000-000000000620',
             '00000000-0000-0000-0000-000000000601', E' \t\n ') $$,
  '23514', null, 'whitespace-only body fails the table check');

select is(
  (select count(*)::int from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'),
  1, 'messages is in the realtime publication');

select * from finish();
rollback;
