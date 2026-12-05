/**
 * Contract tests for the fixture fakes. Real adapters must pass the same behaviour
 * (copy the relevant cases into your lane's adapter tests).
 */
import { describe, expect, it } from "vitest";
import { GooseEvent } from "../contracts";
import { createFixtureWorld, FIXTURE_ACTORS, SCENARIOS, type ScenarioName } from ".";

const inHours = (h: number, from = new Date()) => new Date(from.getTime() + h * 3600_000).toISOString();

async function discover(name: ScenarioName) {
  const world = createFixtureWorld({ scenario: name });
  const actor = SCENARIOS[name].senderId === "demo_loner" ? FIXTURE_ACTORS.loner : FIXTURE_ACTORS.sender;
  const { runId } = await world.discovery.search(actor, world.scenario.input);
  return { world, actor, runId, result: await world.discovery.getResults(actor, runId) };
}

describe("discovery scenarios", () => {
  for (const name of Object.keys(SCENARIOS) as ScenarioName[]) {
    it(`${name} behaves as the spec expects`, async () => {
      const { result, world } = await discover(name);
      const e = SCENARIOS[name].expect;
      expect(result.source).toBe(e.source);
      expect(result.fallbackUsed).toBe(e.fallbackUsed);
      expect(result.usage.workers).toBe(e.workers);
      expect(result.strongMatchCount).toBeGreaterThanOrEqual(e.minStrong);
      expect(result.candidates.length).toBeLessThanOrEqual(5);
      for (const ev of world.bus.all()) expect(() => GooseEvent.parse(ev)).not.toThrow();
    });
  }

  it("sufficient local results make zero provider calls and launch zero workers", async () => {
    const { result, world } = await discover("sufficient");
    expect(result.usage.providerRequests).toBe(0);
    expect(world.bus.all().some((e) => e.type.startsWith("discovery.worker"))).toBe(false);
  });

  it("never returns self, direct friends, blocked or third-hop people", async () => {
    const { result } = await discover("sufficient");
    const ids = result.candidates.map((c) => (c.ref.kind === "profile" ? c.ref.profileId : c.ref.externalId));
    for (const banned of ["demo_sender", "demo_friend_a", "demo_friend_b", "demo_blocked", "demo_third_hop"]) expect(ids).not.toContain(banned);
  });

  it("empty graph gives an honest empty result", async () => {
    const { result } = await discover("empty");
    expect(result.status).toBe("empty");
    expect(result.candidates).toHaveLength(0);
  });

  it("worker failure keeps local matches and reports partial", async () => {
    const { result } = await discover("provider_failure");
    expect(result.status).toBe("partial");
    expect(result.candidates.length).toBeGreaterThan(0);
  });
});

describe("bottles, forwarding and replies", () => {
  async function releasePartial(expiresInHours = 24) {
    const ctx = await discover("partial");
    const { bottleId } = await ctx.world.bottles.release(ctx.actor, {
      draft: { body: "Anyone into game design?", audienceDescription: "game design", discoveryRunId: ctx.runId },
      selectedCandidateRowIds: ctx.result.candidates.map((c) => c.candidateRowId),
      expiresAt: inHours(expiresInHours),
      idempotencyKey: "release-key-1",
    });
    const token = [...ctx.world.backend.forwardRequests.values()][0].token;
    return { ...ctx, bottleId, token };
  }

  it("bottle.released comes before any delivery or forward event", async () => {
    const { world, bottleId } = await releasePartial();
    const types = world.bus.all().filter((e) => "bottleId" in e && e.bottleId === bottleId).map((e) => e.type);
    expect(types[0]).toBe("bottle.released");
  });

  it("release is idempotent", async () => {
    const { world, actor, runId, bottleId } = await releasePartial();
    const again = await world.bottles.release(actor, {
      draft: { body: "Anyone into game design?", audienceDescription: "game design", discoveryRunId: runId },
      selectedCandidateRowIds: [], expiresAt: inHours(24), idempotencyKey: "release-key-1",
    });
    expect(again.bottleId).toBe(bottleId);
    expect(world.backend.bottles.size).toBe(1);
  });

  it("external candidates go to the intermediary as a forward request, never straight to the recipient", async () => {
    const { world } = await releasePartial();
    const forwarded = [...world.backend.deliveries.values()].filter((d) => d.channel === "forwarded");
    expect(forwarded.length).toBeGreaterThan(0);
    expect(forwarded.every((d) => d.status === "pending_forward" && d.intermediaryProfileId === "demo_friend_b")).toBe(true);
  });

  it("only the intermediary can see or act on the forward request", async () => {
    const { world, token } = await releasePartial();
    await expect(world.delivery.getForwardRequest(FIXTURE_ACTORS.sender, token)).rejects.toThrow();
    await expect(world.delivery.getForwardRequest(FIXTURE_ACTORS.friendA, token)).rejects.toThrow();
    await expect(world.delivery.getForwardRequest(FIXTURE_ACTORS.friendB, token)).resolves.toBeTruthy();
  });

  it("full forward → redeem → reply flow; invite is single use", async () => {
    const { world, token } = await releasePartial();
    const view = await world.delivery.getForwardRequest(FIXTURE_ACTORS.friendB, token);
    const [invite] = await world.delivery.acceptForward(FIXTURE_ACTORS.friendB, token, view.suggestions.map((s) => ({ candidateRowId: s.candidateRowId, confirmedKnown: true as const, label: s.label })));
    expect(world.backend.deliveries.get(invite.deliveryId)!.status).toBe("link_issued");
    const t = invite.url.split("/").pop()!;
    const { deliveryId } = await world.delivery.redeemInvite(FIXTURE_ACTORS.guest, t);
    await expect(world.delivery.redeemInvite({ kind: "guest", guestId: "someone_else" }, t)).rejects.toThrow();
    const { conversationId } = await world.delivery.reply(FIXTURE_ACTORS.guest, deliveryId, "hi", "n1");
    const again = await world.delivery.reply(FIXTURE_ACTORS.guest, deliveryId, "hi", "n1");
    expect(again.conversationId).toBe(conversationId);
    const msgs = await world.messaging.listMessages(FIXTURE_ACTORS.sender, conversationId);
    expect(msgs).toHaveLength(1);
    await expect(world.messaging.listMessages(FIXTURE_ACTORS.friendB, conversationId)).rejects.toThrow();
    expect(world.bus.all().map((e) => e.type)).toContain("reply.received");
  });

  it("declining costs nothing and marks the route declined", async () => {
    const { world, token } = await releasePartial();
    await world.delivery.declineForward(FIXTURE_ACTORS.friendB, token);
    expect([...world.backend.deliveries.values()].filter((d) => d.channel === "forwarded").every((d) => d.status === "declined")).toBe(true);
  });

  it("expiry (server time) blocks new replies but not existing conversations", async () => {
    let now = new Date("2026-12-05T12:00:00Z");
    const world = createFixtureWorld({ scenario: "sufficient", now: () => now });
    const { runId } = await world.discovery.search(FIXTURE_ACTORS.sender, world.scenario.input);
    const result = await world.discovery.getResults(FIXTURE_ACTORS.sender, runId);
    const [a, b] = result.candidates;
    const { bottleId } = await world.bottles.release(FIXTURE_ACTORS.sender, {
      draft: { body: "hello", audienceDescription: "x", discoveryRunId: runId },
      selectedCandidateRowIds: [a.candidateRowId, b.candidateRowId], expiresAt: inHours(1, now), idempotencyKey: "exp-key-1",
    });
    const [d1, d2] = [...world.backend.deliveries.values()].filter((d) => d.bottleId === bottleId);
    const r1 = { kind: "profile" as const, profileId: d1.recipientProfileId! };
    const r2 = { kind: "profile" as const, profileId: d2.recipientProfileId! };
    const { conversationId } = await world.delivery.reply(r1, d1.id, "before expiry", "n1");
    now = new Date(now.getTime() + 2 * 3600_000);
    await expect(world.delivery.reply(r2, d2.id, "too late", "n2")).rejects.toThrow(/expired/);
    await expect(world.messaging.send(r1, conversationId, "still chatting", "n3")).resolves.toBeTruthy();
  });

  it("withdraw revokes open forward requests", async () => {
    const { world, actor, bottleId, token } = await releasePartial();
    await world.bottles.withdraw(actor, bottleId);
    await expect(world.delivery.acceptForward(FIXTURE_ACTORS.friendB, token, [])).rejects.toThrow();
  });
});
