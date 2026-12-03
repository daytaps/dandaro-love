begin;
select plan(3);

select results_eq(
  $$ select public from storage.buckets where id = 'profile-photos' $$,
  array[false], 'profile-photos bucket is private');

select results_eq(
  $$ select count(*)::int from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname like 'profile_photos_%' $$,
  array[4], 'four owner-folder policies exist');

select ok(
  exists(
    select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname = 'profile_photos_select_visible'
       and qual like '%can_view_profile_photo%'
  ), 'select policy is scoped to photo visibility');

select * from finish();
rollback;
