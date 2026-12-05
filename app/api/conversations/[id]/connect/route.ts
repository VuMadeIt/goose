import { handle, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/conversations/[id]/connect">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { messaging } = await getDeliveryContext();
  return Response.json(await messaging.requestConnection(actor, id));
});
