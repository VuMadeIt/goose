import type { GooseEvent, GooseEventType } from "@/shared/contracts";
import { handle, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";
import { identitiesOf } from "@/server/delivery/identity";

/** Events the inbox, invite and world scene care about. Discovery events have their own stream (L2). */
const TYPES: GooseEventType[] = [
  "bottle.released", "bottle.withdrawn", "bottle.expired",
  "forward.requested", "forward.accepted", "forward.declined",
  "delivery.link_issued", "delivery.sent", "delivery.opened", "reply.received", "message.received",
  "friendship.requested", "friendship.accepted",
  // Research progress for the world scene (L2 copies these onto the scoped bus).
  "discovery.started", "discovery.intermediary.selected", "discovery.worker.started", "discovery.worker.completed", "discovery.worker.failed",
  "discovery.completed", "discovery.cancelled",
];

/**
 * DeliveryService.subscribe(userId) as Server-Sent Events. Only events whose scope includes me.
 * Reconnects replay from Last-Event-ID (the event id) when this instance has it; otherwise
 * nothing is replayed and the client refetches on reconnect. Events are de-duplicated by id
 * client-side too, so the goose never replays an arrival twice.
 */
export const GET = handle(async (req: Request) => {
  const actor = await requireActor();
  const ctx = await getDeliveryContext();
  const ids = await identitiesOf(actor, ctx.auth.repos.guests);
  const last = (req.headers.get("last-event-id") ?? new URL(req.url).searchParams.get("after") ?? "").trim();
  const afterId = last && last.length <= 64 ? last : undefined;
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const seen = new Set<string>();
      const send = (e: GooseEvent) => {
        if (seen.has(e.id)) return;
        seen.add(e.id);
        controller.enqueue(enc.encode(`id: ${e.id}\nevent: goose\ndata: ${JSON.stringify(e)}\n\n`));
      };
      // identitiesOf returns the actor first, then guest sessions this profile upgraded from.
      const unsubs = ids.map((id, i) => ctx.auth.bus.subscribe(i === 0 ? actor : { kind: "guest", guestId: id }, { types: TYPES, afterId }, send));
      const ping = setInterval(() => controller.enqueue(enc.encode(`: ping\n\n`)), 25_000);
      req.signal.addEventListener("abort", () => {
        clearInterval(ping);
        unsubs.forEach((u) => u());
        try {
          controller.close();
        } catch {}
      });
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
});
