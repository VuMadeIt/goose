/**
 * Composition root for J2 (delivery + messaging), layered on the J1 auth context so both
 * share one event bus and the same profile/friendship/block repositories.
 * In-memory storage is dev/test only (see server/auth/context.ts).
 */
import { getAuthContext, type AuthContext } from "@/server/auth/context";
import { RealMessagingService } from "@/server/messaging/service";
import { RealDeliveryService } from "./service";
import { InMemoryBottleReader, InMemoryDeliveryStore } from "./store";

export const appUrl = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export function createDeliveryContext(auth: AuthContext, opts: { appUrl?: () => string } = {}) {
  const store = new InMemoryDeliveryStore();
  const bottles = new InMemoryBottleReader();
  const { profiles, friendships, blocks, guests, reports } = auth.repos;
  const common = { store, bottles, profiles, blocks, guests, publish: auth.bus.publish, now: auth.now };
  const delivery = new RealDeliveryService({ ...common, friendships, appUrl: opts.appUrl ?? appUrl });
  const messaging = new RealMessagingService({ ...common, reports, friendships: auth.friendshipService });
  return { auth, store, bottles, delivery, messaging };
}
export type DeliveryContext = ReturnType<typeof createDeliveryContext>;

const g = globalThis as typeof globalThis & { __gooseDelivery?: Promise<DeliveryContext> };

export function getDeliveryContext(): Promise<DeliveryContext> {
  g.__gooseDelivery ??= getAuthContext().then((auth) => createDeliveryContext(auth));
  return g.__gooseDelivery;
}
