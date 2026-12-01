# Dandaro Love — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Dandaro Love app foundation: an Expo + TypeScript app that lets a user sign up with a phone number and an email (both OTP-verified), pass an 18+ age gate, and create a minimal dating profile, with Supabase, row-level security, and CI in place.

**Architecture:** Expo Router app with file-based routes; Supabase (Postgres + Auth) as backend; shared business logic in `src/lib` tested with Jest; RLS enforced in SQL and tested with pgTAP; the client holds a typed Supabase client and a session provider that guards authenticated routes.

**Tech Stack:** Expo (React Native + TypeScript), Expo Router, Supabase (Postgres, Auth), `@supabase/supabase-js`, Jest (`jest-expo`) + `@testing-library/react-native`, pgTAP via `supabase test db`, GitHub Actions.

**Spec:** `D:\dandaro-love\docs\DESIGN.md`

## Global Constraints

- Minimum age is **18** (`MIN_AGE = 18`). Enforced client-side for UX and server-side for trust.
- Platforms: iOS, Android, web/PWA from one codebase (Expo).
- Backend: Supabase. All app data reads/writes are protected by Row-Level Security.
- Auth at foundation stage: **dual verification** via Supabase Auth — a phone OTP (SMS provider, e.g. Twilio, configured in Supabase) and an email OTP, both required. A profile cannot be created until both are verified. Tests mock the Supabase auth calls; the SMS provider is configured by environment, not in code.
- Phone identity is stored normalised to **E.164**; email is stored lower-cased and trimmed.
- UI copy language: **en-GB**.
- POPIA: do not store biometric templates. Foundation stores no biometrics.
- Source root: `D:\dandaro-love`.
- Test runner: **Jest** only (`jest-expo` preset). No second runner.
- All commands run with `workdir` at `D:\dandaro-love`; do not `cd` inside commands.

## Review Focus

These inputs are implied by the spec and will break a real user if unpinned; each has a test in the owning task.

1. **Age boundary** — a user whose 18th birthday is today, yesterday, or tomorrow; born on 29 February. Gate must admit exactly-on-birthday, reject one day early. (Task 3)
2. **Non-ASCII names** — Shona/Ndebele/Afrikaans names with diacritics or apostrophes (e.g. `Nhàkarédzo`, `O'Brien`) must store and read back unchanged. (Task 7)
3. **OTP partial sessions** — a failed or expired code must not create a profile row or grant an authenticated session. (Tasks 4, 7)
4. **RLS isolation** — a signed-in user querying another user's profile via the client must receive zero rows, never the other row. (Task 6)
5. **Unguarded deep link / web refresh** — opening an `(app)` route while unauthenticated must redirect to sign-in, not render app screens or crash. (Task 5)
6. **Dual-verification gate** — a user with only the phone verified (email unverified) or only the email verified must not create or activate a profile. (Task 7)
7. **Phone/email normalisation** — the same phone number entered with spaces or local ZA format must normalise to one E.164 value, or be rejected with a clear error. Two formats must never create two identities. (Task 4)

---

### Task 1: Scaffold Expo Router app + Jest harness

**Files:**
- Create (via scaffold, then move): `package.json`, `tsconfig.json`, `app.json`, `app/_layout.tsx`, `app/index.tsx`, `babel.config.js`, `.gitignore`
- Create: `src/lib/constants.ts`
- Create: `tests/constants.test.ts`
- Modify: `package.json` (add `test` script)

**Interfaces:**
- Produces: `MIN_AGE` number constant exported from `src/lib/constants.ts` (value `18`).

- [x] **Step 1: Scaffold into a temp dir, then move into the repo root**

Run:
```pwsh
npx create-expo-app@latest .scaffold --template blank-typescript
```
Then move its contents into the repo root (keep `docs/`), and delete `.scaffold`. Confirm `package.json`, `app.json`, `tsconfig.json`, `App.tsx` exist at `D:\dandaro-love`.

- [x] **Step 2: Add Expo Router and file-based routes**

Run:
```pwsh
npx expo install expo-router react-native-safe-area-context react-native-screens expo-linking expo-constants expo-status-bar
```
Set `app.json` `plugins` to include `"expo-router"`, and set the `"main"` entry in `package.json` to `"expo-router/entry"`. Create `app/_layout.tsx` exporting a default `Stack` layout. Create `app/index.tsx` rendering the text `Dandaro Love`. Remove `App.tsx`.

- [x] **Step 3: Add Jest harness**

Run:
```pwsh
npx expo install jest-expo jest @types/jest -- --save-dev
npx expo install @testing-library/react-native -- --save-dev
```
Add to `package.json`:
```json
"scripts": { "test": "jest", "test:watch": "jest --watch" },
"jest": { "preset": "jest-expo", "setupFilesAfterEnv": ["@testing-library/react-native/extend-expect"] }
```

- [x] **Step 4: Write the failing test for the constant**

`tests/constants.test.ts`:
```ts
import { MIN_AGE } from '../src/lib/constants';

test('minimum age is 18', () => {
  expect(MIN_AGE).toBe(18);
});
```

- [x] **Step 5: Run the test to verify it fails**

Run: `npx jest tests/constants.test.ts`
Expected: FAIL — cannot find module `../src/lib/constants`.

- [x] **Step 6: Implement the constant**

`src/lib/constants.ts`:
```ts
export const MIN_AGE = 18;
```

- [x] **Step 7: Run the test to verify it passes**

Run: `npx jest tests/constants.test.ts`
Expected: PASS (1 test).

- [x] **Step 8: Commit**

```pwsh
git init; git add -A; git commit -m "chore: scaffold Expo Router app with Jest harness"
```

---

### Task 2: Supabase client + typed DB module

**Files:**
- Create: `src/lib/supabase.ts`
- Create: `src/types/db.ts`
- Create: `.env.example`
- Test: `tests/supabase.test.ts`

**Interfaces:**
- Produces: `supabase` — a `SupabaseClient<Database>` singleton from `src/lib/supabase.ts`.
- Produces: `Database` type in `src/types/db.ts` covering `profiles` (see Task 6 schema). Hand-written minimal typing is acceptable; no codegen required.
- Consumes: nothing.

- [x] **Step 1: Install the SDK**

Run: `npx expo install @supabase/supabase-js @react-native-async-storage/async-storage`

- [x] **Step 2: Write the failing test**

`tests/supabase.test.ts`:
```ts
import { supabase } from '../src/lib/supabase';

test('supabase client is created with an auth session store', () => {
  expect(supabase).toBeDefined();
  expect(typeof supabase.auth.getSession).toBe('function');
});
```

- [x] **Step 3: Run it to verify it fails**

Run: `npx jest tests/supabase.test.ts`
Expected: FAIL — cannot find module `../src/lib/supabase`.

- [x] **Step 4: Implement the client**

`src/lib/supabase.ts` reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from `process.env`, creates the client with `auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false }`, and exports `supabase`. `.env.example` lists both keys with placeholder values.

- [x] **Step 5: Run the test to verify it passes**

Run: `npx jest tests/supabase.test.ts`
Expected: PASS.

- [x] **Step 6: Commit**

```pwsh
git add src tests .env.example; git commit -m "feat: add Supabase client and typed DB module"
```

---

### Task 3: Age-eligibility logic (boundary-safe)

**Files:**
- Create: `src/lib/age.ts`
- Test: `tests/age.test.ts`

**Interfaces:**
- Consumes: `MIN_AGE` from `src/lib/constants.ts`.
- Produces: `isEligibleForDating(birthDate: Date, now: Date, minAge?: number): boolean` from `src/lib/age.ts`. Returns `true` when the person has reached `minAge` (default `MIN_AGE`) on or before `now`. Compares calendar parts, not raw milliseconds.

- [x] **Step 1: Write the failing tests (covers Review Focus #1)**

`tests/age.test.ts`:
```ts
import { isEligibleForDating } from '../src/lib/age';

const now = new Date('2026-12-01T12:00:00Z');

test('exactly 18th birthday today is eligible', () => {
  expect(isEligibleForDating(new Date('2008-12-01T00:00:00Z'), now)).toBe(true);
});
test('one day short of 18 is not eligible', () => {
  expect(isEligibleForDating(new Date('2008-12-02T00:00:00Z'), now)).toBe(false);
});
test('29 February birth handled in a non-leap year', () => {
  expect(isEligibleForDating(new Date('2008-02-29T00:00:00Z'), now)).toBe(true);
  expect(isEligibleForDating(new Date('2010-02-29T00:00:00Z'), now)).toBe(false);
});
```

- [x] **Step 2: Run to verify it fails**

Run: `npx jest tests/age.test.ts`
Expected: FAIL — cannot find module `../src/lib/age`.

- [x] **Step 3: Implement `isEligibleForDating`**

Use UTC year/month/day comparison: compute the date `birthDate` plus `minAge` years and check it is `<= now` by calendar parts. Note a one-line comment on the leap-year handling.

- [x] **Step 4: Run to verify it passes**

Run: `npx jest tests/age.test.ts`
Expected: PASS (3 tests).

- [x] **Step 5: Commit**

```pwsh
git add src/lib/age.ts tests/age.test.ts; git commit -m "feat: add boundary-safe age eligibility check"
```

---

### Task 4: Dual-verification sign-up (phone OTP + email OTP)

**Files:**
- Create: `app/(auth)/sign-up.tsx`
- Create: `app/(auth)/verify-phone.tsx`
- Create: `app/(auth)/verify-email.tsx`
- Create: `app/(auth)/_layout.tsx`
- Create: `src/lib/phone.ts`
- Create: `src/features/auth/authApi.ts`
- Test: `tests/phone.test.ts`
- Test: `tests/authApi.test.ts`

**Interfaces:**
- Consumes: `supabase` from `src/lib/supabase.ts`.
- Produces: `normalizeE164(raw: string, defaultCountry?: string): string | null` from `src/lib/phone.ts`. Returns an E.164 string (leading `+`, digits only) or `null` when unparseable.
- Produces, from `src/features/auth/authApi.ts`:
  - `requestPhoneOtp(phone: string): Promise<void>` — validates E.164, calls `supabase.auth.signInWithOtp({ phone })`, throws on error.
  - `verifyPhoneOtp(phone: string, token: string): Promise<void>` — calls `supabase.auth.verifyOtp({ phone, token, type: 'sms' })`, throws on error.
  - `requestEmailOtp(email: string): Promise<void>` — validates lower-cased trimmed email, requires an existing session, calls `supabase.auth.updateUser({ email })`, throws on error.
  - `verifyEmailOtp(email: string, token: string): Promise<void>` — calls `supabase.auth.verifyOtp({ email, token, type: 'email_change' })`, throws on error.
  - None of these create profiles.
- Produces: routes `/sign-up`, `/verify-phone`, `/verify-email`.
- Note: phone OTP establishes the session; email is then attached to the same Supabase user and verified. Configure the Supabase email template to include `{{ .Token }}` so email verification uses a code.

- [x] **Step 1: Write the failing phone-normalisation tests (covers Review Focus #7)**

`tests/phone.test.ts`:
```ts
import { normalizeE164 } from '../src/lib/phone';

test('strips spaces from an E.164 number', () => {
  expect(normalizeE164('+27 82 123 4567')).toBe('+27821234567');
});
test('local ZA format becomes E.164', () => {
  expect(normalizeE164('0821234567', 'ZA')).toBe('+27821234567');
});
test('garbage returns null', () => {
  expect(normalizeE164('not-a-number')).toBeNull();
});
```

- [x] **Step 2: Run to verify it fails**

Run: `npx jest tests/phone.test.ts`
Expected: FAIL — cannot find module `../src/lib/phone`.

- [x] **Step 3: Implement `normalizeE164`**

Strip spaces, dashes, and parentheses; accept a leading `+` international number or a local number with `defaultCountry` (support at least `ZA` → `+27`, dropping a single leading `0`). Return `null` when the result is not a plausible E.164 (7–15 digits after `+`).

- [x] **Step 4: Run to verify it passes**

Run: `npx jest tests/phone.test.ts`
Expected: PASS (3 tests).

- [x] **Step 5: Write the failing auth API tests (covers Review Focus #3)**

`tests/authApi.test.ts` mocks `../src/lib/supabase` with `auth: { signInWithOtp: jest.fn(), verifyOtp: jest.fn(), updateUser: jest.fn(), getSession: jest.fn() }`:
```ts
test('empty phone is rejected without calling the API', async () => {
  await expect(requestPhoneOtp('')).rejects.toThrow();
  expect((supabase.auth.signInWithOtp as jest.Mock)).not.toHaveBeenCalled();
});
test('invalid email is rejected without calling updateUser', async () => {
  await expect(requestEmailOtp('not-an-email')).rejects.toThrow();
  expect((supabase.auth.updateUser as jest.Mock)).not.toHaveBeenCalled();
});
test('rejected SMS code throws (no silent success)', async () => {
  (supabase.auth.verifyOtp as jest.Mock).mockResolvedValue({ error: { message: 'invalid' } });
  await expect(verifyPhoneOtp('+27821234567', '000000')).rejects.toThrow();
});
test('rejected email code throws', async () => {
  (supabase.auth.verifyOtp as jest.Mock).mockResolvedValue({ error: { message: 'invalid' } });
  await expect(verifyEmailOtp('a@b.com', '000000')).rejects.toThrow();
});
```

- [x] **Step 6: Run to verify it fails**

Run: `npx jest tests/authApi.test.ts`
Expected: FAIL — cannot find module `../src/features/auth/authApi`.

- [x] **Step 7: Implement `authApi.ts`**

Implement the four functions as described in Interfaces, each throwing on returned error. `requestEmailOtp` throws if there is no current session (you cannot attach an email to nobody).

- [x] **Step 8: Run to verify it passes**

Run: `npx jest tests/authApi.test.ts`
Expected: PASS (4 tests).

- [x] **Step 9: Build the three screens**

`sign-up.tsx`: phone and email inputs; normalise phone with `normalizeE164`; "Send code" calls `requestPhoneOtp` then routes to `/verify-phone` with the phone. `verify-phone.tsx`: 6-digit input calling `verifyPhoneOtp`; on success route to `/verify-email` with the email. `verify-email.tsx`: calls `requestEmailOtp` on mount (or via a "send" button), then a 6-digit input calling `verifyEmailOtp`; on success route to onboarding. Show plain error messages. `(auth)/_layout.tsx` is a `Stack`.

- [x] **Step 10: Commit**

```pwsh
git add app src/lib src/features/auth tests/phone.test.ts tests/authApi.test.ts; git commit -m "feat: add dual phone+email OTP sign-up screens"
```

---

### Task 5: Session provider + protected route guard

**Files:**
- Create: `src/features/auth/SessionProvider.tsx`
- Create: `src/features/auth/useSession.ts`
- Create: `app/(app)/_layout.tsx`
- Create: `app/(app)/index.tsx`
- Modify: `app/_layout.tsx`

**Interfaces:**
- Consumes: `supabase`.
- Produces: `SessionProvider` React component wrapping the app; `useSession(): { session: Session | null; loading: boolean }`.
- Produces: an `(app)` group guarded so an unauthenticated visitor is redirected to `/sign-up`.

- [x] **Step 1: Write the failing test (covers Review Focus #5)**

`tests/sessionGuard.test.tsx` renders a small component using `useSession` inside `SessionProvider` with a mocked `supabase.auth.getSession` returning `{ data: { session: null } }`, and asserts that after loading settles the guard component calls `router.replace('/sign-up')` (mock `expo-router`).

- [x] **Step 2: Run to verify it fails**

Run: `npx jest tests/sessionGuard.test.tsx`
Expected: FAIL — cannot find `SessionProvider`.

- [x] **Step 3: Implement the provider and hook**

`SessionProvider` calls `supabase.auth.getSession()` on mount, subscribes to `supabase.auth.onAuthStateChange`, exposes `{ session, loading }` via context, and unsubscribes on unmount. `useSession` reads the context and throws if used outside the provider.

- [x] **Step 4: Wire the guard**

Wrap `app/_layout.tsx` in `SessionProvider`. In `app/(app)/_layout.tsx`, read `useSession`; while `loading` render a spinner; when `session` is null render `<Redirect href="/sign-up" />`, else render a `Stack`. Place a placeholder `app/(app)/index.tsx`.

- [x] **Step 5: Run to verify it passes**

Run: `npx jest tests/sessionGuard.test.tsx`
Expected: PASS.

- [x] **Step 6: Commit**

```pwsh
git add app src/features/auth tests/sessionGuard.test.tsx; git commit -m "feat: add session provider and protected route guard"
```

---

### Task 6: Database schema + RLS with pgTAP tests

**Files:**
- Create: `supabase/config.toml` (via `supabase init`)
- Create: `supabase/migrations/0001_profiles.sql`
- Create: `supabase/tests/profiles_rls_test.sql`
- Modify: `src/types/db.ts` (align with schema)

**Interfaces:**
- Produces table `public.profiles` with columns: `id uuid primary key references auth.users(id) on delete cascade`, `display_name text not null`, `birth_date date not null`, `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`.
- Produces RLS policy: users may `select`/`update` only their own row (`auth.uid() = id`); `insert` only where `auth.uid() = id`.
- Note: the verified phone and email live on `auth.users` (`phone`, `email`), not in `profiles`. `profiles.id` equals the auth user id.

- [x] **Step 1: Initialise Supabase locally**

Run: `npx supabase init` then `npx supabase start` (requires Docker). Confirm the local stack is up.

- [x] **Step 2: Write the failing pgTAP RLS test (covers Review Focus #4)**

`supabase/tests/profiles_rls_test.sql` creates two users in `auth.users`, inserts a profile for user A, sets the role to authenticated with A's uid and asserts A sees 1 row; then sets role to authenticated with B's uid and asserts B sees 0 rows for A's profile.

- [x] **Step 3: Run to verify it fails**

Run: `npx supabase test db`
Expected: FAIL — table `profiles` does not exist.

- [x] **Step 4: Write the migration**

`0001_profiles.sql` creates the table, enables `alter table public.profiles enable row level security;`, and adds the three policies described in Interfaces.

- [x] **Step 5: Run to verify it passes**

Run: `npx supabase db reset; npx supabase test db`
Expected: pgTAP reports all assertions pass (RLS isolation confirmed).

- [x] **Step 6: Commit**

```pwsh
git add supabase src/types/db.ts; git commit -m "feat: add profiles table with RLS and isolation tests"
```

---

### Task 7: Onboarding profile creation

**Files:**
- Create: `app/(app)/onboarding.tsx`
- Create: `src/features/profile/profileApi.ts`
- Test: `tests/profileApi.test.ts`

**Interfaces:**
- Consumes: `supabase`, `isEligibleForDating` from `src/lib/age.ts`.
- Produces: `CreateProfileInput { displayName: string; birthDate: string /* ISO yyyy-mm-dd */ }` and `createProfile(input: CreateProfileInput): Promise<ProfileRow>` from `src/features/profile/profileApi.ts`. Throws when the user is underage, `displayName` is blank, or the account is not fully verified (both `user.phone_confirmed_at` and `user.email_confirmed_at` must be set). Trims `displayName`; does not alter other characters.
- Note: relies on the authenticated session's `id` as the row `id`.

- [x] **Step 1: Write the failing tests (covers Review Focus #2 and #3)**

`tests/profileApi.test.ts` mocks `@/lib/supabase` with an authenticated user id and a spy on `from('profiles').insert`:
```ts
test('rejects underage birth date before writing', async () => {
  // birthDate two days before 18th birthday relative to a fixed clock
  await expect(createProfile({ displayName: 'Test', birthDate: '2008-12-03' }))
    .rejects.toThrow();
  // assert insert not called
});
test('preserves non-ASCII/Apostrophe names unchanged', async () => {
  const row = await createProfile({ displayName: "Nhàkarédzo O'Brien", birthDate: '2000-01-01' });
  expect(row.display_name).toBe("Nhàkarédzo O'Brien");
});
test('unauthenticated call throws and writes nothing', async () => {
  // getSession returns null -> expect throw, no insert
});
test('blocks profile when only phone is verified (email unverified)', async () => {
  // session user has phone_confirmed_at set, email_confirmed_at null
  await expect(createProfile({ displayName: 'Test', birthDate: '2000-01-01' }))
    .rejects.toThrow();
  // assert insert not called
});
test('blocks profile when only email is verified (phone unverified)', async () => {
  // session user has email_confirmed_at set, phone_confirmed_at null
  await expect(createProfile({ displayName: 'Test', birthDate: '2000-01-01' }))
    .rejects.toThrow();
  // assert insert not called
});
```
The underage and non-ASCII tests above assume a **fully verified** session; set both `phone_confirmed_at` and `email_confirmed_at` in their mocks.

- [x] **Step 2: Run to verify it fails**

Run: `npx jest tests/profileApi.test.ts`
Expected: FAIL — cannot find `createProfile`.

- [x] **Step 3: Implement `createProfile`**

Read the current session; throw if none. Throw unless both `user.phone_confirmed_at` and `user.email_confirmed_at` are set. Validate age with `isEligibleForDating` against `new Date()`; throw if underage. Reject blank `displayName`. Insert into `profiles` (`id` = session user id, `display_name` trimmed, `birth_date`) and return the inserted row.

- [x] **Step 4: Run to verify it passes**

Run: `npx jest tests/profileApi.test.ts`
Expected: PASS (3 tests).

- [x] **Step 5: Build the onboarding screen**

`onboarding.tsx`: display-name input and birth-date picker, "Create profile" button calling `createProfile`, then route to `(app)/index`. Show plain validation errors.

- [x] **Step 6: Commit**

```pwsh
git add app src/features/profile tests/profileApi.test.ts; git commit -m "feat: add onboarding profile creation with age and name validation"
```

---

### Task 8: CI workflow

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `npm test` script (Task 1), lint if configured.

- [x] **Step 1: Write the workflow**

`.github/workflows/ci.yml`: on `push` and `pull_request`; Node 20; run `npm ci`, `npm run lint` (if a lint script exists), and `npm test`.

- [x] **Step 2: Verify locally**

Run: `npm test` — Expected: all Jest suites pass.

- [x] **Step 3: Commit**

```pwsh
git add .github/workflows/ci.yml; git commit -m "ci: add test workflow"
```

---

## Self-Review

- **Spec coverage:** Dual phone+email OTP auth (Task 4), dual-verification gate on profile creation (Task 7), age gate (Task 3), minimal profile (Tasks 6–7), privacy/RLS (Task 6), platform scaffold + CI (Tasks 1, 8). Deferred spec items (photos, discovery, chat, block-by-phone list, safety UI, liveness) belong to later plans by design.
- **Step scan:** Each step has one checkable action; code bodies limited to signatures and test assertions.
- **Type consistency:** `isEligibleForDating`, `MIN_AGE`, `normalizeE164`, `supabase`, `useSession`, `createProfile`, `CreateProfileInput`, `ProfileRow` used consistently across tasks.
- **Review Focus coverage:** #1 Task 3, #2 Task 7, #3 Task 4 & 7, #4 Task 6, #5 Task 5, #6 Task 7, #7 Task 4.
- **Proportion:** Plan stays at signatures and assertions; no full bodies except the one-line constant.
