/**
 * Wiring for the bottle routes.
 *
 * Development: the real RealBottleService over J1 sessions + J2's real DeliveryService
 * (in-memory), with labeled fixture discovery until L1/L2 land (see dev-runtime.ts).
 *
 * Production: returns null (routes answer 503) until all of these exist:
 *   - discovery:   L1/L2 real DiscoveryService
 *   - auth/delivery storage: J1/J2 Supabase repositories (their contexts refuse in-memory in production)
 *   - persistence: createSupabaseBottleRepo() (ready; migration 20261205020000)
 * Nothing is faked in production.
 */
import type { DevBottleRuntime } from "./dev-runtime";

const g = globalThis as typeof globalThis & { __gooseBottles?: Promise<DevBottleRuntime> };

export async function getBottleRuntime(): Promise<DevBottleRuntime | null> {
  if (process.env.NODE_ENV === "production") return null;
  g.__gooseBottles ??= (async () => {
    const [{ getDeliveryContext }, { currentSession }, { buildDevBottleRuntime }] = await Promise.all([
      import("@/server/delivery/context"),
      import("@/server/auth/http"),
      import("./dev-runtime"),
    ]);
    return buildDevBottleRuntime(await getDeliveryContext(), async () => (await currentSession()).actor);
  })();
  return g.__gooseBottles;
}

export const notConfigured = () =>
  Response.json({ error: "unavailable", message: "Bottles are not connected to a database yet." }, { status: 503 });
