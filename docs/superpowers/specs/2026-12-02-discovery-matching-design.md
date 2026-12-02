# Discovery and Matching — Design

Date: 2026-12-02
Status: draft for approval
Depends on: Plan 1 (foundation), Plan 2 (profile and media)

## 1. Intent

Turn the profile app into a dating app: show one eligible profile at a time, record like or pass, and create a match and conversation when two people like each other. Safety-first: respects both people's gender preferences, keeps photos behind authentication, and limits mass liking.

## 2. Goals

- City-based discovery with an optional distance radius, no GPS permission.
- One profile card at a time with like and pass.
- Match only on mutual like, created atomically with a conversation shell.
- Filters: age range, distance, relationship intention; hide-me toggle.
- A basic matches list after a match.
- Server-enforced eligibility and rate limits.

## 3. Non-goals

- GPS or live location.
- Push notifications.
- Chat messages, unread counts, message previews (Plan 4).
- Block and report filtering (Plan 5). The deck query leaves a seam for it.
- Photo verification badge (Plan 5).
- Rewind or undo.
- Paid boosts, super likes, or likes-you list.

## 4. Anti-goals

- Showing someone to a user who cannot reciprocate (wrong gender preference either way).
- Showing a profile with no photo.
- Letting a user like themselves or see already-decided profiles again.
- Any photo readable without signing in.
- A script liking hundreds of profiles per minute.

## 5. Constraints

- Expo + Supabase, existing RLS patterns, pgTAP + Jest, migrations in `supabase/migrations/`.
- Existing `profiles.city` is free text; Plan 2 screens use it.
- Photos are in private bucket `profile-photos`; Plan 2 storage policy is owner-only. Discovery needs authenticated read of other users' photos.
- No PostGIS. City centers plus a SQL haversine expression are enough.

## 6. Approaches and decisions

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Distance | free text city; city centers; GPS | city centers | distance without location permission |
| Who appears | my filter only; mutual; mutual gender only | mutual | no wasted likes, respects both |
| Passes | session only; stored; stored with undo | stored, no undo | clean deck, Tinder-like |
| Match creation | match only; match + conversation; plus push | match + conversation | Plan 4 has nothing to backfill |
| Filters | session; settings table; device | settings table | persists, reused in Plan 5 |
| Hide me | defer; add now | add now | deck query needs it |
| Plan 3 UI | deck only; deck + matches; plus chat | deck + matches | match flow is visible |

Remaining choices are builder calls, listed in section 11.

## 7. Data model

New migrations after `0005_storage.sql`.

### `cities`

- `id uuid pk`
- `name text not null`
- `country_code char(2) not null`
- `latitude double precision not null`
- `longitude double precision not null`
- unique `(lower(name), country_code)`

Seeded cities: South Africa — Johannesburg, Pretoria, Cape Town, Durban, Gqeberha, Bloemfontein, East London, Polokwane, Mbombela, Kimberley, Rustenburg, Pietermaritzburg. Zimbabwe — Harare, Bulawayo, Mutare, Gweru, Masvingo, Victoria Falls. Zambia — Lusaka, Ndola, Kitwe, Livingstone. Botswana — Gaborone, Francistown. Namibia — Windhoek, Swakopmund. Mozambique — Maputo, Beira. Each country also gets one `Other (<country>)` row at its centroid, so anyone unlisted can still choose a city. Readable by `authenticated`; writes service-role only.

### `profiles` change

- Add `city_id uuid references cities(id)`.
- Backfill: trim, lowercase, strip a trailing `, <country>`, map aliases (for example `port elizabeth` to Gqeberha), then match city name. Unmatched non-empty values map to that country's `Other` row when the country is known; otherwise `city_id` stays null.
- Add a check that `city_id` is not null before a profile can appear in discovery; the edit screen requires a city.
- Drop the old `city` text column after backfill.

### Canonical field values

Plan 2 shipped a mismatch: `0003_profile_fields.sql` allows `nonbinary`, `dating`, `friendship`, `unsure`, while `profileOptions.ts` sends `non_binary`, `short_term`, `friends`, `figuring_out`. One set must win before discovery predicates are written.

Chosen set:

- `gender`: `woman`, `man`, `nonbinary`, `other`, `prefer_not_to_say`.
- `interested_in`: `women`, `men`, `everyone`.
- `intention`: `long_term`, `short_term`, `friends`, `figuring_out`.

Migration work: change the intention check, backfill `dating` to `short_term`, `friendship` to `friends`, `unsure` to `figuring_out`; change the client value `non_binary` to `nonbinary`. Update UI labels and any Plan 2 tests that assume the old strings.

### `settings`

One row per user, created on demand.

- `user_id uuid pk references profiles(id) on delete cascade`
- `discoverable boolean not null default true`
- `min_age int not null default 18 check (min_age >= 18)`
- `max_age int not null default 99 check (max_age <= 99 and max_age >= min_age)`
- `max_distance_km int null check (max_distance_km is null or max_distance_km >= 0)` — null means any distance
- `intention text null check (...)` — null means any
- timestamps

RLS: own row select/insert/update. A missing row means the defaults above; the client creates the row when filters are opened or saved, and the deck RPC treats absence as the defaults.

### `likes`

- `liker_id uuid not null references profiles(id) on delete cascade`
- `target_id uuid not null references profiles(id) on delete cascade`
- `type text not null check (type in ('like','pass'))`
- `created_at timestamptz not null default now()`
- primary key `(liker_id, target_id)`
- check `liker_id <> target_id`
- index on `target_id` for match lookup

RLS: select only rows where `liker_id = auth.uid()`. No insert, update, or delete policy for clients. `record_swipe` is the only writer, so the cap and the match transaction cannot be bypassed.

### `matches`

- `id uuid pk`
- `user_a uuid not null references profiles(id) on delete cascade`
- `user_b uuid not null references profiles(id) on delete cascade`
- `created_at timestamptz not null default now()`
- check `user_a < user_b` so one row per pair
- unique `(user_a, user_b)`

RLS: select where `auth.uid()` is either user. No direct writes.

### `conversations`

- `id uuid pk`
- `match_id uuid not null unique references matches(id) on delete cascade`
- `created_at timestamptz not null default now()`

RLS: select where the match includes `auth.uid()`. No direct writes.

### Storage policy change

Replace `profile_photos_select_own` with a visibility function, `public.can_view_profile_photo(object_name text)`, and a select policy that calls it. The function is security definer, requires an authenticated caller, and allows a photo when any of these hold:

- the first path segment is the caller's own id;
- the owner is discoverable and has a city and photo;
- the caller shares a match with the owner.

This lets clients sign eligible discovery photos without letting a signed-in user list every object in the bucket. Insert, update, and delete stay owner-folder only. Anonymous requests get nothing. Update the Plan 2 storage pgTAP test.

## 8. Server behavior

### Eligibility

A candidate appears only when all hold:

- I have a `city_id`, `gender`, and `interested_in`. Otherwise the deck is empty and Discover prompts me to finish my profile.
- Candidate has a profile, a `city_id`, at least one photo, and `settings.discoverable` is true (missing settings row counts as true).
- Candidate has not already passed me; a like from me could never match.
- Candidate is not me and I have not liked or passed them.
- Mutual gender: candidate gender is in my `interested_in`, and my gender is in the candidate `interested_in`. `everyone` matches any gender. Non-binary users are reachable through `everyone` only.
- Candidate age is between my `min_age` and `max_age`.
- If my `max_distance_km` is not null, haversine distance between my city center and the candidate's city center is within it.
- If my `intention` filter is not null, candidate `intention` equals it.

The deck's main photo is `is_main` when present, otherwise the first photo by `(position, created_at)`. A migration backfills one `is_main` for every profile that has photos but no main, and the upload path sets the first uploaded photo as main.

### Deck ordering

Order by distance ascending, then random. Batch size 10, fetched by RPC and replenished as the deck empties.

### RPCs

- `get_discovery_candidates(p_limit int default 10)` — security definer, requires auth, applies eligibility and ordering, returns profile id, display name, age, city name, main photo storage path, bio, intention, gender.
- `record_swipe(p_target uuid, p_type text)` — security definer, requires auth. Re-runs the full eligibility check at swipe time, not just self, type, and duplicates. If the card went stale (target hid, passed me, changed filters, lost a photo), record nothing and return `{ matched: false, match_id: null, stale: true }`. Rejects duplicates with a clear error. Enforces the daily like cap. On mutual like, inserts the match (`user_a < user_b`) and its conversation in the same transaction. Returns `{ matched boolean, match_id uuid null, stale boolean }`.
- `get_public_profile(p_profile_id uuid)` — security definer, requires auth. Returns display name, age (not `birth_date`), city, bio, intention, gender, and photos, only when the target is discoverable or shares a match with me. Used by the full-profile view.
- `get_my_matches()` — security definer, requires auth. Returns one row per match: `match_id`, other profile id, display name, main photo storage path, and `created_at`, newest first. Used by the matches tab.

### Rate limit

Maximum 200 likes per user per UTC day. Passes are not capped. Exceeding returns a clear error.

## 9. Client behavior and UI

- Tabs: Discover, Matches, Profile. `profile/edit` and filters open above the tabs.
- Discover: card with main photo, name, age, city, intention. Swipe left/right and buttons. Tap opens the full profile. Empty state offers "Expand filters". Missing city shows a city prompt.
- Filters: age range, distance tiers (same city, 25 km, 50 km, 100 km, any), intention, hide-me toggle. Defaults: 18–99, 50 km, any intention, discoverable.
- Match modal: "It's a match", Keep swiping, Send message (opens match placeholder until Plan 4).
- Matches: list of matches with main photo and name; tap opens placeholder chat screen.
- All candidate photo URLs are short-lived signed URLs from Plan 2.

## 10. Testing

pgTAP:

- Cities readable, not writable by authenticated.
- Settings RLS own row only; missing row falls back to defaults in the deck.
- Likes RLS: own liker rows only; direct insert denied.
- Mutual like creates exactly one match and one conversation.
- Non-mutual like creates no match.
- Duplicate swipe, self-swipe, and stale swipe rejected; stale swipe writes nothing.
- Rate limit rejects the 201st like.
- Deck excludes self, decided, passed-me, hidden, no-photo, wrong mutual gender, out-of-range age, out-of-radius city, and wrong intention.
- Deck orders by distance then random (assert city grouping, not exact random order).
- Matches RPC returns only my matches, with the other person and their main photo.
- Intention and gender values accept the canonical set and reject old mismatched values.
- Storage: authenticated can sign another eligible user's profile photo; a non-eligible signed-in user cannot; anonymous cannot. Authenticated listing does not expose every object in the bucket.

Jest:

- Discovery API calls the RPCs and maps rows.
- Filters save and load through settings.
- Discover screen renders a card, like/pass call the API, match modal appears.
- Matches screen lists matches and opens the placeholder.

## 11. Builder calls (Tinder-like defaults)

- Age range defaults 18–99.
- Distance tiers: same city, 25, 50, 100 km, any; default 50 km.
- Batch size 10.
- Profile needs at least one photo to appear.
- No undo, no rewind, no likes-you list.
- Intention filter defaults to any; intention still shows on the card.
- Daily like cap 200; UTC reset.
- No push notifications in this plan.
- City is a required picker; existing free-text values are backfilled where possible, unmatched values map to `Other (<country>)`, and remaining nulls block discovery until set.
- Tab layout replaces the current single stack.
- Match placeholder route is `/match/[id]`.
- Likes are RPC-only; no client insert policy.
- The stale-swipe response is not an error; the client drops the card and continues.
- Canonical values follow the client set; the intention constraint and client `non_binary` value are fixed in this plan.
- Photo visibility is path-scoped through `can_view_profile_photo`, not bucket-wide.

## 12. Deferred

GPS distance, push notifications, chat, blocks/reports filtering, verification badge, moderation states on photos and messages, randomized recommendation models.
