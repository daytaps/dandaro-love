# Guest Browsing and Phone Input — Design

Date: 2026-12-06
Status: approved
Depends on: Plan 1 (foundation), Plan 2 (profile and media), Plan 3 (discovery and matching)

## 1. Intent

Let people see the Discover page before they register, without breaking the promise that profile photos are visible only to signed-in members. Guests browse a minimal preview; liking, matching, and photos require sign-up.

Separately, make the phone field accept international and local formats and show a live preview of the number the app will send.

## 2. Goals

- Guests land on Discover instead of being redirected to sign-up.
- Guests scroll a list of minimal profile previews: first name, age, city, silhouette.
- Like, pass, profile detail, filters, and tabs that need an account lead to sign-up.
- Guests cannot read profile photos, bios, gender, interested-in, intentions, or profile ids.
- Signed-in behaviour stays unchanged: tabs, swipe deck, filters, matches.
- Phone input accepts `+27...`, local `0...`, and digits already carrying the country code.
- Phone field shows a live international preview and a clear invalid error.

## 3. Non-goals

- Guest likes, matches, conversations, or saved state.
- A guest city picker, geolocation, or personalised guest feed.
- Profiles without a photo appearing to guests.
- Changing photo visibility for signed-in users.
- Country picker for phone input; default is South Africa for now.
- Localising the phone placeholder beyond en-GB copy.

## 4. Anti-goals

- Any photo readable without signing in.
- Guest API returning profile ids, bios, gender, interested-in, or intentions.
- Hiding who can appear: only complete, discoverable profiles with a city and a photo may appear.
- A guest seeing someone who has hidden themselves.
- Reusing the authenticated discovery RPC for anonymous callers.
- Breaking existing `normalizeE164` callers or the existing phone tests.

## 5. Constraints

- Expo + Supabase, existing RLS patterns, pgTAP + Jest, migrations in `supabase/migrations/`.
- Private `profile-photos` bucket and signed URLs stay as they are.
- Profiles already enforce 18+ and both phone and email confirmation at insert/update time.
- `settings.discoverable` defaults to true when no settings row exists.
- Routes live in root `app/`; only route files belong there.
- No new native module; phone parsing must work on web and native.
- Local development uses a test OTP in `supabase/config.jsonc`; it must not reach hosted or production.

## 6. Approaches and decisions

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Guest photos | show, blur, silhouette | silhouette | keeps the existing promise and avoids public photo exposure |
| Guest feed basis | default city, all cities, geolocate | all cities, random | no location prompt, simple, broad preview |
| Guest layout | swipe deck, vertical scroll | vertical scroll | view-only browsing fits a list; swipe implies decisions |
| Guest data | full public profile, minimal card | minimal card | data minimisation for logged-out viewers |
| Profile detail | allow, prompt sign-up | prompt sign-up | detail carries photo, bio, orientation |
| Guest RPC | reuse authenticated RPC, new anon RPC | new anon RPC | keeps auth checks and returned fields separate |
| Phone library | hand-rolled, libphonenumber-js | libphonenumber-js | real validation and formatting, no native code |
| Phone default | ZA, country picker | ZA for now | agreed; picker deferred until funded |
| Preview | none, international format | international live preview | user asked to see the corrected number |

## 7. Phone input

### Dependency

Add `libphonenumber-js`. It is pure JavaScript and works on web and native without a development build.

### Parsing

`src/lib/phone.ts` exposes:

- `parsePhoneInput(raw: string, defaultCountry = 'ZA')` returning `{ e164, international, national } | null`. Empty or invalid input returns `null`; there is no half-valid object.
- `normalizeE164(raw: string, defaultCountry?: string)` kept for existing callers. A `+` number parses as international. A number without `+` requires a default country.

International-without-plus rule: when the input has no `+` and no `00`, first try `+` plus the cleaned digits. If that parses as a valid international number, use it; otherwise parse with the default country. This keeps `27821234567` as `+27821234567` and sends `0620197353` through the ZA path.

Rules:

- Trim, then remove spaces, hyphens, dots, and parentheses before parsing.
- Accept `+` international format.
- Accept a leading `00` as an international prefix.
- With no `+` and no `00`, parse in the default country. A leading `0` is replaced by that country's code by the library.
- Reject numbers the library marks invalid.
- Return E.164 for the auth call and an international display string for the preview.
- Default country is `ZA` for this plan.

### Sign-up screen

- Placeholder: `Phone number (e.g. 082 123 4567 or +27 82 123 4567)`.
- Under the field show the international preview, for example `+27 62 019 7353`, when parsing succeeds.
- Show `Enter a valid phone number.` when the field is non-empty and `parsePhoneInput` returns `null`.
- `Send phone code` stays disabled until the number is valid and the email field is non-empty.
- The normalized E.164 value is what `requestPhoneOtp` sends.
- Existing en-GB copy and visual style stay.

## 8. Guest feed data

### Migration

New `supabase/migrations/0012_guest_candidates.sql`.

Function:

```sql
get_guest_candidates(p_limit int default 20)
returns table (
  first_name text,
  age int,
  city_name text
)
```

- `security definer`, `stable`, `set search_path = ''`.
- Does not require auth.
- Clamps the limit to 1–50, default 20.
- Returns only profiles where all hold:
  - `city_id` is not null;
  - `gender` and `interested_in` are not null;
  - at least one row in `photos`;
  - `settings.discoverable` is true or no settings row exists;
  - computed age is at least 18.
- Returns `split_part(btrim(display_name), ' ', 1)` as `first_name`.
- Returns computed age, not `birth_date`.
- Returns the city name, not the city id.
- Orders by `random()`.
- Revokes from `public`; grants execute to `anon` and `authenticated`.
- Never returns `id`, photo paths, bio, intention, gender, or interested-in.

No table or policy changes. No photo or storage policy changes.

### Client

`src/features/discovery/discoveryApi.ts` gains:

- `GuestCandidate = { firstName: string; age: number; cityName: string }`.
- `getGuestCandidates(limit = 20): Promise<GuestCandidate[]>`, which does not call `requireSession` and maps the RPC rows.

## 9. Client behaviour and UI

### Layout

`app/(app)/_layout.tsx`:

- Loading: spinner, unchanged.
- Signed in: current tabs.
- Guest: Discover only. Hide the tab bar and hide `matches` and `profile` (`href: null`). Filters, edit, onboarding, user, and match routes stay hidden.
- Guests are no longer redirected to sign-up from the group root.

### Discover screen

`app/(app)/index.tsx` branches on `useSession().session`.

Signed-in path stays exactly as it is today.

Guest path:

- Load `getGuestCandidates()`; show a spinner while loading.
- Vertical `FlatList`/`ScrollView` of cards.
- Card: silhouette placeholder in the photo area, first name and age, city.
- No photo request, no bio, no intention, no profile link.
- Header: `Discover` and a `Sign up` link to `/sign-up`.
- Sticky or bottom call to action: `Sign up to like and match.`
- Tapping a card or the call to action opens `/sign-up`.
- No Like or Pass buttons.
- Empty state: `No profiles to show yet.` plus sign-up call to action.
- Error state: en-GB message and a retry; never a full-screen dead end without a route forward.

### Route guards

Every account route redirects guests to `/sign-up`: `matches`, `profile`, `profile/edit`, `filters`, `onboarding`, `user/[id]`, and `match/[id]`. Implement this once in `app/(app)/_layout.tsx`: a guest on any path other than `/` is redirected to `/sign-up`. The guard is session-only, never profile-completeness, so a newly signed-up user can still reach `/onboarding`. Server-side auth also rejects guest API calls.

## 10. Security and privacy

- Photos remain private; anonymous storage reads stay denied by policy.
- Guests receive only first name, age, and city. No stable ids, so the feed cannot be enumerated back to profiles.
- The RPC is read-only and cannot like, pass, or match.
- `record_swipe`, `get_discovery_candidates`, `get_public_profile`, and `get_my_matches` keep requiring auth.
- `get_guest_candidates` is `security definer`; its eligibility predicate is the privacy boundary and must be tested with hidden and incomplete profiles.
- The existing profile copy "Photos are visible only to signed-in members" stays true.
- Test OTP and placeholder Twilio credentials in local config must be removed before any hosted configuration push.
- Repeated anonymous calls could infer the set of eligible profiles from random first-name/age/city rows. This plan accepts that residual risk: no stable ids and only minimal fields are exposed, with no rate limit. Revisit if abuse appears.

## 11. Testing

pgTAP, new `supabase/tests/guest_candidates.sql`:

- Anon can execute `get_guest_candidates`; it returns rows.
- Hidden profiles (`discoverable = false`) are excluded.
- Profiles with no city, no gender, no interested-in, or no photo are excluded.
- Under-18 profiles are excluded.
- Returned columns are only `first_name`, `age`, `city_name`; no id or photo path.
- First name is the first token of the display name.
- Anon still cannot execute `get_discovery_candidates`.
- Anon still cannot read `profile-photos` objects.
- `record_swipe` as anon is rejected.

Jest:

- `getGuestCandidates` calls the RPC without a session and maps rows.
- Discover as guest renders minimal cards and the sign-up call to action.
- Guest card and call to action route to `/sign-up`.
- Guests see no Like or Pass buttons.
- Guest is not redirected away from Discover.
- Signed-in Discover still renders the swipe deck.
- Every account route redirects a guest to `/sign-up`; the guard ignores profile completeness.
- Phone parser: international, local with leading zero, spaces, international digits without `+`, `00` prefix, invalid, too short; invalid returns `null`.
- Sign-up shows the international preview and blocks send on invalid input.

Run `npx jest`, `npx tsc --noEmit`, and the local Supabase test suite.

## 12. Builder calls

- Guest feed limit 20, random order, no pagination in this plan.
- First name is the first whitespace-separated token of `display_name`.
- Silhouette is a neutral placeholder; no blurred photo pipeline.
- Guest hidden tabs rather than locked tabs.
- Phone preview appends the international format in muted text; no extra helper icon.
- `00` is accepted as an international prefix.
- No guest profile detail page in this plan.
- All copy en-GB.

## 13. Deferred

Country picker for phone numbers, guest pagination, personalised guest feed, guest city choice, blurred photo preview, phone number change flow, and hosted deployment of the local email template.
