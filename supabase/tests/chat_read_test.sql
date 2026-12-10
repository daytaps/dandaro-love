begin;
select plan(8);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-000000000621', 'e1@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000622', 'e2@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000623', 'e3@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
values
 ('00000000-0000-0000-0000-000000000621', 'Ada', '1996-01-01', 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000622', 'Bea', '1996-01-01', 'man', 'women',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000623', 'Cara', '1996-01-01', 'woman', 'men',
  (select id from public.cities where name = 'Harare'));

insert into public.matches (id, user_a, user_b)
values ('00000000-0000-0000-0000-000000000610',
        '00000000-0000-0000-0000-000000000621',
        '00000000-0000-0000-0000-000000000622');

insert into public.conversations (id, match_id)
values ('00000000-0000-0000-0000-000000000620',
        '00000000-0000-0000-0000-000000000610');

insert into public.messages (id, conversation_id, sender_id, body)
values
 ('00000000-0000-0000-0000-000000000641',
  '00000000-0000-0000-0000-000000000620',
  '00000000-0000-0000-0000-000000000622', 'From B'),
 ('00000000-0000-0000-0000-000000000642',
  '00000000-0000-0000-0000-000000000620',
  '00000000-0000-0000-0000-000000000621', 'From A');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000621","role":"authenticated"}';

select results_eq(
  $$ select unread_count from public.get_my_matches() $$,
  array[1], 'A sees one unread message');

select results_eq(
  $$ select last_message_body from public.get_my_matches() $$,
  array['From A'::text], 'match list returns the newest body');

select results_eq(
  $$ select conversation_id from public.get_my_matches() $$,
  array['00000000-0000-0000-0000-000000000620'::uuid],
  'match list returns the conversation id');

select public.mark_conversation_read('00000000-0000-0000-0000-000000000620');

select results_eq(
  $$ select unread_count from public.get_my_matches() $$,
  array[0], 'A clears the unread count');

select results_eq(
  $$ select other_profile_id, display_name
       from public.get_conversation_for_match('00000000-0000-0000-0000-000000000610') $$,
  $$ values ('00000000-0000-0000-0000-000000000622'::uuid, 'Bea'::text) $$,
  'member gets the other profile');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000623","role":"authenticated"}';

select is_empty(
  $$ select * from public.get_conversation_for_match(
       '00000000-0000-0000-0000-000000000610') $$,
  'outsider gets no conversation header');

select throws_ok(
  $$ select public.mark_conversation_read(
       '00000000-0000-0000-0000-000000000620') $$,
  'P0001', 'You are not part of this conversation.',
  'outsider cannot mark read');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000622","role":"authenticated"}';

select results_eq(
  $$ select unread_count from public.get_my_matches() $$,
  array[1], 'B still sees one unread message');

select * from finish();
rollback;
