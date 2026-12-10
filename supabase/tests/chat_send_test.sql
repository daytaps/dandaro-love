begin;
select plan(12);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-000000000611', 'd1@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000612', 'd2@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000613', 'd3@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
values
 ('00000000-0000-0000-0000-000000000611', 'Ada', '1996-01-01', 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000612', 'Bea', '1996-01-01', 'man', 'women',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000613', 'Cara', '1996-01-01', 'woman', 'men',
  (select id from public.cities where name = 'Harare'));

insert into public.matches (id, user_a, user_b)
values ('00000000-0000-0000-0000-000000000610',
        '00000000-0000-0000-0000-000000000611',
        '00000000-0000-0000-0000-000000000612');

insert into public.conversations (id, match_id)
values ('00000000-0000-0000-0000-000000000620',
        '00000000-0000-0000-0000-000000000610');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000611","role":"authenticated"}';

select results_eq(
  $$ select body from public.send_message(
       '00000000-0000-0000-0000-000000000620',
       '  Hello  ',
       '00000000-0000-0000-0000-000000000640') $$,
  array['Hello'::text], 'body is trimmed and returned');

select results_eq(
  $$ select count(*)::int from public.messages
      where conversation_id = '00000000-0000-0000-0000-000000000620' $$,
  array[1], 'one message stored');

select results_eq(
  $$ select count(*)::int from public.conversation_reads
      where user_id = '00000000-0000-0000-0000-000000000611' $$,
  array[1], 'sender read marker written');

select results_eq(
  $$ select body from public.send_message(
       '00000000-0000-0000-0000-000000000620',
       'Different',
       '00000000-0000-0000-0000-000000000640') $$,
  array['Hello'::text], 'retry with the same id returns the first row');

select results_eq(
  $$ select count(*)::int from public.messages
      where conversation_id = '00000000-0000-0000-0000-000000000620' $$,
  array[1], 'retry creates no duplicate');

select throws_ok(
  $$ select public.send_message(
       '00000000-0000-0000-0000-000000000620', '', gen_random_uuid()) $$,
  'P0001', 'Enter a message.', 'empty body rejected');

select throws_ok(
  $$ select public.send_message(
       '00000000-0000-0000-0000-000000000620', E' \t\n ', gen_random_uuid()) $$,
  'P0001', 'Enter a message.', 'whitespace-only body rejected');

select throws_ok(
  $$ select public.send_message(
       '00000000-0000-0000-0000-000000000620',
       repeat('a', 2001),
       gen_random_uuid()) $$,
  'P0001', 'Messages can be up to 2000 characters.', 'oversized body rejected');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000613","role":"authenticated"}';

select throws_ok(
  $$ select public.send_message(
       '00000000-0000-0000-0000-000000000620',
       'Hi',
       gen_random_uuid()) $$,
  'P0001', 'You are not part of this conversation.',
  'outsider cannot send');

select results_eq(
  $$ select count(*)::int from public.messages
      where conversation_id = '00000000-0000-0000-0000-000000000620' $$,
  array[0], 'outsider sees no messages');

reset role;
set local role anon;
select throws_ok(
  $$ select public.send_message(
       '00000000-0000-0000-0000-000000000620', 'Hi', gen_random_uuid()) $$,
  '42501', null, 'anon cannot send');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000611","role":"authenticated"}';

select public.send_message(
  '00000000-0000-0000-0000-000000000620', 'm' || g, gen_random_uuid())
from generate_series(1, 29) g;

select throws_ok(
  $$ select public.send_message(
       '00000000-0000-0000-0000-000000000620',
       'one too many',
       gen_random_uuid()) $$,
  'P0001',
  'You are sending messages too quickly. Try again in a moment.',
  '31st message within a minute is blocked');

select * from finish();
rollback;
