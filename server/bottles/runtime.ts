/**
 * Production wiring for the bottle routes.
 *
 * Deliberately returns null until the real adapters exist:
 *   - actor resolution: J1 publishes the session helper in server/auth/
 *   - discovery:        L1/L2 real DiscoveryService
 *   - delivery:         J2 real DeliveryService
 *   - persistence:      ready: createSupabaseBottleRepo() (server/bottles/supabase.ts), PgBottleRepo over
 *                       migration 20261205020000. Needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.
 * Until then the routes answer 503 instead of faking anything. Dev routes run the same
 * service in the browser against fixtures.
 */
import type { BottleHttpDeps } from "./http";

export function getBottleRuntime(): BottleHttpDeps | null {
  return null;
}

export const notConfigured = () =>
  Response.json({ error: "unavailable", message: "Bottles are not connected to a database yet." }, { status: 503 });
