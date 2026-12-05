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

## Demo accounts

All fixture people are synthetic (`demo_*`, `is_fixture = true`) and are never contacted. See `shared/fixtures/graph.ts`.

## Known limitations

- Only fixture adapters exist so far; real services land lane by lane.
- RLS is deny-by-default with only self-profile policies; per-table policies are pending (J1).
- No live HikerAPI or Claude calls yet.

## Discovery (Lucas: L1/L2)

- `GooseDiscoveryService` (`server/discovery/local/service.ts`) implements the shared `DiscoveryService`. It searches the Goose graph first (accepted friendships plus fresh cached Instagram mutuals, at most two edges). With ≥3 strong matches it returns them with zero provider calls and zero workers; otherwise it keeps local matches and calls the research fallback for the shortfall only.
- Providers (`server/providers/`): HikerAPI adapter (`HIKERAPI_ACCESS_KEY`), a labeled fixture provider, a 24h cache and an atomic budget ledger capped by `DISCOVERY_LIMITS`. `toContractProvider()` exposes either one as the shared `ProviderService`.
- API: `POST /api/discovery`, `GET /api/discovery/[id]`, `POST /api/discovery/[id]/cancel`. Until J1's auth helper lands, these use a dev-only actor (`?as=` or `x-goose-dev-user`, default `demo_sender`) and return 401 in production.
- Known limits: run state, events and the cache are in memory until W2's tables exist. The graph comes from `shared/fixtures` until J1's repos land. No live HikerAPI run has been made yet.
