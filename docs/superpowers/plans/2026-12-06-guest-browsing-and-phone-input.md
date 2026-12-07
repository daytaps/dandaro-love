# Guest Browsing and Phone Input Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let guests browse a minimal, photo-free Discover feed before sign-up, and make the phone field accept international and local numbers with a live preview.

**Architecture:** One new anon-readable RPC returns first name, age, and city only. The `(app)` layout allows guests on `/` and redirects every other route to sign-up. Discover renders a vertical guest list when there is no session, and the existing swipe deck when signed in. Phone parsing moves to `libphonenumber-js` behind `parsePhoneInput`, keeping `normalizeE164` compatible.

**Tech Stack:** Expo SDK 58 (React Native, TypeScript, Expo Router), Supabase Postgres/RLS/RPC, Jest (`jest-expo`, RNTL v14), pgTAP via local Supabase, `libphonenumber-js`.

**Spec:** `docs/superpowers/specs/2026-12-06-guest-browsing-and-phone-input-design.md`

## Global Constraints

- Photos stay private. No guest photo, photo path, or signed URL.
- Guest RPC returns only `first_name`, `age`, `city_name`. Never id, bio, gender, interested-in, or intention.
- Guest feed shows only complete profiles: city, gender, interested-in, at least one photo, discoverable, age 18+.
- Existing authenticated RPCs keep requiring auth. No change to photo or storage policies.
- Default phone country is ZA. `+` wins; `00` is international; no prefix uses ZA.
- Copy is en-GB.
- Routes stay in root `app/`. No new native module.
- Do not edit migrations `0001`–`0011`. New migration is `0012_guest_candidates.sql`.
- Local test OTP and placeholder Twilio in `supabase/config.jsonc` must never reach hosted or production.
- Run Jest and `tsc` separately; running them together has flaked.

## Review Focus

- Guest with zero eligible profiles must see an empty state and a sign-up path, never a blank screen. Test in Task 6.
- Hidden, incomplete, and no-photo profiles must never appear in the guest RPC. Test in Task 3.
- Invalid phone input must never enable Send or reach auth. Test in Task 2.
- Signed-in users must keep the swipe deck, like, and match modal after the layout change. Tests in Tasks 5 and 6.
- A guest deep-linking an account route must redirect to sign-up, not show a raw auth error. Test in Task 5.

---

### Task 1: Phone Parser

**Files:**
- Modify: `src/lib/phone.ts`
- Modify: `tests/phone.test.ts`
- Modify: `package.json` (dependency)

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `type ParsedPhone = { e164: string; international: string; national: string }`
  - `parsePhoneInput(raw: string, defaultCountry = 'ZA'): ParsedPhone | null`
  - `normalizeE164(raw: string, defaultCountry?: string): string | null` (existing signature kept)

- [ ] **Step 1: Write the failing tests**

Replace `tests/phone.test.ts` with:

```ts
import { normalizeE164, parsePhoneInput } from '../src/lib/phone';

test('strips spaces from an E.164 number', () => {
  expect(normalizeE164('+27 82 123 4567')).toBe('+27821234567');
});

test('local ZA format becomes E.164', () => {
  expect(normalizeE164('0821234567', 'ZA')).toBe('+27821234567');
});

test('garbage returns null', () => {
  expect(normalizeE164('not-a-number')).toBeNull();
});

test('too-short numbers return null', () => {
  expect(normalizeE164('+123')).toBeNull();
});

test('international digits without plus are not double-prefixed', () => {
  expect(normalizeE164('27821234567', 'ZA')).toBe('+27821234567');
});

test('00 prefix is treated as international', () => {
  expect(normalizeE164('0027821234567', 'ZA')).toBe('+27821234567');
});

test('parsePhoneInput previews a local ZA mobile in international format', () => {
  expect(parsePhoneInput('0620197353')).toEqual({
    e164: '+27620197353',
    international: '+27 62 019 7353',
    national: '062 019 7353',
  });
});

test('parsePhoneInput returns null for an invalid number', () => {
  expect(parsePhoneInput('not-a-number')).toBeNull();
});

test('parsePhoneInput needs a default country for a local number', () => {
  expect(parsePhoneInput('0821234567', 'US')).toBeNull();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/phone.test.ts`
Expected: FAIL because `parsePhoneInput` is not exported and the `00` case is not handled.

- [ ] **Step 3: Install the parser**

Run: `npx expo install libphonenumber-js`
Expected: dependency added to `package.json`.

- [ ] **Step 4: Implement `src/lib/phone.ts`**

Use `parsePhoneNumberFromString` from `libphonenumber-js`. Implementation rules:

- Trim and remove spaces, hyphens, dots, and parentheses.
- Empty input returns `null`.
- A leading `00` becomes `+`.
- A leading `+` parses as international.
- With no prefix, first try `+` plus the cleaned digits. If that is valid, use it. Otherwise parse with `defaultCountry`.
- Return `null` unless the library says the number is valid.
- Return `parsed.number` as `e164`, `parsed.formatInternational()` as `international`, `parsed.formatNational()` as `national`.
- `normalizeE164` keeps its current contract: a number without `+` or `00` and without a `defaultCountry` returns `null`. Otherwise it returns `parsePhoneInput(raw, defaultCountry)?.e164 ?? null`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx jest tests/phone.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/lib/phone.ts tests/phone.test.ts
git commit -m "feat: parse and preview international phone numbers"
```

---

### Task 2: Sign-Up Phone Preview

**Files:**
- Modify: `app/(auth)/sign-up.tsx`
- Create: `tests/signUpScreen.test.tsx`

**Interfaces:**
- Consumes: `parsePhoneInput` from Task 1.
- Produces: no new exports.

- [ ] **Step 1: Write the failing tests**

Create `tests/signUpScreen.test.tsx`:

```tsx
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../src/features/auth/authApi', () => ({
  requestPhoneOtp: jest.fn(),
}));

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { requestPhoneOtp } from '../src/features/auth/authApi';
import SignUpScreen from '../app/(auth)/sign-up';

const requestPhoneOtpMock = requestPhoneOtp as jest.Mock;

beforeEach(() => jest.clearAllMocks());

test('shows the international preview while typing a local number', async () => {
  const view = await render(<SignUpScreen />);
  fireEvent.changeText(view.getByPlaceholderText(/Phone number/), '0620197353');
  expect(view.getByText('+27 62 019 7353')).toBeTruthy();
});

test('does not send an invalid phone number', async () => {
  const view = await render(<SignUpScreen />);
  fireEvent.changeText(view.getByPlaceholderText(/Phone number/), '123');
  fireEvent.changeText(view.getByPlaceholderText('Email address'), 'ada@example.com');
  expect(view.getByText('Enter a valid phone number.')).toBeTruthy();
  fireEvent.press(view.getByText('Send phone code'));
  expect(requestPhoneOtpMock).not.toHaveBeenCalled();
});

test('sends the E.164 number and opens phone verification', async () => {
  requestPhoneOtpMock.mockResolvedValue(undefined);
  const view = await render(<SignUpScreen />);
  fireEvent.changeText(view.getByPlaceholderText(/Phone number/), '0620197353');
  fireEvent.changeText(view.getByPlaceholderText('Email address'), 'ada@example.com');
  fireEvent.press(view.getByText('Send phone code'));

  await waitFor(() =>
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/verify-phone',
      params: { phone: '+27620197353', email: 'ada@example.com' },
    })
  );
  expect(requestPhoneOtpMock).toHaveBeenCalledWith('+27620197353');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/signUpScreen.test.tsx`
Expected: FAIL because no preview text exists and Send is not gated.

- [ ] **Step 3: Implement the screen**

In `app/(auth)/sign-up.tsx`:

- Compute `const parsed = parsePhoneInput(phone);`.
- Placeholder becomes `Phone number (e.g. 082 123 4567 or +27 82 123 4567)`.
- Under the phone field, render `parsed.international` when parsed is not null.
- When `phone.trim() !== '' && parsed === null`, render `Enter a valid phone number.` in the existing error style.
- `onSend` returns early when `parsed === null`; otherwise uses `parsed.e164`. Remove the old `normalizeE164` calls from this file.
- Disable the Send button when `busy || parsed === null || email.trim() === ''`.
- Keep the existing en-GB copy and styles.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest tests/signUpScreen.test.tsx tests/phone.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "app/(auth)/sign-up.tsx" tests/signUpScreen.test.tsx
git commit -m "feat: preview and validate phone input on sign-up"
```

---

### Task 3: Guest Candidates RPC

**Files:**
- Create: `supabase/migrations/0012_guest_candidates.sql`
- Create: `supabase/tests/guest_candidates_test.sql`

**Interfaces:**
- Consumes: `public.profiles`, `public.photos`, `public.settings`, `public.cities`.
- Produces: `public.get_guest_candidates(p_limit int default 20)` returning `table(first_name text, age int, city_name text)`.

- [ ] **Step 1: Write the failing pgTAP test**

Create `supabase/tests/guest_candidates_test.sql`:

```sql
begin;
select plan(7);

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
values
 ('00000000-0000-0000-0000-000000000501', 'g1@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000502', 'g2@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000503', 'g3@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000504', 'g4@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000505', 'g5@example.com', now(), now()),
 ('00000000-0000-0000-0000-000000000506', 'g6@example.com', now(), now());

alter table public.profiles disable trigger enforce_profile_eligibility;

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
values
 ('00000000-0000-0000-0000-000000000501', 'Ada Lovelace', (current_date - interval '30 years')::date, 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000502', 'Bea Hidden', (current_date - interval '30 years')::date, 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000503', 'No City', (current_date - interval '30 years')::date, 'woman', 'men', null),
 ('00000000-0000-0000-0000-000000000504', 'No Photo', (current_date - interval '30 years')::date, 'woman', 'men',
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000505', 'Incomplete', (current_date - interval '30 years')::date, null, null,
  (select id from public.cities where name = 'Harare')),
 ('00000000-0000-0000-0000-000000000506', 'Too Young', (current_date - interval '12 years')::date, 'woman', 'men',
  (select id from public.cities where name = 'Harare'));

alter table public.profiles enable trigger enforce_profile_eligibility;

insert into public.photos (profile_id, storage_path)
select id, id::text || '/1.jpg' from public.profiles
where id <> '00000000-0000-0000-0000-000000000504';

insert into public.settings (user_id, discoverable)
values ('00000000-0000-0000-0000-000000000502', false);

set local role anon;

select results_eq(
  $$ select first_name, age, city_name
       from public.get_guest_candidates(50)
      order by first_name $$,
  $$ values ('Ada', 30, 'Harare') $$,
  'anon sees only complete, discoverable, photo-bearing adults');

select is(
  pg_get_function_result('public.get_guest_candidates(integer)'::regprocedure),
  'TABLE(first_name text, age integer, city_name text)',
  'guest RPC exposes only first name, age, and city');

select throws_ok(
  $$ select public.get_discovery_candidates(10) $$,
  '42501',
  null,
  'anon cannot call the authenticated discovery RPC');

select throws_ok(
  $$ select public.record_swipe('00000000-0000-0000-0000-000000000501', 'like') $$,
  '42501',
  null,
  'anon cannot swipe');

select is(
  (select count(*)::int from storage.objects where bucket_id = 'profile-photos'),
  0,
  'anon cannot list profile photos');

reset role;

insert into auth.users (id, email, phone_confirmed_at, email_confirmed_at)
select gen_random_uuid(), 'bulk' || g || '@example.com', now(), now()
from generate_series(1, 51) g;

insert into public.profiles (id, display_name, birth_date, gender, interested_in, city_id)
select u.id,
       'Bulk ' || row_number() over (order by u.email),
       (current_date - interval '30 years')::date,
       'woman',
       'men',
       (select id from public.cities where name = 'Harare')
from auth.users u
where u.email like 'bulk%@example.com';

insert into public.photos (profile_id, storage_path)
select p.id, p.id::text || '/1.jpg'
from public.profiles p
join auth.users u on u.id = p.id
where u.email like 'bulk%@example.com';

set local role anon;

select is(
  (select count(*)::int from public.get_guest_candidates(500)),
  50,
  'over-large limit is clamped to 50');

select is(
  (select count(*)::int from public.get_guest_candidates(0)),
  1,
  'zero limit is clamped to at least one row');

select * from finish();
rollback;
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: FAIL because `get_guest_candidates` does not exist.

- [ ] **Step 3: Implement the migration**

Create `supabase/migrations/0012_guest_candidates.sql`:

```sql
create or replace function public.get_guest_candidates(
  p_limit int default 20
)
returns table (
  first_name text,
  age int,
  city_name text
)
language plpgsql
security definer
volatile
set search_path = ''
as $$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
begin
  return query
  select split_part(btrim(p.display_name), ' ', 1),
         extract(year from age(current_date, p.birth_date))::int,
         c.name
    from public.profiles p
    join public.cities c on c.id = p.city_id
   where p.city_id is not null
     and p.gender is not null
     and p.interested_in is not null
     and exists (select 1 from public.photos ph where ph.profile_id = p.id)
     and coalesce(
           (select s.discoverable from public.settings s where s.user_id = p.id),
           true
         )
     and extract(year from age(current_date, p.birth_date)) >= 18
   order by random()
   limit v_limit;
end;
$$;

revoke all on function public.get_guest_candidates(int) from public;
grant execute on function public.get_guest_candidates(int) to anon, authenticated;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS, all suites.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0012_guest_candidates.sql supabase/tests/guest_candidates_test.sql
git commit -m "feat: add anonymous guest candidate feed"
```

---

### Task 4: Guest Candidates Client

**Files:**
- Modify: `src/features/discovery/discoveryApi.ts`
- Modify: `tests/discoveryApi.test.ts`

**Interfaces:**
- Consumes: `public.get_guest_candidates` from Task 3.
- Produces:
  - `type GuestCandidate = { firstName: string; age: number; cityName: string }`
  - `getGuestCandidates(limit = 20): Promise<GuestCandidate[]>`

- [ ] **Step 1: Write the failing test**

Append to `tests/discoveryApi.test.ts`:

```ts
test('maps guest candidates without requiring a session', async () => {
  auth.getSession.mockClear();
  rpc.mockResolvedValue({
    data: [{ first_name: 'Ada', age: 30, city_name: 'Harare' }],
    error: null,
  });

  await expect(getGuestCandidates()).resolves.toEqual([
    { firstName: 'Ada', age: 30, cityName: 'Harare' },
  ]);
  expect(rpc).toHaveBeenCalledWith('get_guest_candidates', { p_limit: 20 });
  expect(auth.getSession).not.toHaveBeenCalled();
});
```

Update the import to include `getGuestCandidates`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest tests/discoveryApi.test.ts`
Expected: FAIL because `getGuestCandidates` is not exported.

- [ ] **Step 3: Implement the client**

In `src/features/discovery/discoveryApi.ts`:

- Add `GuestCandidate` exactly as above.
- Add `getGuestCandidates(limit = 20)`.
- It does not call `requireSession`.
- It calls `supabase.rpc('get_guest_candidates', { p_limit: limit })`, throws `error.message` on error, and maps rows to `{ firstName: row.first_name, age: row.age, cityName: row.city_name }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest tests/discoveryApi.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/discovery/discoveryApi.ts tests/discoveryApi.test.ts
git commit -m "feat: add guest candidates client"
```

---

### Task 5: Guest Layout and Route Guard

**Files:**
- Modify: `app/(app)/_layout.tsx`
- Modify: `tests/sessionGuard.test.tsx`

**Interfaces:**
- Consumes: `useSession`, `usePathname`.
- Produces: guest can render `/`; any other path redirects to `/sign-up`.

- [ ] **Step 1: Write the failing tests**

Replace `tests/sessionGuard.test.tsx` with:

```tsx
jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Stack: () => null,
    Tabs: () => null,
    Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `redirect:${href}`),
    usePathname: jest.fn(() => '/'),
  };
});

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
    },
  },
}));

jest.mock('../src/lib/signedUrlCache', () => ({
  signedUrlCache: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

import { act } from 'react';
import { render, screen } from '@testing-library/react-native';
import { usePathname } from 'expo-router';
import { SessionProvider } from '../src/features/auth/SessionProvider';
import { supabase } from '../src/lib/supabase';
import { signedUrlCache } from '../src/lib/signedUrlCache';
import AppLayout from '../app/(app)/_layout';

const usePathnameMock = usePathname as jest.Mock;

async function renderLayout() {
  await act(async () => {
    render(
      <SessionProvider>
        <AppLayout />
      </SessionProvider>
    );
  });
}

test('a guest can stay on Discover', async () => {
  usePathnameMock.mockReturnValue('/');
  await renderLayout();
  expect(screen.queryByText('redirect:/sign-up')).toBeNull();
});

test('a guest on an account route is redirected to sign-up', async () => {
  usePathnameMock.mockReturnValue('/matches');
  await renderLayout();
  expect(screen.getByText('redirect:/sign-up')).toBeTruthy();
});

test('a signed-in user on an account route is not redirected', async () => {
  (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
    data: { session: { user: { id: 'user-1' } } },
  });
  usePathnameMock.mockReturnValue('/matches');
  await renderLayout();
  expect(screen.queryByText('redirect:/sign-up')).toBeNull();
});

test('clears the signed URL cache when the auth state changes', async () => {
  usePathnameMock.mockReturnValue('/');
  await renderLayout();

  const calls = (supabase.auth.onAuthStateChange as jest.Mock).mock.calls;
  const callback = calls[calls.length - 1][0];

  await act(async () => {
    callback('SIGNED_IN', { user: { id: 'user-1' } });
  });

  expect(signedUrlCache.clear).toHaveBeenCalled();
});

test('a failed session lookup resolves to unauthenticated instead of an endless spinner', async () => {
  (supabase.auth.getSession as jest.Mock).mockRejectedValueOnce(new Error('network down'));
  usePathnameMock.mockReturnValue('/matches');
  await renderLayout();
  expect(screen.getByText('redirect:/sign-up')).toBeTruthy();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/sessionGuard.test.tsx`
Expected: FAIL because the layout still redirects every guest, including `/`.

- [ ] **Step 3: Implement the layout**

In `app/(app)/_layout.tsx`:

- Read `usePathname()`.
- While loading, keep the spinner.
- If `!session && pathname !== '/'`, return `<Redirect href="/sign-up" />`.
- If `!session`, render `Tabs` with `tabBarStyle: { display: 'none' }` and only `index` visible; set `matches` and `profile` to `{ href: null }`. Keep the other hidden routes.
- If `session`, render the current three tabs unchanged.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest tests/sessionGuard.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/_layout.tsx" tests/sessionGuard.test.tsx
git commit -m "feat: allow guests on discover and guard account routes"
```

---

### Task 6: Guest Discover List

**Files:**
- Create: `src/features/discovery/GuestDiscover.tsx`
- Modify: `app/(app)/index.tsx`
- Modify: `tests/discoverScreen.test.tsx`
- Create: `tests/guestDiscover.test.tsx`

**Interfaces:**
- Consumes: `getGuestCandidates`, `GuestCandidate` from Task 4; `useSession`; `router`.
- Produces: `DiscoverScreen` renders guest list when there is no session.

- [ ] **Step 1: Write the failing guest tests**

Create `tests/guestDiscover.test.tsx`:

```tsx
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../src/features/auth/useSession', () => ({
  useSession: () => ({ session: null, loading: false }),
}));
jest.mock('../src/features/discovery/discoveryApi', () => ({
  getGuestCandidates: jest.fn(),
  getDiscoveryCandidates: jest.fn(),
  recordSwipe: jest.fn(),
}));
jest.mock('../src/features/profile/profileApi', () => ({ getMyProfile: jest.fn() }));
jest.mock('../src/features/profile/photoApi', () => ({ getSignedPhotoUrl: jest.fn() }));

import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { getGuestCandidates } from '../src/features/discovery/discoveryApi';
import DiscoverScreen from '../app/(app)/index';

const getGuestCandidatesMock = getGuestCandidates as jest.Mock;

beforeEach(() => jest.clearAllMocks());

test('renders minimal guest cards and no like or pass', async () => {
  getGuestCandidatesMock.mockResolvedValue([
    { firstName: 'Ada', age: 30, cityName: 'Harare' },
  ]);

  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('Ada, 30')).toBeTruthy();
  expect(view.getByText('Harare')).toBeTruthy();
  expect(view.queryByText('Like')).toBeNull();
  expect(view.queryByText('Pass')).toBeNull();
});

test('guest call to action opens sign-up', async () => {
  getGuestCandidatesMock.mockResolvedValue([
    { firstName: 'Ada', age: 30, cityName: 'Harare' },
  ]);

  const view = await render(<DiscoverScreen />);
  await fireEvent.press(await view.findByText('Sign up to like and match.'));

  expect(router.push).toHaveBeenCalledWith('/sign-up');
});

test('empty guest feed still offers sign-up', async () => {
  getGuestCandidatesMock.mockResolvedValue([]);

  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('No profiles to show yet.')).toBeTruthy();
  expect(view.getByText('Sign up to like and match.')).toBeTruthy();
});

test('guest feed failure shows a retry', async () => {
  getGuestCandidatesMock
    .mockRejectedValueOnce(new Error('Network error'))
    .mockResolvedValueOnce([{ firstName: 'Ada', age: 30, cityName: 'Harare' }]);

  const view = await render(<DiscoverScreen />);

  expect(await view.findByText('Network error')).toBeTruthy();
  await fireEvent.press(view.getByText('Retry'));
  expect(await view.findByText('Ada, 30')).toBeTruthy();
});
```

- [ ] **Step 2: Update the signed-in tests**

In `tests/discoverScreen.test.tsx`:

- Add `jest.mock('../src/features/auth/useSession', () => ({ useSession: () => ({ session: { user: { id: 'user-1' } }, loading: false }) }));`
- Add `getGuestCandidates: jest.fn()` to the `discoveryApi` mock.
- Keep every existing test and assertion.

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx jest tests/guestDiscover.test.tsx tests/discoverScreen.test.tsx`
Expected: guest tests FAIL because Discover has no guest branch.

- [ ] **Step 4: Implement the guest screen**

Create `src/features/discovery/GuestDiscover.tsx`:

- `GuestDiscover` component with `cards: GuestCandidate[] | null`, `error: string | null`, and a `reloadKey` state.
- Effect loads `getGuestCandidates()` and sets cards. On failure set `e instanceof Error ? e.message : 'Something went wrong.'`. Ignore the result after unmount.
- Loading: `ActivityIndicator`.
- Error: message and a `Retry` Pressable that increments `reloadKey`.
- Empty: `No profiles to show yet.`
- Header: `Discover` and a `Sign up` link to `/sign-up`.
- `FlatList` of cards. Each card is a `Pressable` that opens `/sign-up`, with a silhouette placeholder block, `${firstName}, ${age}`, and `cityName`.
- Bottom call to action: `Sign up to like and match.` pressing opens `/sign-up`.
- No photo request, no Like, no Pass, no profile detail.

In `app/(app)/index.tsx`:

- Import `useSession` and `GuestDiscover`.
- Rename the current component to `SignedInDiscover` (not exported).
- Add `export default function DiscoverScreen()` that calls `useSession()` and returns `<GuestDiscover />` when `session` is null, otherwise `<SignedInDiscover />`.
- Do not change signed-in behaviour.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx jest tests/guestDiscover.test.tsx tests/discoverScreen.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/features/discovery/GuestDiscover.tsx "app/(app)/index.tsx" tests/discoverScreen.test.tsx tests/guestDiscover.test.tsx
git commit -m "feat: show a photo-free guest discover feed"
```

---

### Task 7: Full Verification

**Files:**
- No production changes expected.

**Interfaces:**
- Consumes: all previous tasks.
- Produces: green suite and typecheck.

- [ ] **Step 1: Run the full Jest suite**

Run: `npx jest`
Expected: PASS, all suites.

- [ ] **Step 2: Run the typecheck**

Run: `npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 3: Run the database suite**

Run: `npx --yes supabase@latest db reset && npx --yes supabase@latest test db`
Expected: PASS, all pgTAP files including `guest_candidates_test.sql`.

- [ ] **Step 4: Manual local check**

With the Expo web server running at `http://127.0.0.1:8081`:

- Signed out: Discover shows the guest list, no Like or Pass, and `Sign up` opens `/sign-up`.
- Signed out: `/matches` redirects to `/sign-up`.
- Signed in: Discover still shows the swipe deck and the match modal works.
- Sign-up: `0620197353` previews `+27 62 019 7353`; `123` blocks Send.

- [ ] **Step 5: Commit any test-only adjustments**

```bash
git add tests
git commit -m "test: verify guest browsing and phone input"
```

Only commit if Step 4 required test changes. Do not stage `supabase/config.jsonc`; it holds the local test OTP. Otherwise skip.
