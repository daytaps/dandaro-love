# Profile & Media Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Turn the minimal profile into a real dating profile with core fields and a private, signed-URL photo gallery, enforced by RLS.

**Architecture:** Extend `profiles` with nullable core fields; add a `photos` table plus SQL RPCs for main-photo and delete behaviour; store images in a private Supabase Storage bucket. The client gets typed APIs for profile updates, photo upload/delete/main, and a per-user signed-URL cache. Two Expo Router screens (view and edit) sit behind the existing session guard.

**Tech Stack:** Expo SDK 58 (React Native, TypeScript, Expo Router), Supabase Postgres/Storage/RLS, Jest (`jest-expo`) with mocked Supabase, pgTAP via local Supabase, `expo-image-picker`, `expo-image-manipulator`, `expo-crypto`.

**Spec:** `docs/superpowers/specs/2026-12-02-profile-media-design.md`

## Global Constraints

- Minimum age 18 and dual phone+email verification remain enforced by `0002_profile_guards.sql`; do not weaken them.
- Photos live in a **private** bucket; never expose public URLs. Signed URLs expire (3600 s) and are cached per user.
- Routes live in root `app/`.
- Jest only; mocked Supabase for unit tests; pgTAP for database behaviour.
- en-GB UI copy.
- Bio ≤ 500 chars; city ≤ 100 chars; display name non-blank; at most 6 photos; exactly one main photo when photos exist.
- Truthful errors; never log secrets or tokens.
- Commands run with `workdir` at `D:\dandaro-love`.

## Review Focus

1. Deleting the main photo must never leave a profile with photos and zero mains. (Task 2)
2. A seventh photo must be rejected server-side, not only by the client. (Tasks 2, 6)
3. A signed-in user must never read or write another user's photo rows. (Task 2)
4. The photo bucket must be private; a URL without auth must not work. (Task 3)
5. Signing out must clear cached signed URLs so a shared device does not keep them. (Task 7)
6. A signed-in user with no profile row (deep link/web refresh) must be sent to onboarding, not crash. (Task 8)

---

### Task 1: Profile fields migration and constraints

**Files:**
- Create: `supabase/migrations/0003_profile_fields.sql`
- Test: `supabase/tests/profile_fields_test.sql`

**Interfaces:**
- Produces: `profiles.gender`, `profiles.interested_in`, `profiles.intention`, `profiles.city`, `profiles.bio` columns with CHECK constraints; `profiles_display_name_not_blank` constraint.

- [x] **Step 1: Write the failing pgTAP test**

```sql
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

insert into public.profiles (id, display_name, birth_date, gender, interested_in, intention, city, bio)
values ('00000000-0000-0000-0000-0000000000a1', 'A', '2000-01-01', 'woman', 'men', 'long_term', 'Harare', 'Hello');

select results_eq(
  $$ select gender from public.profiles where id = '00000000-0000-0000-0000-0000000000a1' $$,
  array['woman'::text], 'valid fields stored');

select * from finish();
rollback;
```

- [x] **Step 2: Run to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — column `gender` does not exist.

- [x] **Step 3: Write the migration**

Create `supabase/migrations/0003_profile_fields.sql` with the ALTER statements from the spec §7, including the `profiles_display_name_not_blank` check (`char_length(btrim(display_name)) > 0`).

- [x] **Step 4: Run to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (4 assertions).

- [x] **Step 5: Commit**

```bash
git add supabase/migrations/0003_profile_fields.sql supabase/tests/profile_fields_test.sql
git commit -m "feat: add profile core fields with constraints"
```

---

### Task 2: Photos table, RLS, and RPCs

**Files:**
- Create: `supabase/migrations/0004_photos.sql`
- Test: `supabase/tests/photos_test.sql`

**Interfaces:**
- Produces: `public.photos` table; `photos_one_main` unique index; `enforce_photo_limit` trigger; `public.set_main_photo(uuid)`; `public.delete_photo(uuid) returns text`.

- [x] **Step 1: Write the failing pgTAP test**

```sql
begin;
select plan(7);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-0000000000b1', 'a@example.com', now(), now()),
 ('00000000-0000-0000-0000-0000000000b2', 'b@example.com', now(), now());

insert into public.profiles (id, display_name, birth_date)
values ('00000000-0000-0000-0000-0000000000b1', 'A', '2000-01-01'),
       ('00000000-0000-0000-0000-0000000000b2', 'B', '2000-01-01');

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
     values ('10000000-0000-0000-0000-000000000099','00000000-0000-0000-0000-0000000000b1','b1/x.jpg',9) $$,
  '42501', null, 'B cannot insert photos for A');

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
```

- [x] **Step 2: Run to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — relation `public.photos` does not exist.

- [x] **Step 3: Write the migration**

Create `supabase/migrations/0004_photos.sql` with the table, index, policies, limit trigger, `set_main_photo`, and `delete_photo` exactly as in spec §7 (including the promotion logic in `delete_photo`).

- [x] **Step 4: Run to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (7 assertions).

- [x] **Step 5: Commit**

```bash
git add supabase/migrations/0004_photos.sql supabase/tests/photos_test.sql
git commit -m "feat: add photos table, RLS and main-photo RPCs"
```

---

### Task 3: Private storage bucket and policies

**Files:**
- Create: `supabase/migrations/0005_storage.sql`
- Test: `supabase/tests/storage_test.sql`

**Interfaces:**
- Produces: bucket `profile-photos` (private, 5 MB, jpeg/png/webp); owner-folder policies on `storage.objects`.

- [x] **Step 1: Write the failing pgTAP test**

```sql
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
       and policyname = 'profile_photos_select_own'
       and qual like '%auth.uid()%'
  ), 'select policy is scoped to the owner');

select * from finish();
rollback;
```

- [x] **Step 2: Run to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL — bucket row missing / zero policies.

- [x] **Step 3: Write the migration**

Create `supabase/migrations/0005_storage.sql`:

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
```

Then four policies on `storage.objects` for `authenticated` (select/insert/update/delete) named `profile_photos_select_own`, `profile_photos_insert_own`, `profile_photos_update_own`, `profile_photos_delete_own`, each using `(storage.foldername(name))[1] = auth.uid()::text` (insert/update use `with check`).

- [x] **Step 4: Run to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS (3 assertions).

- [x] **Step 5: Commit**

```bash
git add supabase/migrations/0005_storage.sql supabase/tests/storage_test.sql
git commit -m "feat: add private profile photo storage bucket and policies"
```

---

### Task 4: Client types and profile API

**Files:**
- Modify: `src/types/db.ts`
- Create: `src/features/profile/profileOptions.ts`
- Modify: `src/features/profile/profileApi.ts`
- Test: `tests/profileApi.test.ts` (extend)

**Interfaces:**
- Produces:
  - `type Gender = 'woman'|'man'|'nonbinary'|'other'|'prefer_not_to_say'`
  - `type InterestedIn = 'women'|'men'|'everyone'`
  - `type Intention = 'long_term'|'dating'|'friendship'|'unsure'`
  - `GENDERS`, `INTERESTED_IN`, `INTENTIONS` readonly arrays
  - `type ProfileUpdateInput = { displayName: string; gender: Gender|null; interestedIn: InterestedIn|null; intention: Intention|null; city: string|null; bio: string|null }`
  - `updateProfile(input: ProfileUpdateInput): Promise<ProfileRow>`
  - `type ProfileWithPhotos = { profile: ProfileRow; photos: PhotoRow[] }`
  - `getMyProfile(): Promise<ProfileWithPhotos | null>`
  - `PhotoRow` from `src/types/db.ts`

- [x] **Step 1: Write the failing tests**

Add to `tests/profileApi.test.ts` (reusing its existing `supabase` mock helpers):

```ts
test('updateProfile rejects an unknown gender', async () => {
  verifiedSession();
  await expect(
    updateProfile({ displayName: 'A', gender: 'robot' as never, interestedIn: null, intention: null, city: null, bio: null })
  ).rejects.toThrow();
});

test('updateProfile rejects a bio over 500 characters', async () => {
  verifiedSession();
  await expect(
    updateProfile({ displayName: 'A', gender: null, interestedIn: null, intention: null, city: null, bio: 'x'.repeat(501) })
  ).rejects.toThrow();
});

test('updateProfile trims, maps and writes valid fields', async () => {
  verifiedSession();
  const update = jest.fn(() => ({ eq: jest.fn().mockResolvedValue({ data: null, error: null }) }));
  fromMock.mockReturnValue({ update } as never);

  await updateProfile({ displayName: '  A  ', gender: 'woman', interestedIn: 'men', intention: 'long_term', city: ' Harare ', bio: ' Hello ' });

  expect(update).toHaveBeenCalledWith({
    display_name: 'A', gender: 'woman', interested_in: 'men', intention: 'long_term', city: 'Harare', bio: 'Hello',
  });
});

test('getMyProfile returns null when the user has no profile row', async () => {
  verifiedSession();
  fromMock.mockReturnValue({
    select: jest.fn(() => ({ eq: jest.fn(() => ({ maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }) })) })),
  } as never);

  await expect(getMyProfile()).resolves.toBeNull();
});
```

Import `updateProfile` and `getMyProfile` at the top of the test file.

- [x] **Step 2: Run to verify they fail**

Run: `npx jest tests/profileApi.test.ts`
Expected: FAIL — `updateProfile`/`getMyProfile` not exported.

- [x] **Step 3: Implement types and functions**

- Update `src/types/db.ts`: add the five nullable fields to `profiles` Row/Insert/Update; add `photos` Row/Insert/Update; add `Functions` entries for `set_main_photo` and `delete_photo`.
- Create `src/features/profile/profileOptions.ts` with the three types and readonly arrays.
- In `profileApi.ts`: require a session (throw otherwise); validate display name non-blank, each non-null enum in its set, city trimmed ≤ 100, bio trimmed ≤ 500; map empty city/bio to `null`; call `supabase.from('profiles').update({...}).eq('id', user.id)`.
- `getMyProfile`: require a session, `maybeSingle()` the profile, return `null` if absent, else load photos ordered by `position` then `created_at`.

- [x] **Step 4: Run to verify they pass**

Run: `npx jest tests/profileApi.test.ts && npx tsc --noEmit`
Expected: PASS, typecheck clean.

- [x] **Step 5: Commit**

```bash
git add src/types/db.ts src/features/profile/profileOptions.ts src/features/profile/profileApi.ts tests/profileApi.test.ts
git commit -m "feat: add profile core fields API and db types"
```

---

### Task 5: Pure utilities (path, resize, signed-URL cache)

**Files:**
- Create: `src/lib/storagePath.ts`
- Create: `src/lib/imageResize.ts`
- Create: `src/lib/signedUrlCache.ts`
- Test: `tests/storagePath.test.ts`, `tests/imageResize.test.ts`, `tests/signedUrlCache.test.ts`

**Interfaces:**
- Produces:
  - `buildPhotoPath(userId: string, photoId: string): string` → `{userId}/{photoId}.jpg`
  - `computeImageResize(width: number, height: number, maxLongEdge?: number): { width: number; height: number }`
  - `createSignedUrlCache(now?: () => number)` returning `{ get(key): string|null; set(key, url, ttlSeconds): void; clear(): void }`
  - `signedUrlCache` shared instance

- [x] **Step 1: Write the failing tests**

```ts
// tests/storagePath.test.ts
import { buildPhotoPath } from '../src/lib/storagePath';
test('builds a user/photo path ending in .jpg', () => {
  expect(buildPhotoPath('u1', 'p1')).toBe('u1/p1.jpg');
});

// tests/imageResize.test.ts
import { computeImageResize } from '../src/lib/imageResize';
test('caps the long edge at 1080', () => {
  expect(computeImageResize(2000, 1000)).toEqual({ width: 1080, height: 540 });
});
test('does not upscale smaller images', () => {
  expect(computeImageResize(800, 600)).toEqual({ width: 800, height: 600 });
});

// tests/signedUrlCache.test.ts
import { createSignedUrlCache } from '../src/lib/signedUrlCache';
test('returns a URL before expiry and refreshes inside five minutes', () => {
  let now = 1_000_000;
  const cache = createSignedUrlCache(() => now);
  cache.set('k', 'https://x', 3600);
  expect(cache.get('k')).toBe('https://x');
  now += 3600_000 - 4 * 60_000;
  expect(cache.get('k')).toBeNull();
});
test('clear empties the cache', () => {
  const cache = createSignedUrlCache(() => 0);
  cache.set('k', 'https://x', 3600);
  cache.clear();
  expect(cache.get('k')).toBeNull();
});
```

- [x] **Step 2: Run to verify they fail**

Run: `npx jest tests/storagePath.test.ts tests/imageResize.test.ts tests/signedUrlCache.test.ts`
Expected: FAIL — modules not found.

- [x] **Step 3: Implement the three modules**

Straightforward per the Interfaces block; the cache invalidates when `expiresAt - now < 300_000`.

- [x] **Step 4: Run to verify they pass**

Run: `npx jest tests/storagePath.test.ts tests/imageResize.test.ts tests/signedUrlCache.test.ts && npx tsc --noEmit`
Expected: PASS, typecheck clean.

- [x] **Step 5: Commit**

```bash
git add src/lib/storagePath.ts src/lib/imageResize.ts src/lib/signedUrlCache.ts tests/storagePath.test.ts tests/imageResize.test.ts tests/signedUrlCache.test.ts
git commit -m "feat: add photo path, resize and signed-url cache utilities"
```

---

### Task 6: Photo upload API

**Files:**
- Modify: `package.json` (adds `expo-image-picker`, `expo-image-manipulator`, `expo-crypto`)
- Create: `src/features/profile/photoApi.ts`
- Test: `tests/photoApi.test.ts`

**Interfaces:**
- Produces: `uploadPhoto(uri: string): Promise<PhotoRow>`; internal `PROFILE_PHOTOS_BUCKET = 'profile-photos'`; `MAX_PHOTOS = 6`.

- [x] **Step 1: Install Expo-compatible dependencies**

Run: `npx expo install expo-image-picker expo-image-manipulator expo-crypto`
Expected: versions chosen by Expo for SDK 58; install succeeds with `.npmrc` `legacy-peer-deps=true`.

- [x] **Step 2: Write the failing tests**

```ts
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'photo-1') }));
jest.mock('expo-image-manipulator', () => ({ manipulateAsync: jest.fn(async () => ({ uri: 'file://small.jpg' })), SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return { ...actual, Image: { ...actual.Image, getSize: jest.fn((_uri: string, cb: (w: number, h: number) => void) => cb(2000, 1000)) } };
});
```

Add tests (mock `supabase` as in `tests/profileApi.test.ts`):

- `uploadPhoto` throws when the profile already has 6 photos (count query returns `{ count: 6 }`), and does not upload.
- `uploadPhoto` uploads to `u1/photo-1.jpg`, inserts `{ id: 'photo-1', profile_id: 'u1', storage_path: 'u1/photo-1.jpg', position: 0, is_main: true }` when no photos exist.
- When the insert fails, `uploadPhoto` calls `storage.remove(['u1/photo-1.jpg'])` and throws.

- [x] **Step 3: Run to verify they fail**

Run: `npx jest tests/photoApi.test.ts`
Expected: FAIL — `uploadPhoto` not exported.

- [x] **Step 4: Implement `uploadPhoto`**

Use `supabase.auth.getSession()` for the user; count photos with a `head` select; generate `photoId` via `randomUUID()`; `Image.getSize` + `computeImageResize` + `manipulateAsync(uri, [{ resize }], { compress: 0.8, format: SaveFormat.JPEG })`; `fetch(smallUri).arrayBuffer()`; `storage.from('profile-photos').upload(buildPhotoPath(userId, photoId), bytes, { contentType: 'image/jpeg' })`; insert the row with the explicit id; on insert error remove the object then throw.

- [x] **Step 5: Run to verify they pass**

Run: `npx jest tests/photoApi.test.ts && npx tsc --noEmit`
Expected: PASS, typecheck clean.

- [x] **Step 6: Commit**

```bash
git add package.json package-lock.json src/features/profile/photoApi.ts tests/photoApi.test.ts
git commit -m "feat: add photo upload pipeline"
```

---

### Task 7: Photo delete, main selection, signed URLs, cache clearing

**Files:**
- Modify: `src/features/profile/photoApi.ts`
- Modify: `src/features/auth/SessionProvider.tsx`
- Test: `tests/photoApi.test.ts`, `tests/sessionGuard.test.tsx`

**Interfaces:**
- Produces: `deletePhoto(photoId: string): Promise<void>`; `setMainPhoto(photoId: string): Promise<void>`; `getSignedPhotoUrl(path: string): Promise<string>`.

- [x] **Step 1: Write the failing tests**

- `deletePhoto` calls `rpc('delete_photo', { p_photo_id })`; removes the returned path from storage; does not throw when the storage remove fails.
- `setMainPhoto` calls `rpc('set_main_photo', { p_photo_id })`.
- `getSignedPhotoUrl` calls `createSignedUrl(path, 3600)` once, returns the URL, and returns the cached value on a second call (mock `signedUrlCache`).
- In `tests/sessionGuard.test.tsx`, mock `signedUrlCache` and assert `clear` is called when `onAuthStateChange` fires.

- [x] **Step 2: Run to verify they fail**

Run: `npx jest tests/photoApi.test.ts tests/sessionGuard.test.tsx`
Expected: FAIL — functions not exported / clear not called.

- [x] **Step 3: Implement**

- `deletePhoto`: `const { data: path, error } = await supabase.rpc('delete_photo', { p_photo_id: photoId })`; throw on error; then `supabase.storage.from(PROFILE_PHOTOS_BUCKET).remove([path])` inside a try/catch that does not throw.
- `setMainPhoto`: `supabase.rpc('set_main_photo', { p_photo_id: photoId })`; throw on error.
- `getSignedPhotoUrl`: key `${userId}:${path}` from the current session; return `signedUrlCache.get(key)` if present; else `createSignedUrl(path, 3600)`, `signedUrlCache.set(key, url, 3600)`, return.
- In `SessionProvider`, call `signedUrlCache.clear()` inside `onAuthStateChange` before `setSession(next)`.

- [x] **Step 4: Run to verify they pass**

Run: `npx jest tests/photoApi.test.ts tests/sessionGuard.test.tsx && npx tsc --noEmit`
Expected: PASS, typecheck clean.

- [x] **Step 5: Commit**

```bash
git add src/features/profile/photoApi.ts src/features/auth/SessionProvider.tsx tests/photoApi.test.ts tests/sessionGuard.test.tsx
git commit -m "feat: add photo delete, main selection and signed URLs"
```

---

### Task 8: Profile view screen and no-profile guard

**Files:**
- Create: `app/(app)/profile.tsx`
- Modify: `app/(app)/index.tsx`
- Test: `tests/profileScreen.test.tsx`

**Interfaces:**
- Consumes: `getMyProfile`, `getSignedPhotoUrl`.
- Produces: route `/profile`; Discover placeholder links to it.

- [x] **Step 1: Write the failing test**

```tsx
jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `redirect:${href}`), router: { push: jest.fn() } };
});
jest.mock('../src/features/profile/profileApi', () => ({ getMyProfile: jest.fn() }));
```

Test: when `getMyProfile` resolves `null`, the screen renders `redirect:/onboarding`. Test: when it resolves a profile, the display name is shown.

- [x] **Step 2: Run to verify it fails**

Run: `npx jest tests/profileScreen.test.tsx`
Expected: FAIL — module `app/(app)/profile` not found.

- [x] **Step 3: Implement**

- `profile.tsx`: load `getMyProfile()` on mount; if `null` render `<Redirect href="/onboarding" />`; otherwise show main photo (via `getSignedPhotoUrl`), display name, city, bio, and an Edit button (`router.push('/profile/edit')`). Show a spinner while loading and a plain error on failure.
- `index.tsx`: add a Pressable "View profile" that calls `router.push('/profile')`.

- [x] **Step 4: Run to verify it passes**

Run: `npx jest tests/profileScreen.test.tsx && npx tsc --noEmit`
Expected: PASS, typecheck clean.

- [x] **Step 5: Commit**

```bash
git add "app/(app)/profile.tsx" "app/(app)/index.tsx" tests/profileScreen.test.tsx
git commit -m "feat: add profile view screen and missing-profile redirect"
```

---

### Task 9: Profile edit screen and onboarding handoff

**Files:**
- Create: `app/(app)/profile/edit.tsx`
- Modify: `app/(app)/onboarding.tsx`
- Test: `tests/profileEdit.test.tsx`

**Interfaces:**
- Consumes: `updateProfile`, `getMyProfile`, `uploadPhoto`, `deletePhoto`, `setMainPhoto`, `getSignedPhotoUrl`, `ProfileUpdateInput`, `GENDERS`, `INTERESTED_IN`, `INTENTIONS`.

- [x] **Step 1: Write the failing test**

Mock `expo-router`, `profileApi`, `photoApi`, `expo-image-picker` (`launchImageLibraryAsync` resolves one asset). Test: pressing Save calls `updateProfile` with trimmed values; pressing "Add photo" calls `launchImageLibraryAsync` then `uploadPhoto(asset.uri)`.

- [x] **Step 2: Run to verify it fails**

Run: `npx jest tests/profileEdit.test.tsx`
Expected: FAIL — module not found.

- [x] **Step 3: Implement**

- `edit.tsx`: load the profile, render text inputs (display name, city, bio), three option rows (gender, interested in, intention) from the option arrays, a photo grid (up to 6) with add/remove/set-main, the privacy line from the spec, Save and error states. Request media-library permission before `launchImageLibraryAsync`.
- Guard: if no profile row, `<Redirect href="/onboarding" />`.
- `onboarding.tsx`: change `router.replace('/')` to `router.replace('/profile/edit')`.

- [x] **Step 4: Run to verify it passes**

Run: `npx jest tests/profileEdit.test.tsx && npx tsc --noEmit`
Expected: PASS, typecheck clean.

- [x] **Step 5: Commit**

```bash
git add "app/(app)/profile/edit.tsx" "app/(app)/onboarding.tsx" tests/profileEdit.test.tsx
git commit -m "feat: add profile edit screen with photo management"
```

---

### Task 10: Full verification

- [x] **Step 1: Run all unit tests and typecheck**

Run: `npm test && npx tsc --noEmit`
Expected: all Jest suites pass; typecheck clean.

- [x] **Step 2: Run database tests**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: all pgTAP files pass, including the new 14 assertions.

- [x] **Step 3: Manual storage spot-check**

Run: `npx --yes supabase@latest start`, then in the app upload one photo and open its signed URL; confirm an anonymous `curl` of the object path (without a signed URL) is refused. Stop the stack with `npx --yes supabase@latest stop`.

- [x] **Step 4: Commit any fixes, then verify clean tree**

Run: `git status --short`
Expected: empty.

---

## Self-Review Notes

- Spec coverage: §7 data model → Tasks 1–2; §8 storage → Task 3, 7; §9 media → Tasks 5–6; §10 UI → Tasks 8–9; §11 testing → Tasks 1–9; §12 deferred → not built; §14 resolutions → reflected in Tasks 1–3, 7–9.
- Type consistency: `ProfileUpdateInput`, `PhotoRow`, `getMyProfile`, `getSignedPhotoUrl`, `buildPhotoPath`, `computeImageResize`, `createSignedUrlCache` are defined once and reused.
- Review Focus: each of the six items maps to a test in Tasks 2, 3, 6, 7, 8.
