# One-to-One Chat — Design

## 1. Intent and why

Matched users need a private text channel. The design spec makes messaging
matched-only on purpose: it blocks unsolicited contact and keeps moderation
small. The match list must show recent activity and unread counts, and an open
conversation must receive new messages without a manual refresh.

This is feature 1 of 4, followed by block/report, selfie verification, and
privacy/account lifecycle.

## 2. Current state

- `public.conversations` exists (`id`, `match_id` unique, `created_at`) and is
  created inside `record_swipe` on a mutual like.
- `public.matches` exists; RLS lets members read their own match.
- `app/(app)/matches.tsx` lists matches via `get_my_matches` and opens
  `/match/{matchId}`.
- `app/(app)/match/[id].tsx` is a "coming soon" placeholder.
- `get_my_matches` orders by match date and returns no conversation, message, or
  unread data.
- No `messages` table, no read tracking, no Realtime subscription.
- Realtime is enabled in `supabase/config.jsonc`.
- All authenticated writes so far use `security definer` RPCs with
  `set search_path = ''`.

## 3. Goals

- A matched user opens a conversation and reads recent messages.
- A matched user sends text messages; the other member sees them live.
- The server enforces membership, non-empty body, a length cap, and a send rate
  limit.
- `get_my_matches` returns conversation id, last message preview, last activity,
  and unread count, ordered by activity.
- Opening or viewing a conversation marks it read.
- RLS and grants block anon and non-members from reading or writing messages.
- pgTAP covers the database rules; Jest covers the client and screens.

## 4. Non-goals

- Photos, voice notes, or other media in chat.
- Typing indicators, delivery/read receipts shown to the other user, message
  editing, deletion, or search.
- Icebreaker prompts and message suggestions.
- Push notifications for new messages.
- Block, report, unmatch, or moderation actions (feature 2).
- Guest access. Chat requires a session.
- A separate Messages tab. Chat stays under Matches for now.

## 5. Anti-goals

- A non-member or anon can read message bodies.
- A client can insert, update, or delete messages directly.
- Empty or oversized messages reach the table.
- A user can flood a conversation with unlimited writes.
- The existing like/pass/match flow changes behaviour.
- A blank conversation screen, spinner forever, or raw Postgres error shown to a
  user.

## 6. Constraints

- Expo SDK 58, React Native, TypeScript, Expo Router, Supabase Postgres/RLS/RPC,
  Jest (`jest-expo`, RNTL v14), pgTAP via local Supabase.
- Do not edit migrations `0001`–`0012`. New migration is `0013_chat.sql`.
- Node 22 for CI. Run Jest serially (`--runInBand`); parallel runs time out.
- Copy is en-GB.
- No new native module. Use `expo-crypto` (already installed) for client ids.
- Do not commit local OTP or Twilio config.

## 7. Approaches considered

1. **RPC + Realtime (chosen).** Server-side `send_message` RPC handles
   membership, validation, idempotency, and rate limiting; reads use table select
   under RLS; the client subscribes to `postgres_changes` on `messages`.
   Consistent with the existing security-definer write path and keeps safety
   rules server-side.
2. **Direct table writes + RLS + Realtime.** Simpler client, but rate limits and
   validation would live in policies or the client, and it breaks the current
   convention.
3. **Polling only.** Simplest, but the product spec calls for Realtime and chat
   feels stale.

Approach 1 was picked.

## 8. Data model

New migration `supabase/migrations/0013_chat.sql`.

### 8.1 `public.conversations`

Add:

- `last_message_at timestamptz not null default now()`.

Existing rows take the default. `send_message` updates it. It orders the match
list. The same migration backfills a conversation for any match that lacks one
(`insert ... on conflict (match_id) do nothing`), so every match has exactly one
conversation and the match list can inner-join it.

### 8.2 `public.messages`

```sql
create table public.messages (
  id uuid primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null
    check (char_length(btrim(body, E' \t\n\r')) between 1 and 2000),
  moderation_state text not null default 'visible'
    check (moderation_state in ('visible', 'hidden', 'removed')),
  created_at timestamptz not null default now()
);

create index messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc, id desc);
```

`id` is supplied by the client so an optimistic bubble and the realtime event
share one id. `moderation_state` is unused by the client now; it lets feature 2
hide or remove a message without another migration.

### 8.3 `public.conversation_reads`

```sql
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
```

Unread means a visible message from the other member newer than
`coalesce(last_read_at, match.created_at)`.

### 8.4 RLS and grants

- `messages` select: authenticated user is a member of the match behind the
  conversation and `moderation_state = 'visible'`.
- `messages` insert/update/delete: no policy. Revoke all from `anon` and
  `authenticated`, then grant select to `authenticated`. Writes go through
  `send_message`, whose owner bypasses RLS.
- `conversation_reads` select: `auth.uid() = user_id`. Revoke writes; grant select
  to `authenticated`. Writes go through `mark_conversation_read`.
- `conversations` keeps its existing select policy and no write policies.
- Add `public.messages` to the `supabase_realtime` publication so
  `postgres_changes` works.

## 9. RPCs

All are `security definer`, `set search_path = ''`, revoked from `public` and
`anon`, granted to `authenticated`. They raise `42501` when unauthenticated and
`P0001` for validation errors with en-GB messages.

### 9.1 `send_message(p_conversation_id uuid, p_body text, p_id uuid)`

Returns `table (id uuid, conversation_id uuid, sender_id uuid, body text, created_at timestamptz)`.

1. Require `auth.uid()`.
2. Require `p_id` and `p_conversation_id`.
3. If `p_id` already exists: return it only when it belongs to this sender and
   conversation; otherwise raise `Message not sent.`. This makes a retry with
   the same client id safe.
4. Trim spaces, tabs, newlines, and carriage returns from `p_body`. If nothing
   remains → `Enter a message.`. Over 2000 characters →
   `Messages can be up to 2000 characters.`.
5. Require the user is a member of the match behind the conversation, else
   `You are not part of this conversation.`.
6. Advisory-lock on the sender, count visible and non-visible messages sent by
   this user in the last 60 seconds. At 30 or more, raise
   `You are sending messages too quickly. Try again in a moment.`.
7. Insert the message, set `conversations.last_message_at = now()`, and upsert the
   sender's `conversation_reads` row to `now()` so their own message never counts
   unread.
8. Return the inserted row.

### 9.2 `mark_conversation_read(p_conversation_id uuid)`

Requires membership, then upserts `(conversation_id, user_id, last_read_at = now())`.
Returns void.

### 9.3 `get_conversation_for_match(p_match_id uuid)`

Returns `table (conversation_id uuid, other_profile_id uuid, display_name text, photo_path text)`.
Returns zero rows when the caller is not a member, so a deep link shows the
unavailable state instead of an auth error. `photo_path` is the other member's
main photo path, or null.

### 9.4 `get_my_matches()` (replaced)

`drop function public.get_my_matches();` then recreate, because the return type
changes. Returns:

```text
match_id, conversation_id, profile_id, display_name, photo_path, created_at,
last_message_body, last_message_at, unread_count
```

- Inner-join `conversations` on `match_id` (safe after the backfill).
- `last_message_body`: newest visible message body, or null.
- `last_message_at`: `conversations.last_message_at`.
- `unread_count`: visible messages from the other member newer than the caller's
  `last_read_at`, falling back to the match `created_at`.
- Order by `last_message_at desc, match_id`.
- Re-grant to `authenticated` only.

## 10. Client API — `src/features/chat/chatApi.ts`

Types:

- `ChatMessage { id, conversationId, senderId, body, createdAt }`
- `ConversationHeader { conversationId, otherProfileId, displayName, photoPath }`

Functions:

- `getConversationForMatch(matchId)`: RPC; returns header or null.
- `listMessages(conversationId, before?: { createdAt: string; id: string }, limit = 50)`:
  keyset pagination. Select visible messages ordered `created_at desc, id desc`.
  When a cursor is given, keep rows where `(created_at, id) < (before.createdAt,
  before.id)` (a 3-clause `.or()` in PostgREST). Return ascending `ChatMessage[]`.
  The screen shows "Load older" when a page is full.
- `sendMessage(conversationId, body, id)`: RPC; returns `ChatMessage`. It uses
  REST, so it works even when the realtime channel is down.
- `markConversationRead(conversationId)`: RPC; errors are ignored by the screen
  because a missed read marker only affects a badge.
- `subscribeToMessages(conversationId, onInsert, onStatus?)`:
  `supabase.channel('messages:' + conversationId)` with a `postgres_changes`
  INSERT filter on `conversation_id`; returns an unsubscribe that removes the
  channel. `onStatus` receives `SUBSCRIBED`, `CHANNEL_ERROR`, or `TIMED_OUT`.
  `SUBSCRIBED` after a drop triggers a refetch, because an event may have been
  missed while disconnected.

`getMyMatches` in `discoveryApi.ts` gains `conversationId`, `lastMessageBody`,
`lastMessageAt`, and `unreadCount`.

`src/types/db.ts` gains the two tables, the `last_message_at` column, the three
new functions, and the widened `get_my_matches` return.

## 11. Screens

### 11.1 `app/(app)/match/[id].tsx`

- Read `matchId` from the route. Load the header RPC first, then subscribe to the
  conversation, then fetch the first message page. Merge the fetch with any
  events that arrived in between, deduping by id. This covers the gap between
  fetch and subscription.
- Header: back, other member's name, optional avatar from the signed photo URL.
- Loading spinner; error state with `Retry`; unavailable copy
  `This conversation is unavailable.` when the header RPC returns no row.
- Empty conversation: `Say hello.`
- Message list oldest-to-newest, own bubbles right, theirs left, times in en-GB.
- `Load older` at the top when the last page was full.
- Composer: multiline `TextInput`, placeholder `Write a message`, max length 2000,
  Send button disabled only while empty or sending. A down realtime channel does
  not disable Send, because sending uses REST; the badge and refetch recover the
  display.
- Send flow: create `id = randomUUID()` from `expo-crypto`, append an optimistic
  bubble with a `sending` flag, call `sendMessage`. On success replace it. On
  failure mark it `failed` with `Tap to retry`; retry reuses the same id, which the
  RPC treats idempotently.
- Realtime: append incoming messages, dedupe by id (optimistic bubbles keep the
  same client id), and mark read when the screen is focused.
- Refetch on focus, on `SUBSCRIBED` after a drop, and when the app returns to the
  foreground (`AppState` `active`) to heal missed events.
- Mark read on first load, on focus, and when an incoming message arrives while
  open.
- No photo or profile link inside the conversation for now. The Matches row still
  opens chat.

### 11.2 `app/(app)/matches.tsx`

- Keep the signed photo avatar and name.
- Add last message preview (single line, ellipsis) or `Say hello.` when empty,
  and a relative time from `lastMessageAt`.
- Unread badge with the count from `unreadCount`.
- Refetch on focus so returning from chat clears the badge.
- Keep current loading, empty, and error states.

## 12. Copy and errors

- Empty message: `Enter a message.`
- Too long: `Messages can be up to 2000 characters.`
- Rate limit: `You are sending messages too quickly. Try again in a moment.`
- Not a member: `You are not part of this conversation.`
- Unavailable screen: `This conversation is unavailable.`
- Fallback: `Something went wrong.`

## 13. Testing

### 13.1 pgTAP — `supabase/tests/chat_test.sql`

Use superuser inserts for users/profiles/matches/conversations, then switch role
and JWT claims as existing suites do. Cover:

1. A member sends a message; body is trimmed; row is returned.
2. The other member can select it; an outsider selects zero rows.
3. Anon cannot execute `send_message` or select messages.
4. Empty, whitespace-only (spaces, tabs, newlines), and 2001-character bodies
   raise `P0001`.
5. A retry with the same id returns the same row and creates no duplicate.
6. The 31st message inside a minute raises the rate-limit error.
7. Unread count rises for the recipient and clears after `mark_conversation_read`.
8. `get_my_matches` returns conversation id, last body, last time, and unread.
9. A non-member gets zero rows from `get_conversation_for_match`.
10. Direct insert into `messages` as `authenticated` is denied.

### 13.2 Jest

- `tests/chatApi.test.ts`: RPC mapping, keyset paging and `(created_at, id)`
  tie-break, read marker, header, and the realtime channel name/filter/status/
  unsubscribe.
- `tests/chatScreen.test.tsx`: load, empty, send optimistic, send failure and
  retry, realtime append and dedupe, unavailable state.
- Update `tests/matchesScreen.test.tsx`: preview, unread badge, `Say hello.`, and
  focus refresh.
- Run `npx jest --runInBand`, `npx tsc --noEmit`, `npm run lint`.

### 13.3 Database

`npx supabase db reset && npx supabase test db` with all suites green.

## 14. Manual check

With local Supabase and Expo web:

1. Two signed-in accounts match; both open the conversation.
2. A sends; B sees the bubble without reload.
3. A sees no unread; B sees one until opening the chat.
4. Empty and 2001-character input are blocked; a burst hits the rate limit.
5. A third account cannot open the match URL and sees the unavailable state.
6. Returning to Matches clears the unread badge.

## 15. Rollout and safety

- Migrations apply locally through `npx supabase db reset`. Pushing to hosted
  Supabase is a separate, explicit step after the user confirms.
- Never log tokens, service keys, or signed URLs.
- Do not weaken photo privacy or existing RLS to make chat work.
- Realtime carries message bodies; authorization is the `messages` select RLS.

## 16. Left to the builder

- Exact component structure, styles, and spacing inside the existing visual
  language.
- Whether relative timestamps use minutes/hours/days or a short date rule.
- Whether unread badges cap at `99+`.
- Whether the composer uses a keyboard-avoiding wrapper on web and native.
