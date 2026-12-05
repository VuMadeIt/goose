/**
 * DEV ONLY: stands in for W2's release step so /dev/messaging can run the real delivery flow.
 * Runs the fixture discovery for demo_sender, stores a labeled fixture bottle, then calls the
 * real DeliveryService.createDeliveries. Never called in production (the route 404s).
 */
import type { Bottle } from "@/shared/contracts";
import { fail } from "@/server/auth/errors";
import type { DeliveryContext } from "./context";

const devBottlesOf = (ctx: DeliveryContext) =>
  ctx.devBottles ?? fail("conflict", "The fixture release runs on in-memory storage only. Set GOOSE_STORAGE=memory, or release through the composer.");

export async function seedDevRelease(ctx: DeliveryContext, opts: { scenario?: "partial" | "sufficient"; expiresInMinutes?: number; body?: string } = {}) {
  const devBottles = devBottlesOf(ctx);
  const fx = await import("@/shared/fixtures");
  const scenario = fx.SCENARIOS[opts.scenario ?? "partial"];
  const discovery = new fx.FakeDiscoveryService({ bus: new fx.InMemoryEventBus(ctx.auth.now) });
  const sender = fx.FIXTURE_ACTORS.sender;
  const { runId } = await discovery.search(sender, scenario.input);
  const result = await discovery.getResults(sender, runId);
  const now = ctx.auth.now();
  const bottle: Bottle = {
    id: crypto.randomUUID(),
    senderId: sender.profileId,
    body: opts.body ?? "Everyone around me is chasing internships. Anyone else just like building weird little game prototypes?",
    audienceDescription: scenario.input.audience.description,
    discoveryRunId: runId,
    createdAt: now.toISOString(),
    releasedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + (opts.expiresInMinutes ?? 24 * 60) * 60_000).toISOString(),
    withdrawnAt: null,
    status: "active",
  };
  devBottles.put(bottle);
  ctx.auth.bus.publish({ type: "bottle.released", bottleId: bottle.id, scope: [sender.profileId], payload: { expiresAt: bottle.expiresAt!, deliveryCount: result.candidates.length } });
  const deliveries = await ctx.delivery.createDeliveries(bottle.id, result.candidates);
  return { bottle, deliveries, candidates: result.candidates.map((c) => ({ candidateRowId: c.candidateRowId, displayLabel: c.displayLabel, channel: c.deliveryChannel })) };
}

/** DEV ONLY: withdraw the fixture bottle (stands in for W2's BottleService.withdraw). */
export async function withdrawDevBottle(ctx: DeliveryContext, bottleId: string) {
  const devBottles = devBottlesOf(ctx);
  const b = await devBottles.get(bottleId);
  if (!b) return;
  devBottles.put({ ...b, status: "withdrawn", withdrawnAt: ctx.auth.now().toISOString() });
  await ctx.delivery.revokeForBottle(bottleId);
  ctx.auth.bus.publish({ type: "bottle.withdrawn", bottleId, scope: [b.senderId], payload: {} });
}
