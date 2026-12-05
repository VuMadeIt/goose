import { handle, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

/** My open "Can you pass this on?" requests (intermediary inbox). */
export const GET = handle(async () => {
  const actor = await requireActor();
  return Response.json({ requests: await (await getDeliveryContext()).delivery.listMyForwardRequests(actor) });
});
