/** Test harness for J2: real services over in-memory stores and the labeled fixture graph. */
import type { Actor, Bottle, Candidate } from "@/shared/contracts";
import { FIXTURE_ACTORS, FIXTURE_BLOCKS, FIXTURE_FRIENDSHIPS, FIXTURE_PROFILES, SCENARIOS, FakeDiscoveryService, InMemoryEventBus } from "@/shared/fixtures";
import { createAuthContext } from "@/server/auth/context";
import { createDeliveryContext } from "./context";
import { InMemoryDeliveryStore } from "./store";

export const T0 = new Date("2026-12-05T12:00:00Z");
export const as = (profileId: string): Actor => ({ kind: "profile", profileId });

/** `savedCandidateRows`: simulate discovery having saved only these candidate rows (default: all). */
export function harness(opts: { savedCandidateRows?: Set<string> } = {}) {
  const clock = { now: new Date(T0) };
  const auth = createAuthContext({ now: () => clock.now, devVerifier: true, seed: { profiles: FIXTURE_PROFILES, friendships: FIXTURE_FRIENDSHIPS, blocks: FIXTURE_BLOCKS } });
  const ctx = createDeliveryContext(auth, { appUrl: () => "https://goose.test", store: new InMemoryDeliveryStore(opts.savedCandidateRows ?? null) });
  const advance = (ms: number) => (clock.now = new Date(clock.now.getTime() + ms));

  function putBottle(over: Partial<Bottle> = {}): Bottle {
    const b: Bottle = {
      id: `bottle_${Math.random().toString(36).slice(2)}`, senderId: "demo_sender", body: "Anyone into game design?", audienceDescription: "game design",
      discoveryRunId: null, createdAt: clock.now.toISOString(), releasedAt: clock.now.toISOString(),
      expiresAt: new Date(clock.now.getTime() + 24 * 3600_000).toISOString(), withdrawnAt: null, status: "active", ...over,
    };
    ctx.devBottles!.put(b);
    return b;
  }

  async function candidates(scenario: "partial" | "sufficient" = "partial"): Promise<Candidate[]> {
    const d = new FakeDiscoveryService({ bus: new InMemoryEventBus(() => clock.now) });
    const { runId } = await d.search(FIXTURE_ACTORS.sender, SCENARIOS[scenario].input);
    return (await d.getResults(FIXTURE_ACTORS.sender, runId)).candidates;
  }

  async function release(scenario: "partial" | "sufficient" = "partial", over: Partial<Bottle> = {}) {
    const bottle = putBottle(over);
    const cands = await candidates(scenario);
    const deliveries = await ctx.delivery.createDeliveries(bottle.id, cands);
    return { bottle, cands, deliveries };
  }

  async function verifiedGuest(email: string): Promise<Actor> {
    const { devCode } = await auth.guestService.start(email);
    const g = await auth.guestService.verify(email, devCode!);
    return { kind: "guest", guestId: g.id };
  }

  const tokenOf = (url: string) => url.split("/").pop()!;
  return { auth, ctx, clock, advance, putBottle, candidates, release, verifiedGuest, tokenOf };
}
