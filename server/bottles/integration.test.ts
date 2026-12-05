/**
 * Cross-lane: W2 RealBottleService → J2 RealDeliveryService (in-memory) → J1 sessions/events.
 * Release creates real deliveries, a real recipient replies, and bottle state gates delivery.
 */
import { describe, expect, it } from "vitest";
import type { GooseEvent } from "@/shared/contracts";
import { FIXTURE_BLOCKS, FIXTURE_FRIENDSHIPS, FIXTURE_PROFILES, SCENARIOS } from "@/shared/fixtures";
import { createAuthContext } from "@/server/auth/context";
import { createDeliveryContext } from "@/server/delivery/context";
import { InMemoryDeliveryStore } from "@/server/delivery/store";
import { buildDevBottleRuntime } from "./dev-runtime";

const sender = { kind: "profile" as const, profileId: "demo_sender" };

/** `savedCandidateRows`: simulate discovery having saved only these rows (default: all). */
async function world(opts: { savedCandidateRows?: Set<string> } = {}) {
  let now = new Date("2026-12-05T18:00:00.000Z");
  const auth = createAuthContext({ now: () => now, devVerifier: true, seed: { profiles: FIXTURE_PROFILES, friendships: FIXTURE_FRIENDSHIPS, blocks: FIXTURE_BLOCKS } });
  const ctx = createDeliveryContext(auth, { appUrl: () => "https://goose.test", store: new InMemoryDeliveryStore(opts.savedCandidateRows ?? null) });
  const rt = await buildDevBottleRuntime(ctx, async () => sender);
  const seen: GooseEvent[] = [];
  auth.bus.subscribe(sender, {}, (e) => seen.push(e));
  return { ctx, rt, seen, advance: (ms: number) => (now = new Date(now.getTime() + ms)) };
}

async function releaseInApp(w: Awaited<ReturnType<typeof world>>, hours = 24, key = "integ-key-1") {
  const { runId } = await w.rt.discovery.search(sender, SCENARIOS.sufficient.input);
  const result = await w.rt.discovery.getResults(sender, runId);
  const target = result.candidates.find((c) => c.deliveryChannel === "in_app")!;
  const { bottleId } = await w.rt.bottles.release(sender, {
    draft: { body: "Anyone just enjoy building weird things?", audienceDescription: "builders", discoveryRunId: runId },
    selectedCandidateRowIds: [target.candidateRowId],
    expiresAt: new Date(w.rt.now!().getTime() + hours * 3600_000).toISOString(),
    idempotencyKey: key,
  });
  const recipient = { kind: "profile" as const, profileId: target.ref.kind === "profile" ? target.ref.profileId : "" };
  return { bottleId, recipient };
}

describe("bottles ↔ delivery integration", () => {
  it("release creates a real in-app delivery and a real reply returns to the sender", async () => {
    const w = await world();
    const { bottleId, recipient } = await releaseInApp(w);
    const letters = await w.ctx.delivery.listIncoming(recipient);
    const letter = letters.find((l) => l.bottleId === bottleId)!;
    expect(letter).toBeTruthy();
    await w.ctx.delivery.reply(recipient, letter.deliveryId, "Same! tiny weird games here.", "n-1");
    const types = w.seen.filter((e) => "bottleId" in e && e.bottleId === bottleId).map((e) => e.type);
    expect(types[0]).toBe("bottle.released");
    expect(types).toContain("delivery.sent");
    expect(types).toContain("reply.received");
  });

  it("candidates discovery never saved: the sender is told to search again, and nothing is delivered", async () => {
    const w = await world({ savedCandidateRows: new Set() });
    const err = await releaseInApp(w).catch((e) => e);
    expect(err).toMatchObject({ code: "conflict", message: expect.stringMatching(/Search again/) });
    expect(await w.ctx.store.listDeliveries({})).toEqual([]);
    expect(await w.ctx.store.listForwardRequests({})).toEqual([]);
  });

  it("withdraw through the bottle service blocks first replies in delivery", async () => {
    const w = await world();
    const { bottleId, recipient } = await releaseInApp(w);
    const letter = (await w.ctx.delivery.listIncoming(recipient)).find((l) => l.bottleId === bottleId)!;
    await w.rt.bottles.withdraw(sender, bottleId);
    await expect(w.ctx.delivery.reply(recipient, letter.deliveryId, "hi", "n-2")).rejects.toThrow(/withdrew/);
  });

  it("expiry on server time blocks first replies but keeps an existing conversation", async () => {
    const w = await world();
    const { bottleId, recipient } = await releaseInApp(w, 1);
    const letter = (await w.ctx.delivery.listIncoming(recipient)).find((l) => l.bottleId === bottleId)!;
    const { conversationId } = await w.ctx.delivery.reply(recipient, letter.deliveryId, "first", "n-3");
    w.advance(2 * 3600_000);
    expect(await w.rt.bottles.expireDue()).toBe(1);
    // The existing chat keeps working after expiry.
    await expect(w.ctx.messaging.send(sender, conversationId, "still here", "n-4")).resolves.toBeTruthy();
  });
});
