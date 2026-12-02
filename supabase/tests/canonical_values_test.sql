begin;
select plan(6);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values ('00000000-0000-0000-0000-0000000000c1', 'c@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date, intention)
values ('00000000-0000-0000-0000-0000000000c1', 'C', '2000-01-01', 'short_term');

select lives_ok(
  $$ update public.profiles set intention = 'friends'
      where id = '00000000-0000-0000-0000-0000000000c1' $$,
  'friends intention accepted');

select throws_ok(
  $$ update public.profiles set intention = 'dating'
      where id = '00000000-0000-0000-0000-0000000000c1' $$,
  '23514', null, 'legacy dating intention rejected');

select lives_ok(
  $$ update public.profiles set gender = 'nonbinary'
      where id = '00000000-0000-0000-0000-0000000000c1' $$,
  'nonbinary gender accepted');

select throws_ok(
  $$ update public.profiles set gender = 'non_binary'
      where id = '00000000-0000-0000-0000-0000000000c1' $$,
  '23514', null, 'legacy non_binary gender rejected');

insert into public.photos (id, profile_id, storage_path, position)
values ('10000000-0000-0000-0000-0000000000c1',
        '00000000-0000-0000-0000-0000000000c1', 'c1/1.jpg', 0);

select results_eq(
  $$ select is_main from public.photos
      where id = '10000000-0000-0000-0000-0000000000c1' $$,
  array[true], 'first photo becomes main');

insert into public.photos (id, profile_id, storage_path, position)
values ('10000000-0000-0000-0000-0000000000c2',
        '00000000-0000-0000-0000-0000000000c1', 'c1/2.jpg', 1);

select results_eq(
  $$ select is_main from public.photos
      where id = '10000000-0000-0000-0000-0000000000c2' $$,
  array[false], 'second photo is not main');

select * from finish();
rollback;
