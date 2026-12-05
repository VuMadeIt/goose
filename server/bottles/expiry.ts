/**
 * Bottle expiry rules (spec §1, AGENTS.md "Expiry").
 * The countdown starts on release, never on drafting, and is always checked against server time.
 */
import { z } from "zod";
import { DEFAULT_EXPIRY_HOURS, EXPIRY_PRESETS_HOURS, Timestamp } from "@/shared/contracts";

const HOUR_MS = 3600_000;

/**
 * Upper bound for a custom expiry. The spec sets no maximum; 7 days is a small,
 * reversible guard against "forever" bottles. Change here only.
 */
export const MAX_CUSTOM_EXPIRY_HOURS = 7 * 24;
/** A custom expiry must leave the bottle at least this long to travel. */
export const MIN_CUSTOM_EXPIRY_MINUTES = 5;

export const ExpiryChoice = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("preset"), hours: z.union(EXPIRY_PRESETS_HOURS.map((h) => z.literal(h))) }),
  z.object({ kind: z.literal("custom"), at: Timestamp }),
]);
export type ExpiryChoice = z.infer<typeof ExpiryChoice>;

export const DEFAULT_EXPIRY_CHOICE: ExpiryChoice = { kind: "preset", hours: DEFAULT_EXPIRY_HOURS };

export class ExpiryError extends Error {}

/** Resolves a choice to an absolute UTC timestamp, measured from `now` (the release moment). */
export function resolveExpiry(choice: ExpiryChoice, now: Date): string {
  if (choice.kind === "preset") return new Date(now.getTime() + choice.hours * HOUR_MS).toISOString();
  const at = new Date(choice.at);
  assertExpiryWindow(at, now);
  return at.toISOString();
}

/** Throws unless `expiresAt` is in the allowed window after `now`. Used again on the server at release. */
export function assertExpiryWindow(expiresAt: Date, now: Date) {
  const delta = expiresAt.getTime() - now.getTime();
  if (Number.isNaN(delta)) throw new ExpiryError("expiry is not a valid time");
  if (delta < MIN_CUSTOM_EXPIRY_MINUTES * 60_000) throw new ExpiryError(`expiry must be at least ${MIN_CUSTOM_EXPIRY_MINUTES} minutes away`);
  if (delta > MAX_CUSTOM_EXPIRY_HOURS * HOUR_MS) throw new ExpiryError(`expiry must be within ${MAX_CUSTOM_EXPIRY_HOURS / 24} days`);
}

/** True when a released bottle can still take new deliveries, redeems and first replies. */
export function isPastExpiry(expiresAt: string | null, now: Date): boolean {
  return expiresAt !== null && now.getTime() >= new Date(expiresAt).getTime();
}

/** Human countdown for the navigation panel, e.g. "23h 12m left". Display only. */
export function formatRemaining(expiresAt: string, now: Date): string {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (ms <= 0) return "expired";
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return `${mins}m left`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `${h}h ${m}m left` : `${h}h left`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d}d ${rh}h left` : `${d}d left`;
}
