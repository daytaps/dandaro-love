begin;
select plan(7);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-0000000000b1', 'a@example.com', now(), now()),
 ('00000000-0000-0000-0000-0000000000b2', 'b@example.com', now(), now()),
 ('00000000-0000-0000-0000-0000000000b3', 'c@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date)
values ('00000000-0000-0000-0000-0000000000b1', 'A', '2000-01-01'),
       ('00000000-0000-0000-0000-0000000000b2', 'B', '2000-01-01'),
       ('00000000-0000-0000-0000-0000000000b3', 'C', '2000-01-01');

insert into public.photos (id, profile_id, storage_path, position, is_main)
values
 ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'b1/1.jpg', 0, true),
 ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'b1/2.jpg', 1, false),
 ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000b1', 'b1/3.jpg', 2, false),
 ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000b1', 'b1/4.jpg', 3, false),
 ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000b1', 'b1/5.jpg', 4, false),
 ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000000b1', 'b1/6.jpg', 5, false);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';

select results_eq('select count(*)::int from public.photos', array[6], 'A sees own photos');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';

select results_eq('select count(*)::int from public.photos', array[0], 'B sees no photos');

select throws_ok(
  $$ insert into public.photos (id, profile_id, storage_path, position)
     values ('10000000-0000-0000-0000-000000000099','00000000-0000-0000-0000-0000000000b3','b3/x.jpg',0) $$,
  '42501', null, 'B cannot insert photos for another user');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}';

select throws_ok(
  $$ update public.photos set is_main = true where id = '10000000-0000-0000-0000-000000000002' $$,
  '23505', null, 'two main photos rejected');

select throws_ok(
  $$ insert into public.photos (id, profile_id, storage_path, position)
     values ('10000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-0000000000b1','b1/7.jpg',6) $$,
  'P0001', null, 'seventh photo rejected');

select public.delete_photo('10000000-0000-0000-0000-000000000001');

select results_eq(
  $$ select count(*)::int from public.photos
     where profile_id = '00000000-0000-0000-0000-0000000000b1' and is_main $$,
  array[1], 'deleting main promotes another photo');

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000b1';

select results_eq(
  $$ select count(*)::int from public.photos
     where profile_id = '00000000-0000-0000-0000-0000000000b1' $$,
  array[0], 'deleting a profile cascades photos');

select * from finish();
rollback;
