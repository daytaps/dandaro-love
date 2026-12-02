# Dandaro Love — Profile & Media Design (Plan 2)

Date: 2026-12-02
Status: draft for approval
Related: `docs/DESIGN.md`, `docs/superpowers/plans/2026-12-01-dandaro-foundation.md`

## 1. Intent and why

The foundation lets a verified 18+ user create a minimal profile (`display_name`, `birth_date`). This plan turns that into a real dating profile: core identity and intent fields plus a private photo gallery. It is the prerequisite for discovery (Plan 3), which needs something worth browsing.

The differentiator is safety and trust, so photos must not be publicly addressable and profile data stays behind authentication and row-level security.

## 2. Goals

- Let a signed-in user edit core profile fields: display name, gender, who they are interested in, relationship intention, city/area, and a short bio.
- Let a user upload, order, remove, and choose a main photo, up to six photos.
- Store photos in a private Supabase Storage bucket and serve them through short-lived signed URLs.
- Enforce ownership and one-main-per-profile server-side, with tests.
- Keep the profile usable at low bandwidth.

## 3. Non-goals

- Discovery, liking, matching, filters (Plan 3).
- Selfie verification and badge (Safety plan).
- Photo moderation and review states (Safety plan).
- Cropping UI, filters, video, or animated photos.
- Interests, languages, lifestyle, prompts, school/work (deferred scope A, see §12).
- Contact import, blocking, account deletion (Safety plan).

## 4. Anti-goals (failure even if it works)

- A photo URL that anyone can open without signing in.
- A user reading or changing another user's photos or profile fields.
- More than one main photo, or zero main photos when photos exist.
- Storing biometric templates or deriving face data.
- Silent data loss when a photo is removed or replaced.

## 5. Constraints

- Expo SDK 58, React 19, RN 0.88, TypeScript, Expo Router. Routes in root `app/`.
- Supabase Postgres + Storage + RLS. Migrations live in `supabase/migrations/`.
- Jest only, with mocked Supabase for unit tests; pgTAP for database behaviour.
- Dual verification and 18+ already enforced by `0002_profile_guards.sql`; this plan must not weaken them.
- POPIA: photos and city are personal information. Purpose and deletion must be clear.
- Low-bandwidth market: compress before upload and avoid loading full-size originals.

## 6. Approaches considered

### Photo storage

1. **Public bucket** — simplest, permanent CDN URLs, cheapest. Rejected: a dating photo would be viewable by anyone holding the URL, forever. Fails the safety-first goal.
2. **Private bucket + short-lived signed URLs** — chosen. Requires a signed-in user to mint a URL; URLs expire; RLS gates object access. Slightly more code and a small signing cost.
3. **Private bucket + download-to-local cache** — strongest offline behaviour, but the most code and cache invalidation risk. Deferred; signed URLs are enough for now.

### Profile data layout

1. **Extend `profiles`** — chosen. One row per user; fields are 1:1 with the user; simplest joins and RLS.
2. **Separate `profile_details` table** — rejected for now; adds a join and a second ownership policy for no current benefit.

### Photos layout

1. **`photos` table** — chosen. Ordering, main flag, per-photo deletion, and per-photo RLS are natural.
2. **Array column on `profiles`** — rejected; ordering, uniqueness of main, and per-object cleanup get awkward.

## 7. Data model

New migration `0003_profile_fields.sql`:

```sql
alter table public.profiles
  add column gender text
    check (gender in ('woman','man','nonbinary','other','prefer_not_to_say')),
  add column interested_in text
    check (interested_in in ('women','men','everyone')),
  add column intention text
    check (intention in ('long_term','dating','friendship','unsure')),
  add column city text check (char_length(city) <= 100),
  add column bio text check (char_length(bio) <= 500);

alter table public.profiles
  add constraint profiles_display_name_not_blank
  check (char_length(btrim(display_name)) > 0);
```

All new columns are nullable so a profile can be completed over time. Discovery (Plan 3) will define completeness.

New migration `0004_photos.sql`:

```sql
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null unique,
  position int not null default 0 check (position >= 0),
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index photos_one_main
  on public.photos (profile_id)
  where is_main;

create index photos_profile_order
  on public.photos (profile_id, position);

alter table public.photos enable row level security;

create policy "photos_select_own" on public.photos
  for select to authenticated using (auth.uid() = profile_id);
create policy "photos_insert_own" on public.photos
  for insert to authenticated with check (auth.uid() = profile_id);
create policy "photos_update_own" on public.photos
  for update to authenticated using (auth.uid() = profile_id)
  with check (auth.uid() = profile_id);
create policy "photos_delete_own" on public.photos
  for delete to authenticated using (auth.uid() = profile_id);
```

Read access for other users is deliberately absent in Plan 2. Plan 3 adds a discovery/matched read policy; adding it later is additive.

Photo count limit, `0004_photos.sql` (server-side, six per profile):

```sql
create or replace function public.enforce_photo_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.photos where profile_id = new.profile_id) >= 6 then
    raise exception 'A profile can have at most 6 photos.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger enforce_photo_limit
  before insert on public.photos
  for each row execute function public.enforce_photo_limit();
```

Atomic main-photo selection and deletion, `0004_photos.sql`:

```sql
create or replace function public.set_main_photo(p_photo_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile_id uuid;
begin
  select profile_id into v_profile_id
    from public.photos
   where id = p_photo_id and profile_id = auth.uid();

  if v_profile_id is null then
    raise exception 'Photo not found.' using errcode = 'P0001';
  end if;

  update public.photos set is_main = false
   where profile_id = v_profile_id and is_main;
  update public.photos set is_main = true
   where id = p_photo_id;
end;
$$;

grant execute on function public.set_main_photo(uuid) to authenticated;

create or replace function public.delete_photo(p_photo_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_path text;
  v_was_main boolean;
begin
  select profile_id, storage_path, is_main
    into v_profile_id, v_path, v_was_main
    from public.photos
   where id = p_photo_id and profile_id = auth.uid();

  if v_profile_id is null then
    raise exception 'Photo not found.' using errcode = 'P0001';
  end if;

  delete from public.photos where id = p_photo_id;

  if v_was_main then
    update public.photos set is_main = true
     where id = (
       select id from public.photos
        where profile_id = v_profile_id
        order by position, created_at
        limit 1
     );
  end if;

  return v_path;
end;
$$;

grant execute on function public.delete_photo(uuid) to authenticated;
```

Note: `auth.uid()` is used inside a `security invoker` function; RLS also applies. The first update can transiently set zero mains inside the transaction, but the partial unique index only forbids two, and the function is atomic per transaction.

Deleting the main photo promotes the lowest-ordered remaining photo in the same transaction, so the no-zero-main rule holds for any profile that still has photos. Deleting the last photo leaves zero photos, which is allowed.

## 8. Storage

Bucket `profile-photos`, private, 5 MB limit, JPEG/PNG/WebP only.

Path convention: `{user_id}/{photo_id}.jpg`.

Storage policies (on `storage.objects`, bucket `profile-photos`, role `authenticated`):

- insert/select/update/delete allowed when `(storage.foldername(name))[1] = auth.uid()::text`.
- Bucket is created in a migration with `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('profile-photos','profile-photos', false, 5242880, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;`.

Serving: the client calls `createSignedUrl(path, 3600)` and caches the URL in memory until five minutes before expiry. The cache is keyed by `user_id` and is cleared whenever the auth session changes or the user signs out, so a shared device does not keep another account's bearer URLs. A pure cache helper is unit-tested.

Cleanup: removing a photo calls the `delete_photo` RPC, which returns the storage path; the client then removes the object. If the object delete fails, the row is already gone and the orphan is reported for later cleanup. Account deletion (Safety plan) must delete all objects because a DB cascade does not remove storage.

## 9. Media pipeline

Dependencies: `expo-image-picker` and `expo-image-manipulator` (install with `--legacy-peer-deps`).

Flow:

1. Pick one image from the library (or camera later).
2. Reject if the profile already has six photos.
3. Resize so the long edge is at most 1080 px, compress to JPEG quality 0.8.
4. Read bytes with `fetch(uri).then(r => r.arrayBuffer())`.
5. Generate the photo id on the client (`expo-crypto.randomUUID()`), build the path `{user_id}/{photo_id}.jpg`, and upload with `contentType: 'image/jpeg'`.
6. Insert the `photos` row with that explicit `id`, `storage_path`, `position` = (current max + 1, or 0), and `is_main = true` only when the profile has no photos yet. The row id and the path therefore always agree.
7. On failure after upload, attempt to remove the uploaded object to avoid orphans.

The main photo is the first uploaded. `set_main_photo` changes it. Positions are append order and may have gaps after deletion; list photos by `(position, created_at)`. Reordering and replacing a photo are out of scope; deleting is destructive, so the UI asks for confirmation first. The server also caps at six photos, so a direct API call cannot exceed the limit.

## 10. Client modules and UI

- `src/features/profile/profileApi.ts` (extend): `updateProfile(input)` with validation mirroring the DB checks; `getMyProfile()` returns profile plus photos.
- `src/features/profile/photoApi.ts`: `uploadPhoto(uri)`, `deletePhoto(photoId)`, `setMainPhoto(photoId)`, `getSignedPhotoUrl(path)`.
- `src/lib/signedUrlCache.ts`: pure expiry/caching logic.
- `src/lib/storagePath.ts`: `buildPhotoPath(userId, photoId)`.
- `app/(app)/profile.tsx`: shows photos (main first), fields, and an Edit button.
- `app/(app)/profile/edit.tsx`: form for core fields, photo grid with add/remove/set-main.
- Onboarding: after `createProfile`, route to `/profile/edit` instead of `/`.
- Discover placeholder (`app/(app)/index.tsx`) gets a link to Profile so the screen is reachable before navigation is built.
- Profile screens load the current profile; if no `profiles` row exists (deep link or web refresh before onboarding), redirect to `/onboarding`.
- The edit screen shows one line of privacy copy: "Photos are visible only to signed-in members. You can delete any photo at any time." Fuller POPIA purpose/retention copy lands with the Safety plan.

Client validation (also enforced in DB): gender/interested_in/intention in their sets, city ≤ 100, bio ≤ 500, display name non-blank, at most six photos.

## 11. Testing

Unit tests (mocked Supabase):

- `updateProfile` rejects invalid enums, over-long bio/city, blank display name; writes valid input.
- `uploadPhoto` rejects a seventh photo; uploads bytes then inserts the row with the generated id; first photo is main; cleans up the object when the insert fails.
- `deletePhoto` calls the `delete_photo` RPC and removes the returned object path; survives an object-delete failure.
- `setMainPhoto` calls the RPC.
- `signedUrlCache` returns a cached URL before expiry, refreshes after, and clears on auth change.
- `buildPhotoPath` produces `{user_id}/{photo_id}.jpg`.

pgTAP (`supabase/tests/profile_media_test.sql`):

- Invalid `gender`/`intention` and over-long `bio`/`city` are rejected by the CHECK constraints; a blank display name is rejected.
- User A cannot select, insert, update, or delete user B's photos.
- Two main photos for one profile violate the partial unique index.
- A seventh photo is rejected by the trigger.
- Deleting the main photo promotes the next photo; deleting a profile cascades its photos.
- `set_main_photo` flips the flag for the owner and raises for a non-owner.
- The `profile-photos` bucket is private (`storage.buckets.public = false`), the four owner-folder policies exist, and an anonymous role cannot read `storage.objects`. Full signed-URL behaviour is checked manually in the local stack.

CI stays Jest + typecheck; pgTAP runs locally with Docker.

## 12. Deferred (scope A) and later plans

- Scope A fields: interests, languages, lifestyle, prompts, optional school/work.
- Safety plan: photo moderation state, selfie verification badge, report/hide photos, account deletion storage cleanup, block list.
- Plan 3: photo read policy for discovery/matches, completeness gate, distance/city filters.

## 13. Open questions left to the builder

- Exact camera-vs-library entry points; Plan 2 starts with library only.
- Drag reordering is deferred; positions are append order with gaps allowed.
- Onboarding routes to Edit rather than blocking; discovery gating is Plan 3.

## 14. Builder-check resolutions

These were settled after the builder review:

- Deleting the main photo promotes the lowest-ordered remaining photo via the `delete_photo` RPC.
- The photo id is generated client-side and is the same UUID used in the storage path and the row.
- Server enforces a non-blank display name and a six-photo cap, not just the client.
- Replacing a photo is out of scope; deleting asks for confirmation.
- Storage privacy is tested at the bucket/policy level with pgTAP; signed URLs are checked manually.
- Positions may have gaps; list order is `(position, created_at)`.
- The signed-URL cache is scoped by user and cleared on auth change.
- Profile screens redirect to onboarding when no profile row exists.
- Minimal privacy copy ships now; full POPIA copy lands with the Safety plan.
