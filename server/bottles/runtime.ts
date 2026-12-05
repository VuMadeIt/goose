/**
 * Wiring for the bottle routes.
 *
 * Development: the real RealBottleService over J1 sessions + J2's real DeliveryService
 * (in-memory or Postgres), with labeled fixture discovery as a stand-in (see dev-runtime.ts).
 *
 * Production: the same RealBottleService on Postgres only: bottles in the `bottles` table
 * (PgBottleRepo, migration 20261205020000), J2's Postgres delivery store, and release validated
 * against L1/L2's real discovery run. No fixtures. Without Postgres the routes answer 503.
 * Nothing is faked in production.
 */
import type { DeliveryContext } from "@/server/delivery/context";
import type { BottleHttpDeps } from "./http";
import type { DevBottleRuntime } from "./dev-runtime";
import { PgBottleRepo } from "./pg-repo";
import { RealBottleService } from "./service";

const g = globalThis as typeof globalThis & { __gooseBottles?: Promise<DevBottleRuntime | null> };

export async function getBottleRuntime(): Promise<DevBottleRuntime | null> {
  g.__gooseBottles ??= (async () => {
    const [{ getDeliveryContext }, { currentSession }] = await Promise.all([import("@/server/delivery/context"), import("@/server/auth/http")]);
    const resolveActor = async () => (await currentSession()).actor;
    if (process.env.NODE_ENV === "production") {
      const ctx = await getDeliveryContext().catch(() => null);
      return ctx ? buildProductionBottleRuntime(ctx, resolveActor) : null;
    }
    const { buildDevBottleRuntime } = await import("./dev-runtime");
    return buildDevBottleRuntime(await getDeliveryContext(), resolveActor);
  })();
  const rt = await g.__gooseBottles;
  // A failed production setup (e.g. env not set yet) is retried on the next request.
  if (!rt) g.__gooseBottles = undefined;
  return rt;
}

/**
 * Production: Postgres bottles, and release re-validated only against the sender's own real
 * discovery run. Returns null when storage isn't Postgres (production never runs in memory).
 */
export function buildProductionBottleRuntime(ctx: DeliveryContext, resolveActor: BottleHttpDeps["resolveActor"]): DevBottleRuntime | null {
  if (!ctx.auth.rpc) return null;
  const discovery: DevBottleRuntime["discovery"] = {
    async search() {
      throw new Error("bottle routes don't start searches in production; use /api/discovery");
    },
    async getResults(actor, runId) {
      const { runtimeForRun } = await import("@/server/discovery/local/runtime");
      const real = await runtimeForRun(actor, runId);
      if (!real) throw new Error("discovery run not found");
      return real.service.getResults(actor, runId);
    },
  };
  const bottles = new RealBottleService({
    repo: new PgBottleRepo(ctx.auth.rpc),
    discovery,
    delivery: ctx.delivery,
    events: { publish: ctx.auth.bus.publish },
    now: ctx.auth.now,
  });
  return { resolveActor, bottles, discovery, now: ctx.auth.now };
}

export const notConfigured = () =>
  Response.json({ error: "unavailable", message: "Bottles are not connected to a database yet." }, { status: 503 });
