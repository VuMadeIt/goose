import { handle, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

/**
 * GET /api/deliveries              → letters waiting for my reply (inbox)
 * GET /api/deliveries?bottleId=... → sender's per-route status for one bottle (no recipient identities)
 */
export const GET = handle(async (req: Request) => {
  const actor = await requireActor();
  const ctx = await getDeliveryContext();
  const bottleId = new URL(req.url).searchParams.get("bottleId");
  if (bottleId) return Response.json({ routes: await ctx.delivery.routeStatuses(actor, bottleId) });
  return Response.json({ letters: await ctx.delivery.listIncoming(actor) });
});
