# Dandaro Love

Safety-first dating app for Southern Africa, built with Expo, React Native, TypeScript, and Supabase.

## Requirements

- Node.js 20 or newer
- npm
- Supabase CLI
- Expo Go or a development build for native device testing

## Setup

```bash
npm ci
cp .env.example .env
```

Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `.env`.

Start the local database and apply migrations:

```bash
npx supabase start
npx supabase db reset
```

Start the app:

```bash
npm start
```

Open the web preview with `npm run web`.

## Checks

```bash
npm run lint
npx tsc --noEmit
npm test
npx supabase test db
```

GitHub Actions runs typecheck, lint, and tests on every push and pull request.

## Local phone verification

The committed Supabase config disables test OTPs and Twilio. To test phone sign-up locally, add your number and a test code to `supabase/config.jsonc`, then restart Supabase. Use placeholder Twilio credentials only; local test numbers do not send SMS.

Do not commit test OTP entries or Twilio credentials. Never push this config to a hosted Supabase project.

## Documentation

- `AGENTS.md`: project rules and Expo workflow
- `docs/DESIGN.md`: product and technical design
- `docs/superpowers/specs/`: feature specs
- `docs/superpowers/plans/`: implementation plans
