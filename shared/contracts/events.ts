/**
 * The only event names in Goose (spec §7 "Canonical event list").
 * Do not add names without updating this file, AGENTS.md and the spec together.
 */
import { z } from "zod";
import { Id, Timestamp } from "./common";

const base = {
  id: Id,
  seq: z.number().int().nonnegative(),
  createdAt: Timestamp,
  /** Profile/guest ids allowed to see this event. Servers filter on it. */
  scope: z.array(Id).min(1),
};
const run = { ...base, runId: Id };
const bottle = { ...base, bottleId: Id };

const ev = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) =>
  z.object({ type: z.literal(type), ...shape });

export const GooseEvent = z.discriminatedUnion("type", [
  // Discovery (Lucas: L1/L2)
  ev("discovery.started", { ...run, payload: z.object({ goal: z.string() }) }),
  ev("discovery.local.completed", { ...run, payload: z.object({ strongMatchCount: z.number().int(), candidateCount: z.number().int() }) }),
  ev("discovery.fallback.started", { ...run, payload: z.object({ shortfall: z.number().int().positive() }) }),
  ev("discovery.intermediary.selected", { ...run, payload: z.object({ intermediaryLabel: z.string(), slot: z.number().int().min(0).max(2) }) }),
  ev("discovery.worker.started", { ...run, payload: z.object({ workerId: Id, slot: z.number().int().min(0).max(2) }) }),
  ev("discovery.worker.progress", { ...run, payload: z.object({ workerId: Id, profilesScanned: z.number().int(), candidatesFound: z.number().int(), partialNetwork: z.boolean() }) }),
  ev("discovery.worker.completed", { ...run, payload: z.object({ workerId: Id, slot: z.number().int().min(0).max(2), candidatesFound: z.number().int() }) }),
  ev("discovery.worker.failed", { ...run, payload: z.object({ workerId: Id, slot: z.number().int().min(0).max(2), reason: z.enum(["timeout", "provider_error", "model_error", "inaccessible"]) }) }),
  ev("discovery.budget.exhausted", { ...run, payload: z.object({ limit: z.string() }) }),
  ev("discovery.completed", { ...run, payload: z.object({ strongMatchCount: z.number().int(), source: z.enum(["local", "hybrid", "external", "fixture"]) }) }),
  ev("discovery.cancelled", { ...run, payload: z.object({ reason: z.enum(["user", "deadline"]) }) }),
  // Bottle (Wajeeh: W2)
  ev("bottle.released", { ...bottle, payload: z.object({ expiresAt: Timestamp, deliveryCount: z.number().int() }) }),
  ev("bottle.withdrawn", { ...bottle, payload: z.object({}) }),
  ev("bottle.expired", { ...bottle, payload: z.object({}) }),
  // Delivery (James: J2)
  ev("forward.requested", { ...bottle, payload: z.object({ forwardRequestId: Id, intermediaryLabel: z.string() }) }),
  ev("forward.accepted", { ...bottle, payload: z.object({ forwardRequestId: Id, linksIssued: z.number().int() }) }),
  ev("forward.declined", { ...bottle, payload: z.object({ forwardRequestId: Id }) }),
  ev("delivery.link_issued", { ...bottle, payload: z.object({ deliveryId: Id }) }),
  ev("delivery.sent", { ...bottle, payload: z.object({ deliveryId: Id, channel: z.enum(["in_app", "forwarded"]) }) }),
  ev("delivery.opened", { ...bottle, payload: z.object({ deliveryId: Id }) }),
  ev("reply.received", { ...bottle, payload: z.object({ deliveryId: Id, conversationId: Id }) }),
  ev("message.received", { ...base, payload: z.object({ conversationId: Id, messageId: Id }) }),
  // Friends (James: J1)
  ev("friendship.requested", { ...base, payload: z.object({ friendshipId: Id }) }),
  ev("friendship.accepted", { ...base, payload: z.object({ friendshipId: Id }) }),
]);
export type GooseEvent = z.infer<typeof GooseEvent>;
export type GooseEventType = GooseEvent["type"];
export type EventOf<T extends GooseEventType> = Extract<GooseEvent, { type: T }>;

export const EVENT_TYPES = GooseEvent.options.map((o) => o.shape.type.value) as GooseEventType[];
