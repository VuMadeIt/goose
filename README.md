# Goose

> Good people are closer than you think.

Tell a goose what you're looking for. It finds people at most one friend away, carries your message to them, and comes back with real replies. Built for HackAI Toronto.

- **Coding agents and builders:** start with [`AGENTS.md`](AGENTS.md).
- **Full product spec:** [`docs/SPEC.md`](docs/SPEC.md).

## Setup

```bash
pnpm install
cp .env.example .env.local   # optional: everything runs on fixtures without it
pnpm dev                     # http://localhost:3000/dev
pnpm check                   # lint + typecheck + tests
```

Local database (needs Docker):

```bash
pnpm db:start
pnpm exec supabase status    # copy the URL, anon key and service role key into .env.local
pnpm db:seed:fixtures
```

## Dev routes (fixture data only, disabled in production)

| Route | Owner | Shows |
|---|---|---|
| `/dev/world` | Wajeeh | Release → goose away → reply event sequence for the scene |
| `/dev/discovery` | Lucas | Discovery scenarios: sufficient, partial, empty, provider failure |
| `/dev/messaging` | James | Forward request → invite link → guest reply → conversation |

## Auth and sessions (J1)

- **Profiles** sign in with Supabase Auth; `POST /api/profiles` creates the profile for the signed-in user.
- **Guests** (invite recipients) verify an email with a 6-digit code (`/api/auth/guest/start`, `/verify`) and get a signed httpOnly cookie. Only an HMAC of the email is stored. Without Supabase env vars the code is returned in the response (dev only).
- **Dev identities:** in development, `POST /api/auth/dev-login {"profileId":"demo_sender"}` acts as a fixture profile. Ignored in production.
- Route handlers use `requireActor()` / `requireProfile()` from `@/server/auth`.
- `GOOSE_SESSION_SECRET` (32+ chars) is required in production.
- RLS: the proposed per-table policies are in `server/auth/rls-policies.draft.sql` (tested in `rls-draft.test.ts`), waiting for Wajeeh to turn into a migration.

## Demo accounts

All fixture people are synthetic (`demo_*`, `is_fixture = true`) and are never contacted. See `shared/fixtures/graph.ts`.

## Known limitations

- Only fixture adapters exist so far; real services land lane by lane.
- RLS is deny-by-default with only self-profile policies; per-table policies are drafted in `server/auth/rls-policies.draft.sql` (J1), not yet a migration.
- Auth, profile and friendship repositories are in-memory (dev seeds the fixture graph). Supabase adapters are the next J1 milestone; production refuses to start on in-memory storage.
- No live HikerAPI or Claude calls yet.
