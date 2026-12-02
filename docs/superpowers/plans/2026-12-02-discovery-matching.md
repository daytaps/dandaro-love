# Discovery & Matching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the profile app into a dating app with a city-filtered discovery deck, like/pass swipes, mutual matches, a conversation shell, and a matches tab.

**Architecture:** Six new SQL migrations add canonical values, cities, settings, likes, matches, conversations, eligibility and swipe RPCs, and path-scoped photo visibility. A thin TypeScript client layer maps RPCs into typed cards and settings. Expo Router switches from a single stack to three tabs (Discover, Matches, Profile), with filters and detail routes hidden from the tab bar.

**Tech Stack:** Expo SDK 58 (React Native, TypeScript, Expo Router), Supabase Postgres/RLS/RPC/Storage, Jest (`jest-expo`, RNTL v14), pgTAP via local Supabase.

**Spec:** `docs/superpowers/specs/2026-12-02-discovery-matching-design.md`

## Global Constraints

- Minimum age 18 and dual phone+email verification stay enforced by `0002_profile_guards.sql`; do not weaken them.
- Photos stay in the private `profile-photos` bucket. Signed URLs expire after 3600 seconds. Never use public URLs.
- en-GB UI copy.
- No GPS, push notifications, undo/rewind, super likes, or likes-you list in this plan.
- Discovery batch size is 10. Likes are capped at 200 per user per UTC day. Passes are uncapped.
- A profile needs `city_id`, `gender`, `interested_in`, and at least one photo to appear in discovery.
- Do not edit migrations `0001`–`0005`; they are applied locally and on hosted. Add `0006` onward.
- Routes live in the root `app/` directory.
- Use Jest with mocked Supabase for client units; use pgTAP for database behaviour.
- RNTL v14: `render` and `fireEvent` are async. Always `await` them.
- Run commands with `workdir` at `D:\dandaro-love`.
- Truthful errors. Never log secrets or tokens.

## Review Focus

These failure modes are implied by the spec but not fully pinned by any single test. Each is pinned in the task named.

1. A swipe on a stale card (target hid, passed the viewer, or became ineligible) must write nothing and let the client advance. (Tasks 5, 8, 12)
2. A direct client insert into `likes` must fail so the daily cap and match transaction cannot be bypassed. (Task 3)
3. A profile with photos but no `is_main` must still show a photo in the deck. (Tasks 1, 4)
4. A missing settings row must use defaults, while a viewer missing `gender`, `interested_in`, or `city_id` must get a prompt, not an empty deck loop. (Tasks 4, 7, 12)
5. Anonymous users and signed-in users who are not eligible viewers must not sign or list arbitrary bucket objects. (Task 6)

---

### Task 1: Canonical values and first-photo main

**Files:**
- Create: `supabase/migrations/0006_canonical_values.sql`
- Test: `supabase/tests/canonical_values_test.sql`

**Interfaces:**
- Produces: intention check accepts `long_term`, `short_term`, `friends`, `figuring_out`; gender accepts `woman`, `man`, `nonbinary`, `other`, `prefer_not_to_say`; `enforce_photo_limit` sets `is_main = true` on a profile's first photo; existing photos with no main get one.

- [ ] **Step 1: Write the failing pgTAP test**

```sql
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — `dating` is still accepted and the first photo stays non-main.

- [ ] **Step 3: Write `supabase/migrations/0006_canonical_values.sql`**

Include:

1. Update `profiles.intention` mapping `dating` to `short_term`, `friendship` to `friends`, `unsure` to `figuring_out`.
2. Drop constraint `profiles_intention_check`; add it again with `check (intention in ('long_term', 'short_term', 'friends', 'figuring_out'))`.
3. Backfill one main photo per profile that has photos and no main, choosing the lowest `(position, created_at)`.
4. `create or replace function public.enforce_photo_limit()` with the existing 6-photo rule plus `new.is_main := true` when the profile currently has zero photos.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (6 assertions).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0006_canonical_values.sql supabase/tests/canonical_values_test.sql
git commit -m "fix: align discovery field values and first-photo main"
```

---

### Task 2: Cities and profile city_id

**Files:**
- Create: `supabase/migrations/0007_cities.sql`
- Test: `supabase/tests/cities_test.sql`

**Interfaces:**
- Produces: `public.cities(id uuid, name text, country_code char(2), latitude double precision, longitude double precision)`; 34 seeded rows; `profiles.city_id uuid references cities(id)`; old `profiles.city` dropped.

- [ ] **Step 1: Write the failing pgTAP test**

```sql
begin;
select plan(5);

select results_eq(
  $$ select count(*)::int from public.cities $$,
  array[34], '34 cities seeded');

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values ('00000000-0000-0000-0000-0000000000d1', 'd@example.com', now(), now());

set local role anon;
select results_eq(
  'select count(*)::int from public.cities',
  array[0], 'anonymous cannot read cities');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}';

select results_eq(
  'select count(*)::int from public.cities',
  array[34], 'authenticated can read cities');

select throws_ok(
  $$ insert into public.cities (name, country_code, latitude, longitude)
     values ('Test', 'ZA', 0, 0) $$,
  '42501', null, 'authenticated cannot write cities');

select throws_ok(
  $$ insert into public.profiles (id, display_name, birth_date, city_id)
     values ('00000000-0000-0000-0000-0000000000d1', 'D', '2000-01-01',
             '99999999-0000-0000-0000-000000000000') $$,
  '23503', null, 'city_id must reference a city');

select * from finish();
rollback;
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — relation `public.cities` does not exist.

- [ ] **Step 3: Write `supabase/migrations/0007_cities.sql`**

Create the table, unique index on `(lower(name), country_code)`, RLS with an authenticated select policy only, and seed these rows (name, country, latitude, longitude):

```text
Johannesburg, ZA, -26.2041, 28.0473
Pretoria, ZA, -25.7479, 28.2293
Cape Town, ZA, -33.9249, 18.4241
Durban, ZA, -29.8587, 31.0218
Gqeberha, ZA, -33.9608, 25.6022
Bloemfontein, ZA, -29.0852, 26.1596
East London, ZA, -33.0198, 27.9039
Polokwane, ZA, -23.9045, 29.4689
Mbombela, ZA, -25.4753, 30.9694
Kimberley, ZA, -28.7282, 24.7499
Rustenburg, ZA, -25.6544, 27.2559
Pietermaritzburg, ZA, -29.6006, 30.3794
Harare, ZW, -17.8252, 31.0335
Bulawayo, ZW, -20.1325, 28.6265
Mutare, ZW, -18.9707, 32.6709
Gweru, ZW, -19.4500, 29.8167
Masvingo, ZW, -20.0637, 30.8277
Victoria Falls, ZW, -17.9243, 25.8572
Lusaka, ZM, -15.3875, 28.3228
Ndola, ZM, -12.9587, 28.6366
Kitwe, ZM, -12.8024, 28.2132
Livingstone, ZM, -17.8419, 25.8544
Gaborone, BW, -24.6282, 25.9231
Francistown, BW, -21.1661, 27.5144
Windhoek, NA, -22.5609, 17.0658
Swakopmund, NA, -22.6792, 14.5272
Maputo, MZ, -25.9692, 32.5732
Beira, MZ, -19.8437, 34.8389
Other (South Africa), ZA, -30.5595, 22.9375
Other (Zimbabwe), ZW, -19.0154, 29.1549
Other (Zambia), ZM, -13.1339, 27.8493
Other (Botswana), BW, -22.3285, 24.6849
Other (Namibia), NA, -22.9576, 18.4904
Other (Mozambique), MZ, -18.6657, 35.5296
```

Add `profiles.city_id uuid references public.cities(id)`. Backfill: trim, lowercase, strip a trailing `, <country name>`, map `port elizabeth` to `Gqeberha`; match exact city name. Map remaining non-empty values to that country's `Other (...)` row when the text contains `south africa`, `zimbabwe`, `zambia`, `botswana`, `namibia`, or `mozambique`. Then drop `profiles.city`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (5 assertions).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0007_cities.sql supabase/tests/cities_test.sql
git commit -m "feat: add cities and profile city_id"
```

---

### Task 3: Settings, likes, matches, and conversations

**Files:**
- Create: `supabase/migrations/0008_matching_schema.sql`
- Test: `supabase/tests/matching_schema_test.sql`

**Interfaces:**
- Produces: tables `settings`, `likes`, `matches`, `conversations` with RLS described in spec §7. `likes` has no client insert policy. `matches` and `conversations` have no client write policy.

- [ ] **Step 1: Write the failing pgTAP test**

```sql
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — relation `public.settings` does not exist.

- [ ] **Step 3: Write `supabase/migrations/0008_matching_schema.sql`**

Implement exactly the columns, checks, indexes, and RLS from spec §7. Use `auth.uid() = user_id` for settings, `auth.uid() = liker_id` for likes select only, and match membership for `matches` and `conversations`. Add an index on `likes(target_id)` and another on `matches(user_b)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (9 assertions).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0008_matching_schema.sql supabase/tests/matching_schema_test.sql
git commit -m "feat: add settings, likes, matches and conversations"
```

---

### Task 4: Eligibility helper and discovery candidates RPC

**Files:**
- Create: `supabase/migrations/0009_discovery_rpc.sql`
- Test: `supabase/tests/discovery_rpc_test.sql`

**Interfaces:**
- Produces: `public.haversine_km(double precision, double precision, double precision, double precision) returns double precision`; `public.is_eligible_candidate(p_viewer uuid, p_target uuid) returns boolean`; `public.get_discovery_candidates(p_limit int default 10)` returning `table(profile_id uuid, display_name text, age int, city_name text, photo_path text, bio text, intention text, gender text)`.

- [ ] **Step 1: Write the failing pgTAP test**

```sql
begin;
select plan(7);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
select ('00000000-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid,
       'd' || g || '@example.com', now(), now()
from generate_series(1, 11) g;

-- a1 viewer: woman interested in men, Harare
-- a2, a3 eligible men in Harare
-- a4 man in Cape Town (far)
-- a5 eligible man but hidden
-- a6 woman in Harare (wrong mutual gender)
-- a7 man in Harare with no photo
-- a8 man in Harare who passed a1
-- a9 man in Harare already liked by a1
-- a10 man in Harare with short_term intention

insert into public.profiles (id, display_name, birth_date, gender, interested_in, intention, city_id)
select u.id,
       'D' || u.id::text,
       '1996-01-01',
       case when u.id = '00000000-0000-0000-0000-000000000101' then 'woman'
            when u.id = '00000000-0000-0000-0000-000000000111' then null
            else 'man' end,
       case when u.id = '00000000-0000-0000-0000-000000000101' then 'men'
            when u.id = '00000000-0000-0000-0000-000000000106' then 'everyone'
            when u.id = '00000000-0000-0000-0000-000000000111' then null
            else 'women' end,
       case when u.id = '00000000-0000-0000-0000-000000000110' then 'short_term' else 'long_term' end,
       (select id from public.cities where name = case
          when u.id = '00000000-0000-0000-0000-000000000104' then 'Cape Town'
          when u.id = '00000000-0000-0000-0000-000000000111' then null
          else 'Harare' end)
from auth.users u
where u.email like 'd%@example.com';

insert into public.photos (profile_id, storage_path)
select id, id::text || '/1.jpg' from public.profiles
where id <> '00000000-0000-0000-0000-000000000107';

insert into public.settings (user_id, discoverable)
values ('00000000-0000-0000-0000-000000000105', false);

insert into public.likes (liker_id, target_id, type)
values ('00000000-0000-0000-0000-000000000108', '00000000-0000-0000-0000-000000000101', 'pass'),
       ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000109', 'like');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}';

select results_eq(
  $$ select profile_id from public.get_discovery_candidates(10) order by profile_id $$,
  array['00000000-0000-0000-0000-000000000102'::uuid,
        '00000000-0000-0000-0000-000000000103'::uuid,
        '00000000-0000-0000-0000-000000000110'::uuid],
  'defaults exclude far, hidden, no-photo, wrong-gender, passed, and decided profiles');

select results_eq(
  $$ select distinct city_name from public.get_discovery_candidates(10) $$,
  array['Harare'::text],
  'default 50 km keeps only the same city');

reset role;
insert into public.settings (user_id, max_distance_km)
values ('00000000-0000-0000-0000-000000000101', null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}';

select results_eq(
  $$ select count(*)::int from public.get_discovery_candidates(10) $$,
  array[4], 'null distance means any distance');

select results_eq(
  $$ select city_name from public.get_discovery_candidates(10) limit 1 $$,
  array['Harare'::text], 'nearer city comes first');

reset role;
update public.settings set intention = 'long_term'
where user_id = '00000000-0000-0000-0000-000000000101';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}';

select results_eq(
  $$ select count(*)::int from public.get_discovery_candidates(10) $$,
  array[2], 'intention filter removes short_term profiles');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000111","role":"authenticated"}';

select is_empty(
  $$ select * from public.get_discovery_candidates(10) $$,
  'viewer with incomplete profile gets no deck');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok(
  $$ select * from public.get_discovery_candidates(10) $$,
  '42501', null, 'anonymous call rejected');

select * from finish();
rollback;
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — function `get_discovery_candidates` does not exist.

- [ ] **Step 3: Write `supabase/migrations/0009_discovery_rpc.sql`**

1. `haversine_km` uses the standard 6371 km Earth radius and returns `double precision`.
2. `is_eligible_candidate(p_viewer, p_target)` is `security definer`, `stable`, `set search_path = ''`, returns false when either id is null or equal. It returns true only when the target:
   - has `gender`, `interested_in`, `city_id`, and at least one photo;
   - is discoverable (`coalesce(settings.discoverable, true)`);
   - matches the viewer's `interested_in` (`everyone` allows any gender; otherwise `women`/`men` map to `woman`/`man`);
   - is reachable by the viewer's gender: target `interested_in = 'everyone'`, or `women` with viewer `woman`, or `men` with viewer `man`;
   - has age between the viewer's settings values, defaulting to 18–99 when no settings row;
   - is within the viewer's `max_distance_km` when that value is not null, defaulting to 50 km when no settings row;
   - matches the viewer's intention filter when not null;
   - has not passed the viewer.
3. `get_discovery_candidates(p_limit int default 10)` is `security definer`, `stable`, requires `auth.uid()`, returns early with no rows when the viewer lacks `gender`, `interested_in`, or `city_id`, and returns the columns above. Exclude the viewer and anyone the viewer already liked or passed. Join the main photo as `coalesce(is_main, ordered first)`: `order by is_main desc, position, created_at limit 1`. Order by distance ascending then `random()`. Clamp the limit to `1..50`.
4. `grant execute` to `authenticated` for both public functions.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (7 assertions).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0009_discovery_rpc.sql supabase/tests/discovery_rpc_test.sql
git commit -m "feat: add discovery eligibility and candidates RPC"
```

---

### Task 5: Swipe RPC, daily cap, and match transaction

**Files:**
- Create: `supabase/migrations/0010_swipe_rpc.sql`
- Test: `supabase/tests/swipe_rpc_test.sql`

**Interfaces:**
- Produces: `public.record_swipe(p_target uuid, p_type text) returns jsonb` with keys `matched`, `match_id`, `stale`. Only writer to `likes`, `matches`, and `conversations`.

- [ ] **Step 1: Write the failing pgTAP test**

```sql
begin;
select plan(8);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-000000000201', 's1@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000202', 's2@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000203', 's3@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000204', 's4@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000205', 's5@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
select id, 'S' || right(id::text, 1), '1996-01-01',
       case when id = '00000000-0000-0000-0000-000000000201' then 'woman' else 'man' end,
       case when id = '00000000-0000-0000-0000-000000000201' then 'men' else 'women' end,
       (select id from public.cities where name = 'Harare')
from auth.users where email like 's%@example.com';

insert into public.photos (profile_id, storage_path)
select id, id::text || '/1.jpg' from public.profiles where id::text like '00000000-0000-0000-0000-0000000002%';

insert into public.settings (user_id, discoverable)
values ('00000000-0000-0000-0000-000000000204', false);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000201","role":"authenticated"}';

select results_eq(
  $$ select (public.record_swipe('00000000-0000-0000-0000-000000000202', 'like')->>'matched')::boolean $$,
  array[false], 'one-way like is not a match');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000202","role":"authenticated"}';

select results_eq(
  $$ select (public.record_swipe('00000000-0000-0000-0000-000000000201', 'like')->>'matched')::boolean $$,
  array[true], 'mutual like matches');

select results_eq(
  $$ select count(*)::int from public.conversations $$,
  array[1], 'match creates one conversation');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000201","role":"authenticated"}';

select throws_ok(
  $$ select public.record_swipe('00000000-0000-0000-0000-000000000202', 'like') $$,
  'P0001', null, 'duplicate swipe rejected');

select results_eq(
  $$ select (public.record_swipe('00000000-0000-0000-0000-000000000203', 'pass')->>'matched')::boolean $$,
  array[false], 'pass records no match');

select results_eq(
  $$ select type from public.likes
      where liker_id = '00000000-0000-0000-0000-000000000201'
        and target_id = '00000000-0000-0000-0000-000000000203' $$,
  array['pass'::text], 'pass row stored');

select results_eq(
  $$ select (public.record_swipe('00000000-0000-0000-0000-000000000204', 'like')->>'stale')::boolean $$,
  array[true], 'hidden target returns stale');

select is_empty(
  $$ select 1 from public.likes
      where liker_id = '00000000-0000-0000-0000-000000000201'
        and target_id = '00000000-0000-0000-0000-000000000204' $$,
  'stale swipe writes no like');

select * from finish();
rollback;
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — function `record_swipe` does not exist.

- [ ] **Step 3: Write `supabase/migrations/0010_swipe_rpc.sql`**

Implement `record_swipe` as `security definer`, `set search_path = ''`:

1. Reject null `auth.uid()` and `p_type` not in `like`/`pass` with SQLSTATE `42501` or `P0001` respectively.
2. Reject self-target with `P0001`.
3. Reject an existing row for `(auth.uid(), p_target)` with `P0001` and message `Already decided on this profile.`.
4. When `is_eligible_candidate(auth.uid(), p_target)` is false, return `jsonb_build_object('matched', false, 'match_id', null, 'stale', true)` and write nothing.
5. For `like`, count today's likes with `(created_at at time zone 'utc') >= date_trunc('day', now() at time zone 'utc')`. At 200 or more, raise `P0001` with `Daily like limit reached.`.
6. Insert the like row.
7. When the inserted type is `like` and the target already liked the viewer, insert `matches` with `least(uid, target)` and `greatest(uid, target)`, tolerating an existing row, then insert its conversation with `on conflict (match_id) do nothing`. Return the match id and `matched = true`; otherwise `matched = false` and `match_id = null`. Always `stale = false` on success.
8. `grant execute` to `authenticated`.

- [ ] **Step 4: Add the rate-limit assertion to the same test file**

Insert a second test block in `swipe_rpc_test.sql` that seeds user `00000000-0000-0000-0000-000000000301` as a woman interested in men, creates 201 other eligible men in Harare with photos, inserts 200 like rows as superuser, switches to that user, and asserts the next like raises `P0001` while a pass still succeeds. Change `select plan(8)` to `select plan(10)`.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (10 assertions).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0010_swipe_rpc.sql supabase/tests/swipe_rpc_test.sql
git commit -m "feat: add swipe RPC with cap and match transaction"
```

---

### Task 6: Photo visibility, public profile, and matches RPC

**Files:**
- Create: `supabase/migrations/0011_public_profile.sql`
- Test: `supabase/tests/public_profile_test.sql`
- Modify: `supabase/tests/storage_test.sql`

**Interfaces:**
- Produces: `public.can_view_profile_photo(object_name text) returns boolean`; `public.get_public_profile(p_profile_id uuid) returns jsonb`; `public.get_my_matches()` returning `table(match_id uuid, profile_id uuid, display_name text, photo_path text, created_at timestamptz)`; storage select policy `profile_photos_select_visible`.

- [ ] **Step 1: Write the failing pgTAP test**

```sql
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

insert into public.matches (user_a, user_b)
values ('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000403');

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — function `can_view_profile_photo` does not exist.

- [ ] **Step 3: Write `supabase/migrations/0011_public_profile.sql`**

1. `can_view_profile_photo(object_name text)` is `security definer`, `stable`, requires auth, returns false on null auth. Parse the owner from `split_part(object_name, '/', 1)`; catch invalid UUIDs by returning false. Allow when the owner is the caller, when the owner has a city and at least one photo and is discoverable, or when the caller shares a match with the owner.
2. Drop policy `profile_photos_select_own` and create `profile_photos_select_visible` on `storage.objects` for select to authenticated using `bucket_id = 'profile-photos' and public.can_view_profile_photo(name)`.
3. `get_public_profile(p_profile_id uuid)` is `security definer`, requires auth, returns null unless the target is the caller, discoverable, or matched. Return JSON keys `profile_id`, `display_name`, `age`, `city_name`, `bio`, `intention`, `gender`, `photo_paths` (ordered `is_main desc, position, created_at`). Never include `birth_date`.
4. `get_my_matches()` returns matches for the caller, newest first, with the other profile id, display name, main photo path (fallback first photo), and match `created_at`.
5. Grant execute on `can_view_profile_photo` to `anon, authenticated`; grant execute on both RPCs to `authenticated`. The function returns false for anonymous callers.

- [ ] **Step 4: Update `supabase/tests/storage_test.sql`**

Keep `select plan(3)`. Change assertion 3 to require policy `profile_photos_select_visible` with `qual like '%can_view_profile_photo%'`. Assertion 2 still expects four `profile_photos_%` policies.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (all assertions, including the updated storage test).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0011_public_profile.sql supabase/tests/public_profile_test.sql supabase/tests/storage_test.sql
git commit -m "feat: scope photo visibility and add public profile RPCs"
```

---

### Task 7: Client types, discovery options, and settings API

**Files:**
- Modify: `src/types/db.ts`
- Modify: `src/features/profile/profileOptions.ts`
- Create: `src/features/discovery/discoveryOptions.ts`
- Create: `src/features/discovery/settingsApi.ts`
- Test: `tests/discoveryOptions.test.ts`
- Test: `tests/settingsApi.test.ts`

**Interfaces:**
- Produces: `Database` entries for `cities`, `settings`, `likes`, `matches`, `conversations`, and functions `get_discovery_candidates`, `record_swipe`, `get_public_profile`, `get_my_matches`; `DISTANCE_TIERS`, `AGE_MIN`, `AGE_MAX`, `DEFAULT_SETTINGS`; `DiscoverySettings`, `getMySettings()`, `saveSettings(input)`.

- [ ] **Step 1: Write the failing tests**

`tests/discoveryOptions.test.ts` asserts:

```ts
expect(GENDERS.map((option) => option.value)).toEqual(['woman', 'man', 'nonbinary']);
expect(INTENTIONS.map((option) => option.value)).toEqual([
  'long_term', 'short_term', 'friends', 'figuring_out',
]);
expect(DISTANCE_TIERS.map((tier) => tier.value)).toEqual([0, 25, 50, 100, null]);
expect(DEFAULT_SETTINGS).toEqual({
  discoverable: true, minAge: 18, maxAge: 99, maxDistanceKm: 50, intention: null,
});
```

`tests/settingsApi.test.ts` mocks `../src/lib/supabase` and asserts:

```ts
test('returns defaults when the user has no settings row', async () => {
  // auth returns user-1; from('settings') returns maybeSingle null
  await expect(getMySettings()).resolves.toEqual(DEFAULT_SETTINGS);
});

test('maps a settings row', async () => {
  // row: discoverable false, min_age 21, max_age 40, max_distance_km null, intention friends
  await expect(getMySettings()).resolves.toEqual({
    discoverable: false, minAge: 21, maxAge: 40, maxDistanceKm: null, intention: 'friends',
  });
});

test('rejects invalid ranges before writing', async () => {
  await expect(saveSettings({ ...DEFAULT_SETTINGS, minAge: 17 })).rejects.toThrow();
  await expect(saveSettings({ ...DEFAULT_SETTINGS, minAge: 40, maxAge: 30 })).rejects.toThrow();
  await expect(saveSettings({ ...DEFAULT_SETTINGS, maxDistanceKm: 30 })).rejects.toThrow();
  expect(fromMock).not.toHaveBeenCalled();
});

test('upserts snake_case columns', async () => {
  await saveSettings({ discoverable: false, minAge: 21, maxAge: 40, maxDistanceKm: null, intention: 'friends' });
  expect(upsert).toHaveBeenCalledWith({
    user_id: 'user-1', discoverable: false, min_age: 21, max_age: 40,
    max_distance_km: null, intention: 'friends',
  }, { onConflict: 'user_id' });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/discoveryOptions.test.ts tests/settingsApi.test.ts`
Expected: FAIL — modules do not exist.

- [ ] **Step 3: Implement**

`profileOptions.ts`: change `non_binary` to `nonbinary`; change intentions to `long_term`, `short_term`, `friends`, `figuring_out` with labels `Long-term relationship`, `Something casual`, `Friends first`, `Figuring it out`.

`discoveryOptions.ts`:

```ts
export const AGE_MIN = 18;
export const AGE_MAX = 99;
export const DEFAULT_MAX_DISTANCE_KM = 50;
export const DISTANCE_TIERS = [
  { value: 0, label: 'Same city' },
  { value: 25, label: 'Within 25 km' },
  { value: 50, label: 'Within 50 km' },
  { value: 100, label: 'Within 100 km' },
  { value: null, label: 'Any distance' },
] as const;
export const DEFAULT_SETTINGS = {
  discoverable: true, minAge: AGE_MIN, maxAge: AGE_MAX,
  maxDistanceKm: DEFAULT_MAX_DISTANCE_KM, intention: null,
} as const;
```

`settingsApi.ts`: `DiscoverySettings` uses camelCase. `getMySettings` requires a session, reads one row by `user_id`, returns `DEFAULT_SETTINGS` when absent. `saveSettings` validates age 18–99, `minAge <= maxAge`, distance is null or one of `0, 25, 50, 100`, intention is null or a valid `Intention`, then upserts snake_case with `onConflict: 'user_id'` and returns the mapped row.

`db.ts`: add the new tables and RPC signatures. Model RPC returns as `Json` where the SQL returns `jsonb`; model `get_discovery_candidates` and `get_my_matches` as arrays of their row shapes.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest tests/discoveryOptions.test.ts tests/settingsApi.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/types/db.ts src/features/profile/profileOptions.ts src/features/discovery tests/discoveryOptions.test.ts tests/settingsApi.test.ts
git commit -m "feat: add discovery options and settings API"
```

---

### Task 8: Discovery API client

**Files:**
- Create: `src/features/discovery/discoveryApi.ts`
- Test: `tests/discoveryApi.test.ts`

**Interfaces:**
- Produces: `CandidateCard`, `SwipeResult`, `MatchSummary`, `PublicProfile`, `getDiscoveryCandidates(limit)`, `recordSwipe(targetId, type)`, `getMyMatches()`, `getPublicProfile(profileId)`.

- [ ] **Step 1: Write the failing test**

```ts
jest.mock('../src/lib/supabase', () => ({
  supabase: { auth: { getSession: jest.fn() }, rpc: jest.fn() },
}));

// session: user-1

test('maps candidate rows from the RPC', async () => {
  rpc.mockResolvedValue({ data: [{
    profile_id: 'p2', display_name: 'Ada', age: 30, city_name: 'Harare',
    photo_path: 'p2/1.jpg', bio: 'Hi', intention: 'long_term', gender: 'man',
  }], error: null });

  await expect(getDiscoveryCandidates()).resolves.toEqual([{
    profileId: 'p2', displayName: 'Ada', age: 30, cityName: 'Harare',
    photoPath: 'p2/1.jpg', bio: 'Hi', intention: 'long_term', gender: 'man',
  }]);
  expect(rpc).toHaveBeenCalledWith('get_discovery_candidates', { p_limit: 10 });
});

test('maps a mutual swipe result', async () => {
  rpc.mockResolvedValue({ data: { matched: true, match_id: 'm1', stale: false }, error: null });
  await expect(recordSwipe('p2', 'like')).resolves.toEqual({
    matched: true, matchId: 'm1', stale: false,
  });
  expect(rpc).toHaveBeenCalledWith('record_swipe', { p_target: 'p2', p_type: 'like' });
});

test('maps a stale swipe without throwing', async () => {
  rpc.mockResolvedValue({ data: { matched: false, match_id: null, stale: true }, error: null });
  await expect(recordSwipe('p2', 'like')).resolves.toEqual({
    matched: false, matchId: null, stale: true,
  });
});

test('maps matches', async () => {
  rpc.mockResolvedValue({ data: [{
    match_id: 'm1', profile_id: 'p2', display_name: 'Ada',
    photo_path: 'p2/1.jpg', created_at: '2026-12-02T00:00:00Z',
  }], error: null });

  await expect(getMyMatches()).resolves.toEqual([{
    matchId: 'm1', profileId: 'p2', displayName: 'Ada',
    photoPath: 'p2/1.jpg', createdAt: '2026-12-02T00:00:00Z',
  }]);
  expect(rpc).toHaveBeenCalledWith('get_my_matches');
});

test('public profile maps photo_paths and returns null when denied', async () => {
  rpc.mockResolvedValueOnce({ data: {
    profile_id: 'p2', display_name: 'Ada', age: 30, city_name: 'Harare',
    bio: null, intention: null, gender: 'man', photo_paths: ['p2/1.jpg'],
  }, error: null });
  await expect(getPublicProfile('p2')).resolves.toEqual({
    profileId: 'p2', displayName: 'Ada', age: 30, cityName: 'Harare',
    bio: null, intention: null, gender: 'man', photoPaths: ['p2/1.jpg'],
  });

  rpc.mockResolvedValueOnce({ data: null, error: null });
  await expect(getPublicProfile('p3')).resolves.toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/discoveryApi.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `discoveryApi.ts`**

Require a session and throw `You must be signed in.` when absent. Throw `error.message` on RPC errors. Map every snake_case field to the camelCase types. `recordSwipe` casts `type` to the SQL argument and defaults missing `stale` to false. `getMyMatches` maps rows and returns `[]` when data is null. `getPublicProfile` returns null when data is null.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/discoveryApi.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/discovery/discoveryApi.ts tests/discoveryApi.test.ts
git commit -m "feat: add discovery API client"
```

---

### Task 9: Cities, profile city_id, and city picker

**Files:**
- Create: `src/features/discovery/citiesApi.ts`
- Test: `tests/citiesApi.test.ts`
- Modify: `src/types/db.ts`
- Modify: `src/features/profile/profileApi.ts`
- Modify: `src/features/profile/profileOptions.ts` (only if a label change is still needed)
- Modify: `app/(app)/profile/edit.tsx`
- Modify: `app/(app)/profile.tsx`
- Modify: `tests/profileApi.test.ts`
- Modify: `tests/profileEdit.test.tsx`
- Modify: `tests/profileScreen.test.tsx`

**Interfaces:**
- Produces: `City`, `listCities()`; `UpdateProfileInput.cityId: string | null`; `ProfileWithPhotos.city_name: string | null`; city picker on the edit screen.

- [ ] **Step 1: Write the failing tests**

`tests/citiesApi.test.ts` asserts `listCities()` selects `id, name, country_code, latitude, longitude`, orders by `name`, and maps to `{ id, name, countryCode, latitude, longitude }`.

`tests/profileApi.test.ts` changes the valid write assertion to:

```ts
expect(update).toHaveBeenCalledWith({
  display_name: 'A', gender: 'woman', interested_in: 'men',
  intention: 'long_term', city_id: 'city-1', bio: 'Hello',
});
```

and asserts `getMyProfile` returns `city_name: 'Harare'` when `city_id` is set.

`tests/profileEdit.test.tsx` changes the save assertion to `cityId: 'city-1'` and adds a test: pressing the city field, choosing `Harare`, then pressing Save sends `cityId: 'city-1'`.

`tests/profileScreen.test.tsx` updates fixtures to include `city_id: null` and `city_name: null`, and asserts `Harare` renders when `city_name` is present.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/citiesApi.test.ts tests/profileApi.test.ts tests/profileEdit.test.tsx tests/profileScreen.test.tsx`
Expected: FAIL — `cityId`, `city_name`, and `listCities` do not exist.

- [ ] **Step 3: Implement**

`citiesApi.ts` maps `country_code` to `countryCode`.

`profileApi.ts`: replace `city` with `cityId` in `UpdateProfileInput`; write `city_id: input.cityId`; validate that `cityId` is null or a UUID string. `getMyProfile` fetches the city name in a second query when `city_id` is not null and returns `city_name`. Keep photos ordered.

`profile/edit.tsx`: replace the city text input with a pressable that shows the selected city name or `Choose a city`. Opening it shows a modal with a search input and a scrollable list from `listCities()`. Selecting a city stores `cityId` and closes the modal. Load cities once on mount. Save sends `cityId`.

`profile.tsx`: show `profile.city_name` instead of `profile.city`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest tests/citiesApi.test.ts tests/profileApi.test.ts tests/profileEdit.test.tsx tests/profileScreen.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/discovery/citiesApi.ts src/types/db.ts src/features/profile/profileApi.ts src/features/profile/profileOptions.ts "app/(app)/profile/edit.tsx" "app/(app)/profile.tsx" tests
git commit -m "feat: use canonical cities on profiles"
```

---

### Task 10: Tabs, matches screen, and placeholder routes

**Files:**
- Modify: `app/(app)/_layout.tsx`
- Create: `app/(app)/matches.tsx`
- Create: `app/(app)/user/[id].tsx`
- Create: `app/(app)/match/[id].tsx`
- Create: `tests/matchesScreen.test.tsx`
- Modify: `tests/sessionGuard.test.tsx` (add `Tabs: () => null` to the `expo-router` mock)

**Interfaces:**
- Consumes: `getMyMatches`, `getPublicProfile`, `getSignedPhotoUrl`.
- Produces: tabs Discover/Matches/Profile; hidden routes `filters`, `profile/edit`, `onboarding`, `user/[id]`, `match/[id]`.

- [ ] **Step 1: Write the failing test**

```tsx
jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    router: { push: jest.fn() },
    Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `redirect:${href}`),
  };
});
jest.mock('../src/features/discovery/discoveryApi', () => ({ getMyMatches: jest.fn() }));
jest.mock('../src/features/profile/photoApi', () => ({ getSignedPhotoUrl: jest.fn() }));

test('lists matches and opens the match placeholder', async () => {
  getMyMatches.mockResolvedValue([{
    matchId: 'm1', profileId: 'p2', displayName: 'Ada',
    photoPath: 'p2/1.jpg', createdAt: '2026-12-02T00:00:00Z',
  }]);
  getSignedPhotoUrl.mockResolvedValue('https://signed');

  const view = await render(<MatchesScreen />);
  await fireEvent.press(await view.findByText('Ada'));

  expect(router.push).toHaveBeenCalledWith('/match/m1');
});

test('shows an empty state with no matches', async () => {
  getMyMatches.mockResolvedValue([]);
  const view = await render(<MatchesScreen />);
  expect(await view.findByText('No matches yet.')).toBeTruthy();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/matchesScreen.test.tsx`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement**

`_layout.tsx`: keep the loading and session guard. Replace `Stack` with `Tabs` from `expo-router`. Screens: `index` (Discover), `matches` (Matches), `profile` (Profile). Add `profile/edit`, `onboarding`, `filters`, `user/[id]`, `match/[id]` with `options={{ href: null }}`. Use `headerShown: false`.

`matches.tsx`: load `getMyMatches`, show a `FlatList` of photo, name, and date. Tap pushes `/match/${matchId}`. Empty state `No matches yet.`. Sign photos with `getSignedPhotoUrl`.

`user/[id].tsx`: read `id` from `useLocalSearchParams`, load `getPublicProfile`; show name, age, city, intention, bio, photos; show `This profile is no longer available.` when null.

`match/[id].tsx`: read `id`; show `Chat with your match is coming soon.` and a back button.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest tests/matchesScreen.test.tsx tests/sessionGuard.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/_layout.tsx" "app/(app)/matches.tsx" "app/(app)/user" "app/(app)/match" tests/matchesScreen.test.tsx tests/sessionGuard.test.tsx
git commit -m "feat: add tabs, matches list and placeholder routes"
```

---

### Task 11: Filters screen

**Files:**
- Create: `app/(app)/filters.tsx`
- Test: `tests/filtersScreen.test.tsx`

**Interfaces:**
- Consumes: `getMySettings`, `saveSettings`, `DISTANCE_TIERS`, `INTENTIONS`.

- [ ] **Step 1: Write the failing test**

```tsx
test('loads defaults and saves age, distance, intention, and visibility', async () => {
  getMySettings.mockResolvedValue(DEFAULT_SETTINGS);
  saveSettings.mockResolvedValue(DEFAULT_SETTINGS);

  const view = await render(<FiltersScreen />);
  await view.findByText('Filters');

  await fireEvent.changeText(view.getByPlaceholderText('Min age'), '21');
  await fireEvent.changeText(view.getByPlaceholderText('Max age'), '40');
  await fireEvent.press(view.getByText('Within 100 km'));
  await fireEvent.press(view.getByText('Friends first'));
  await fireEvent.press(view.getByText('Save'));

  await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({
    discoverable: true, minAge: 21, maxAge: 40,
    maxDistanceKm: 100, intention: 'friends',
  }));
});
```

Add a second test: entering `17` shows `Age must be between 18 and 99.` and does not call `saveSettings`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/filtersScreen.test.tsx`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement**

Load settings on mount. Render two numeric `TextInput`s with placeholders `Min age` and `Max age`, distance chips from `DISTANCE_TIERS`, intention chips from `INTENTIONS` plus an `Any intention` chip, and a `Switch` labelled `Show me on Discover`. Validate locally with the same rules as `saveSettings`; show the exact errors `Age must be between 18 and 99.`, `Minimum age cannot be greater than maximum age.`, and `Choose a valid distance.`. On success call `saveSettings`, then `router.back()`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/filtersScreen.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/filters.tsx" tests/filtersScreen.test.tsx
git commit -m "feat: add discovery filters screen"
```

---

### Task 12: Discover screen, swipe card, and match modal

**Files:**
- Create: `src/features/discovery/SwipeCard.tsx`
- Modify: `app/(app)/index.tsx`
- Create: `tests/discoverScreen.test.tsx`

**Interfaces:**
- Consumes: `getDiscoveryCandidates`, `recordSwipe`, `getMyProfile`, `getSignedPhotoUrl`.
- Produces: card deck with like/pass buttons and horizontal swipe; match modal; incomplete-profile prompt; stale-card advance.

- [ ] **Step 1: Write the failing tests**

```tsx
test('shows a candidate and records a like', async () => {
  getMyProfile.mockResolvedValue({ city_id: 'c1', gender: 'woman', interested_in: 'men', photos: [] });
  getDiscoveryCandidates.mockResolvedValue([candidate]);
  recordSwipe.mockResolvedValue({ matched: false, matchId: null, stale: false });

  const view = await render(<DiscoverScreen />);
  expect(await view.findByText('Ada, 30')).toBeTruthy();

  await fireEvent.press(view.getByText('Like'));
  expect(recordSwipe).toHaveBeenCalledWith('p2', 'like');
});

test('shows the match modal on a mutual like', async () => {
  recordSwipe.mockResolvedValue({ matched: true, matchId: 'm1', stale: false });
  const view = await render(<DiscoverScreen />);
  await fireEvent.press(await view.findByText('Like'));

  expect(await view.findByText("It's a match")).toBeTruthy();
  await fireEvent.press(view.getByText('Send message'));
  expect(router.push).toHaveBeenCalledWith('/match/m1');
});

test('a stale swipe drops the card and shows the next candidate', async () => {
  getDiscoveryCandidates.mockResolvedValue([candidate, secondCandidate]);
  recordSwipe.mockResolvedValueOnce({ matched: false, matchId: null, stale: true });

  const view = await render(<DiscoverScreen />);
  await fireEvent.press(await view.findByText('Like'));

  expect(await view.findByText('Bea, 28')).toBeTruthy();
});

test('prompts an incomplete profile to finish setup', async () => {
  getMyProfile.mockResolvedValue({ city_id: null, gender: null, interested_in: null, photos: [] });
  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('Finish your profile to start discovering.')).toBeTruthy();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/discoverScreen.test.tsx`
Expected: FAIL — modules do not exist.

- [ ] **Step 3: Implement**

`SwipeCard.tsx`: wrap children in `Animated.View`; use `PanResponder` to translate horizontally. On release past 80 px call `onSwipeRight` or `onSwipeLeft`; otherwise spring back. Export `SwipeCard({ children, onSwipeLeft, onSwipeRight })`.

`index.tsx`: on mount load `getMyProfile`; if missing `city_id`, `gender`, `interested_in`, or photos, show `Finish your profile to start discovering.` with a button to `/profile/edit`. Otherwise load `getDiscoveryCandidates(10)`. Render the current card with signed photo, `Name, age`, city, intention. Buttons `Pass` and `Like`. A `Filters` link to `/filters`. Tapping the card pushes `/user/${profileId}`. On swipe, call `recordSwipe`; if `stale`, drop the card and continue; if `matched`, show a modal with `It's a match`, `Keep swiping`, and `Send message` (push `/match/${matchId}`). When the deck is empty, reload once; then show `No more profiles nearby.` with an `Expand filters` button.

Use en-GB copy exactly as quoted above.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest tests/discoverScreen.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/discovery/SwipeCard.tsx "app/(app)/index.tsx" tests/discoverScreen.test.tsx
git commit -m "feat: add discovery deck and match modal"
```

---

### Task 13: Verification and closeout

**Files:**
- Modify: `docs/superpowers/plans/2026-12-02-discovery-matching.md` (tick every checkbox)
- Modify: `.superpowers/sdd/2026-12-02-discovery-matching/progress.md` (create the ledger if absent)

- [ ] **Step 1: Run the full database suite**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS — every pgTAP file, including Plan 2 tests.

- [ ] **Step 2: Run the full client suite**

Run: `npm test`
Expected: PASS — all Jest suites.

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: no output, exit 0.

- [ ] **Step 4: Verify the worktree**

Run: `git status --short`
Expected: only the plan and ledger changes from this task.

- [ ] **Step 5: Record the ledger**

Create `.superpowers/sdd/2026-12-02-discovery-matching/progress.md` with the plan path, one complete line per task, and any rulings. Do not claim manual simulator tests that were not run.

- [ ] **Step 6: Commit**

```bash
git add docs/superpowers/plans/2026-12-02-discovery-matching.md .superpowers/sdd/2026-12-02-discovery-matching/progress.md
git commit -m "chore: mark discovery-matching plan complete"
```

---

## Execution Notes

- Apply migrations only through `npx --yes supabase@latest db reset` locally. Hosted push is a separate, explicit step after the user confirms.
- When a pgTAP test needs several users, insert profiles as superuser, then switch role and claims for RLS assertions.
- A stale swipe returns data, not an error. Do not show an error banner for it.
- `get_public_profile` returns null when access is denied; the user profile screen shows the unavailable message.
- Do not log tokens, service-role keys, or signed URLs.
