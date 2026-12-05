import { handle, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/conversations/[id]/block">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { messaging } = await getDeliveryContext();
  await messaging.block(actor, id);
  return Response.json({ ok: true });
});
