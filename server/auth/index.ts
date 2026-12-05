/**
 * Auth/session contract for every lane (J1).
 *
 *   import { requireActor, requireProfile, handle, readJson } from "@/server/auth";
 *   export const GET = handle(async () => {
 *     const actor = await requireActor();      // profile or verified guest, else 401
 *     ...
 *   });
 *
 * Pure helpers (no next/headers) live in `session.ts`, `tokens.ts` and `errors.ts`
 * and are safe to import from tests and services.
 */
export * from "./errors";
export * from "./http";
export { actorId, ScopedEventBus, type NewEvent, type Publish } from "./event-bus";
export { COOKIE, resolveSession, type Session } from "./session";
export { getAuthContext, createAuthContext, type AuthContext } from "./context";
