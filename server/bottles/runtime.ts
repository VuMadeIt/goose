/**
 * Production wiring for the bottle routes.
 *
 * Deliberately returns null until the real adapters exist:
 *   - actor resolution: J1 publishes the session helper in server/auth/
 *   - discovery:        L1/L2 real DiscoveryService
 *   - delivery:         J2 real DeliveryService
 *   - persistence:      a Postgres BottleRepo over migrations 20261205000000 + 20261205010000
 * Until then the routes answer 503 instead of faking anything. Dev routes run the same
 * service in the browser against fixtures.
 */
import type { BottleHttpDeps } from "./http";

export function getBottleRuntime(): BottleHttpDeps | null {
  return null;
}

export const notConfigured = () =>
  Response.json({ error: "unavailable", message: "Bottles are not connected to a database yet." }, { status: 503 });
