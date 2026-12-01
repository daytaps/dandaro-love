# Dandaro Love — Design Document

## 1. Product summary

**Name:** Dandaro Love. "Dandaro" is a Shona word for a gathering place where people meet and talk; the name evokes community and connection. Some brand proximity exists with "Dandaro Online" (a Zimbabwean social-media app), so distinguish the dating positioning clearly through branding, category, and visuals.

**What it is:** A safety-first dating app for Southern Africa, built to scale globally. Free at launch. Payments and premium tiers are out of scope for this document and will be added later.

**Core differentiator:** Safety and trust. The product leads with real verification, block/report, and active moderation rather than pure swipe volume. Local culture (mobile-first, low-bandwidth, language-aware) is a secondary flavor.

**Target market:** Southern Africa first (South Africa, Zimbabwe, Zambia, Botswana, Namibia, etc.), then global.

**Monetization:** Deferred. Design now, charge later.

## 2. Platforms and stack

- **Client:** Expo (React Native + TypeScript), targeting iOS, Android, and web/PWA from one codebase.
- **Backend:** Supabase — Postgres, Auth, Storage, Realtime (chat), Row-Level Security.
- **Push notifications:** Expo Notifications.
- **Admin dashboard:** Next.js web app against Supabase.
- **Source location:** `D:\dandaro-love` (D: drive; C: is near capacity).

Rationale: one codebase, free-tier friendly, strong Postgres relational fit for matching and moderation, row-level security for privacy.

## 3. Feature scope and ordering

### 3.1 Launch (first release)

**Accounts and onboarding**
- Sign up with both a phone number and an email address. Both must be verified with a one-time code before a dating profile can be created. The dual check raises the cost of fake accounts.
- The verified phone number and email together form the account's identity. Neither alone is enough to activate a profile.
- Age gate: users must confirm they meet the minimum age before a dating profile is created.
- Optional after registration: import contacts or type a number to block known people (see Safety and trust).
- Capture name, birth date, gender, who they are interested in, and relationship intention.
- Explain location, photo, and notification permissions when each becomes relevant; optional permissions are skippable.
- Account recovery, sign out, pause profile, permanent account deletion.

**Dating profile**
- Multiple photos with one main photo.
- Name, age, city or general area, short bio.
- Gender, pronouns, who the user wants to meet.
- Relationship goal (long-term, dating, friendship).
- Interests, languages, lifestyle details, conversation prompts.
- Optional school/work.
- Photo verification with a visible badge (selfie-based at launch).

**Discover and match**
- One profile at a time in a swipe-friendly layout.
- Like or pass, with full profile details and photos easy to review.
- Match only on mutual like.
- Tap a profile to see full bio, photos, interests.
- Discovery filters: age range, distance, gender, relationship goal.
- Hide profile from new discovery while keeping existing chats.
- Optional dealbreaker setting for essential filters.

**Matches and messaging**
- Match list with unread counts and recent conversations.
- One-to-one text chat after a mutual match.
- Unmatch, block, and report from within a conversation.
- Message prompts/icebreakers.
- Notification controls per user.
- Launch rule: messaging is limited to matched users only. This reduces unsolicited contact and simplifies moderation.

**Safety and trust (in launch, not later)**
- Block and report from profiles, chats, and shared content, with clear reason codes.
- Photo verification: selfie check and badge, with plain-language note that verification is a signal, not a guarantee of safety.
- Moderation tools: review reports; warn, hide, or suspend accounts.
- Unmatch and block stop future contact and explain what happens to the conversation.
- Block by phone number: a user can add a phone number to a personal block list, typed manually or imported from contacts with explicit consent. The block applies immediately to any current account with that number and to that number if it registers in future. Typed entry needs no address book access; contact import is optional.
- Safety guidance: first-date advice and an easy way to report an incident.
- Privacy controls: profile visibility, location permission, notification preferences, data access, account deletion.
- Abuse prevention: rate limits and spam detection on likes, messages, and account creation.

**Privacy and compliance**
- Data export and account deletion.
- POPIA-aware handling throughout (see section 6).

### 3.2 Next (after launch)

- **Liveness verification upgrade:** "Turn head left and right, then blink," with an on-screen animated demo. On-device detection (MediaPipe Face Landmarker or ML Kit Face Detection) tracks head yaw and blinks. Upgrades the badge from selfie-based to live-verified.
- Richer prompts and interests.
- Stronger spam controls and rate limits.
- Block list management: review, add, and remove blocked numbers.

### 3.3 Later

- Interest-based discovery.
- Double dating (two friends meet another pair).
- Events and local social activities.
- Music Mode and activity prompts.
- Smarter recommendations with controls and explanations.
- Paid-grade anti-spoof liveness (e.g., Azure Face Liveness, AWS Rekognition).

## 4. Data model (core tables)

- `users` — account, verified phone and email identity, status, timestamps.
- `profiles` — display name, birth date, gender, pronouns, intention, area, bio, lifestyle.
- `photos` — profile photos, main flag, moderation state.
- `verifications` — verification attempts, method (selfie now; liveness later), result, badge date.
- `interests` and profile-interest links.
- `settings` — visibility, discovery filters, dealbreakers, notification prefs, location consent.
- `likes` — liker, target, type (like/pass), timestamp.
- `matches` — pair, created time, state.
- `conversations` — one per match.
- `messages` — sender, body, media ref, timestamps, moderation state.
- `reports` — reporter, target, reason code, evidence, status.
- `blocks` — blocker, blocked, scope.
- `blocked_phones` — per-user block list keyed by a keyed hash of the normalised phone number (E.164), so it matches current and future registrations without storing raw numbers.
- `moderation_actions` — actor, action (warn/hide/suspend/ban/restore), target, reason.
- `audit_log` — staff actions and sensitive access.

Row-Level Security enforces that users read/write only their own data and matched counterparts' conversations.

## 5. Key flows

**Onboarding:** enter phone → phone OTP verify → enter email → email OTP verify → age gate → build profile → photo upload → (optional) selfie verification → (optional) import contacts / block people → discover.

**Discovery and match:** browse profile → like/pass → on mutual like create match + conversation → notify both.

**Chat:** open match → send text → block/report/unmatch available inline.

**Verification (launch):** take selfie → submit → review or automatic checks → badge granted → note shown that verification is a signal, not a guarantee.

**Verification (next):** take selfie → animated demo (head left, right, blink) → live guide with progress → on-device pass → upload reference frame → upgraded badge → optional manual review.

## 6. Safety, moderation, and POPIA

- Block/report reachable from every surface; clear reason codes; moderator queue with warn/hide/suspend/ban and an appeals path.
- Photo verification messaging must state it is a signal, not a guarantee.
- **Dual verification gate:** a profile cannot be created or activated until both the phone number and the email are OTP-verified. Enforce this server-side, not only in the client.
- **POPIA (South Africa):** biometric data is special personal information. At launch the selfie path avoids storing biometric templates; treat photos as normal personal information under consent and deletion rules. When liveness arrives, it requires explicit consent, minimal retention, secure storage, and a documented purpose. Other regions bring GDPR-class rules; design for the strictest.
- **Phone numbers and emails are personal information.** Both are collected for verification, so state that purpose at signup and keep retention clear. Importing a contact processes a third party's number: it needs explicit consent and a stated purpose. Store block entries as a keyed hash of the normalised number, not raw, so future registrations can be matched without retaining the plain number. Provide deletion of block entries.
- Rate limits on signup, likes, and messages. Age gate enforced server-side. Both phone and email verification enforced server-side before a profile is active.

## 7. Admin dashboard

- Search accounts and review profiles.
- Review reports with evidence and moderation history.
- Warn, suspend, ban, restore accounts.
- Remove reported photos or bios.
- Handle appeals.
- Metrics: sign-ups, active users, matches, reports, response times.
- Staff roles and permissions limiting access to sensitive data.
- All staff actions written to `audit_log`.

## 8. Mobile navigation

1. Discover — browse and like/pass.
2. Likes / Matches — matches and conversations.
3. Messages — active chats.
4. Events — optional; add with local partners later.
5. Profile — edit profile, filters, privacy, safety.

On small screens, combine Matches and Messages.

## 9. Launch sequence

1. Auth + profile + discovery + match + chat.
2. Safety: dual-verified identity gate + block/report + block-by-phone list (current and future) + moderation + selfie verification badge + privacy/account deletion.
3. Liveness verification upgrade (head-turn demo).
4. Social, events, and recommendation features.

## 10. Explicit non-goals for this document

- Payments, subscriptions, and premium tiers.
- Copying Tinder branding, assets, screen designs, or code.
- Liveness video at launch (moved to Next).
