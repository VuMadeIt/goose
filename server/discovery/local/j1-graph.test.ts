import { describe, expect, it } from "vitest";
import { FIXTURE_ACTORS, FIXTURE_BLOCKS, FIXTURE_FRIENDSHIPS, FIXTURE_NOW, FIXTURE_PROFILES, InMemoryEventBus, SCENARIOS } from "@/shared/fixtures";
import { createAuthContext } from "@/server/auth/context";
import { fixtureDiscoveryGraph } from "./fixture-graph";
import { j1DiscoveryGraph } from "./j1-graph";
import { GooseDiscoveryService } from "./service";

const now = new Date(FIXTURE_NOW);

async function setup() {
  const ctx = createAuthContext({ now: () => now, devVerifier: true, seed: { profiles: FIXTURE_PROFILES, friendships: FIXTURE_FRIENDSHIPS, blocks: FIXTURE_BLOCKS } });
  const svc = new GooseDiscoveryService({ graph: j1DiscoveryGraph(async () => ctx.repos, fixtureDiscoveryGraph()), events: new InMemoryEventBus(() => now), now: () => now });
  const run = async () => {
    const { runId } = await svc.search(FIXTURE_ACTORS.sender, SCENARIOS.sufficient.input);
    const r = (await svc.wait(runId))!;
    return r.candidates.map((c) => (c.ref.kind === "profile" ? c.ref.profileId : c.ref.externalId));
  };
  return { ctx, run };
}

describe("discovery over J1's repositories", () => {
  it("matches the fixture graph on the seeded data", async () => {
    const { run } = await setup();
    const ids = await run();
    expect(ids).toEqual(expect.arrayContaining(["demo_target_1", "demo_target_2", "demo_target_3", "ig_ext_target_4"]));
    for (const banned of ["demo_sender", "demo_friend_a", "demo_blocked", "demo_third_hop"]) expect(ids).not.toContain(banned);
  });

  it("sees blocks made through J1 right away", async () => {
    const { ctx, run } = await setup();
    await ctx.repos.blocks.block("demo_target_2", "demo_sender");
    expect(await run()).not.toContain("demo_target_2");
  });

  it("an accepted friendship turns a third-hop person into a two-edge candidate", async () => {
    const { ctx, run } = await setup();
    expect(await run()).not.toContain("demo_third_hop");
    const [userA, userB] = ["demo_friend_a", "demo_third_hop"].sort();
    await ctx.repos.friendships.insert({ id: "f_new", userA, userB, status: "accepted", requestedBy: userA, acceptedAt: FIXTURE_NOW });
    expect(await run()).toContain("demo_third_hop");
  });
});
