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

## Bottles and goose chat (W2)

- `server/bottles/`: `RealBottleService` (idempotent, retry-safe release; server-time expiry; sender-only withdraw; `checkLive(bottleId)` for delivery to call on every redeem and first reply; `expireDue()` sweep).
- `server/goose-chat/`: one clarifying question, then a draft plus audience intent. Uses Claude (`GOOSE_ORCHESTRATOR_MODEL`, default `claude-opus-5-5`) only when `ANTHROPIC_API_KEY` is set; otherwise, or on any model error or refusal, a deterministic fallback.
- `features/compose/`: composer, release card (editable message, audience, recipients, 1h/6h/24h/48h/custom expiry), `useComposeFlow`, and `features/compose/dev/fixtureAdapter.ts` (dev/tests only).
- Migration `20261205010000_bottle_lifecycle.sql`: `bottle_is_live`, `expire_due_bottles`, `withdraw_bottle` (revoke open forward requests and unredeemed links), expiry clamping for links and forward requests. Not applied anywhere yet.
- `/api/bottles/*` answer `503` until auth (J1), real discovery (L1/L2), real delivery (J2) and a Postgres bottle repo are wired in `server/bottles/runtime.ts`. `/api/goose/chat` allows anonymous use only outside production.

## World, goose and sound (W1)

- `features/world/sceneMachine.ts`: the goose state machine. Only canonical events move the goose; clips end on timers (`choreography.ts`), so state is right with animation off. Opened arrivals persist in `localStorage` (`goose.scene.played.*`) and never replay.
- `features/world/GooseWorld.tsx`: scene + composer + release card. `WorkspaceShell.tsx`: activity rail and one panel; other lanes pass their panels in (`inbox`, `network`, `me`).
- `lib/audio/`: one `AudioManager` (synthesized cues, SFX/ambient channels, persisted mute, unlock on first press of the sound button). `AudioProvider`, `useAudio`, `SoundToggle` in `lib/audio/react.tsx`.
- `/dev/world`: the full loop on fixtures. "auto-reply" makes the fixture recipient reply after 4 s; "+1h clock" moves the dev clock forward to show expiry.

## Known limitations

- Only fixture adapters exist so far; real services land lane by lane.
- RLS is deny-by-default with only self-profile policies; per-table policies are drafted in `server/auth/rls-policies.draft.sql` (J1), not yet a migration.
- Auth, profile and friendship repositories are in-memory (dev seeds the fixture graph). Supabase adapters are the next J1 milestone; production refuses to start on in-memory storage.
- No live HikerAPI or Claude calls yet.

## Discovery (Lucas: L1/L2)

- `GooseDiscoveryService` (`server/discovery/local/service.ts`) implements the shared `DiscoveryService`. It searches the Goose graph first (accepted friendships plus fresh cached Instagram mutuals, at most two edges). With ≥3 strong matches it returns them with zero provider calls and zero workers; otherwise it keeps local matches and calls the research fallback for the shortfall only.
- Providers (`server/providers/`): HikerAPI adapter (`HIKERAPI_ACCESS_KEY`), a labeled fixture provider, a 24h cache and an atomic budget ledger capped by `DISCOVERY_LIMITS`. `toContractProvider()` exposes either one as the shared `ProviderService`.
- API: `POST /api/discovery`, `GET /api/discovery/[id]`, `POST /api/discovery/[id]/cancel`. The actor comes from J1's session (`discoveryActor()`: Supabase user, verified guest or the dev actor cookie). Outside production, `?as=` or `x-goose-dev-user` still selects a fixture actor for `/dev/discovery`. Without Supabase, discovery reads J1's profile, friendship and block repositories, so friendships accepted in the app count immediately.
- Supabase backing (opt-in): set `GOOSE_DISCOVERY_BACKEND=supabase` with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Discovery then reads `profiles`, `friendships`, `blocks`, `goose_identities`, `external_profiles` and `social_edges` (server-side, one sender's neighbourhood at a time) and persists runs to `discovery_runs`, `discovery_candidates`, `candidate_paths`, `candidate_evidence` and `research_events`, so results, `candidateRowId`s and event replays survive restarts. Outside production it also reads `is_fixture` rows, so `pnpm db:seed:fixtures` works; real runs never see fixture rows. `pnpm test:integration` exercises this against local Supabase.
- Social import: `POST /api/social/import` takes the sender's own Instagram relationships as `{source:"export", handle, followers, following}` (the "Download your information" JSON or plain username lists), `{source:"manual", handle, usernames}` or `{source:"instagram", handle}` (public lists via HikerAPI, page-capped). First degree = followers ∩ following. These are stored as observed `mutual` edges, never friendships. Passwords and cookies are never requested. Without the Supabase backing, imports are kept in memory only.
- Feasibility check: `HIKERAPI_ACCESS_KEY=… pnpm exec tsx server/providers/feasibility.ts --consent <handle>…` takes at most 3 consenting accounts and 3 pages per list. It prints ids, page sizes, pagination, mutual and bio coverage, request count and latency, and no profile content.
- Known limits: without the Supabase backing, run state, events and the cache are in memory (finished runs are kept for 1 hour) and the graph comes from `shared/fixtures`. With the backing, the swarm caches provider pages in `provider_cache` and researches with live HikerAPI only when `HIKERAPI_ACCESS_KEY` is set. With the backing, each run's provider ledger is written to `provider_requests`. No live HikerAPI run has been made yet.
- Research swarm (`server/discovery/swarm/`): ≤3 workers, one intermediary network each, sharing one cache, ledger and candidate registry. Claude runs the tool loop when `ANTHROPIC_API_KEY` and `GOOSE_WORKER_MODEL` are set; otherwise, or when the model fails, deterministic scoring is used. Only canonical `discovery.*` events are emitted.
- `GET /api/discovery/[id]/events` streams those events over SSE and replays after `Last-Event-ID`.
- `/dev/discovery` has 5 design options (`?design=islands|ledger|constellation|tides|quiet`) and the journey graph. The "Linked Instagram" world links `demo_sender` to a labeled demo network, so research runs across 3 circles.
- Optional research tools: `get_interest_signals` (public bios of up to one page of accounts a shortlisted candidate follows; weak evidence, never new candidates; 5 pages per run) and `research_link` (summary of the page a profile itself links to; 5 reads per run). `research_link` is off unless `GOOSE_RESEARCH_LINKS=1`: it allows public HTTPS on port 443 only, re-checks every redirect, rejects private addresses and caps size and time, but DNS rebinding between the check and the fetch is not prevented.
- The journey graph (Constellation design) uses React Flow; nodes cannot be dragged, connected or deleted.
