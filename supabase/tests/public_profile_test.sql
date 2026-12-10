begin;
select plan(6);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-000000000401', 'p1@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000402', 'p2@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000403', 'p3@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
values
 ('00000000-0000-0000-0000-000000000401', 'P1', '1996-01-01', 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000402', 'P2', '1996-01-01', 'man', 'women',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000403', 'P3', '1996-01-01', 'man', 'women',
  (select id from public.cities where name = 'Harare'));

insert into public.photos (profile_id, storage_path, is_main)
values
 ('00000000-0000-0000-0000-000000000402', '00000000-0000-0000-0000-000000000402/1.jpg', true),
 ('00000000-0000-0000-0000-000000000403', '00000000-0000-0000-0000-000000000403/1.jpg', true);

insert into public.settings (user_id, discoverable)
values ('00000000-0000-0000-0000-000000000403', false);

set local role anon;
select results_eq(
  $$ select public.can_view_profile_photo('00000000-0000-0000-0000-000000000402/1.jpg') $$,
  array[false], 'anonymous cannot view photos');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000401","role":"authenticated"}';

select results_eq(
  $$ select public.can_view_profile_photo('00000000-0000-0000-0000-000000000402/1.jpg') $$,
  array[true], 'eligible signed-in user can view a discoverable photo');

select results_eq(
  $$ select public.can_view_profile_photo('00000000-0000-0000-0000-000000000403/1.jpg') $$,
  array[false], 'hidden non-match photo denied');

reset role;
insert into public.matches (user_a, user_b)
values ('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000403');

insert into public.conversations (match_id)
select id from public.matches
 where user_a = '00000000-0000-0000-0000-000000000401'
   and user_b = '00000000-0000-0000-0000-000000000403';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000401","role":"authenticated"}';

select results_eq(
  $$ select public.can_view_profile_photo('00000000-0000-0000-0000-000000000403/1.jpg') $$,
  array[true], 'matched photo allowed even when hidden');

select results_eq(
  $$ select public.get_public_profile('00000000-0000-0000-0000-000000000402') ? 'birth_date' $$,
  array[false], 'public profile omits birth_date');

select results_eq(
  $$ select display_name from public.get_my_matches() $$,
  array['P3'::text], 'matches RPC returns the other profile');

select * from finish();
rollback;
