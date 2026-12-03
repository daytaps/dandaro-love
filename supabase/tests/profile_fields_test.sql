begin;
select plan(4);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values ('00000000-0000-0000-0000-0000000000a1', 'a@example.com', now(), now());

select throws_ok($$ insert into public.profiles (id, display_name, birth_date, gender)
  values ('00000000-0000-0000-0000-0000000000a1', 'A', '2000-01-01', 'robot') $$,
  '23514', null, 'invalid gender rejected');

select throws_ok($$ insert into public.profiles (id, display_name, birth_date, bio)
  values ('00000000-0000-0000-0000-0000000000a1', 'A', '2000-01-01', repeat('x', 501)) $$,
  '23514', null, 'bio over 500 rejected');

select throws_ok($$ insert into public.profiles (id, display_name, birth_date)
  values ('00000000-0000-0000-0000-0000000000a1', '   ', '2000-01-01') $$,
  '23514', null, 'blank display name rejected');

insert into public.profiles (id, display_name, birth_date, gender, interested_in, intention, city_id, bio)
values ('00000000-0000-0000-0000-0000000000a1', 'A', '2000-01-01', 'woman', 'men', 'long_term',
        (select id from public.cities where name = 'Harare'), 'Hello');

select results_eq(
  $$ select gender from public.profiles where id = '00000000-0000-0000-0000-0000000000a1' $$,
  array['woman'::text], 'valid fields stored');

select * from finish();
rollback;
