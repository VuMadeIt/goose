import { handle, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/conversations/[id]/read">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { messaging } = await getDeliveryContext();
  await messaging.markRead(actor, id);
  return Response.json({ ok: true });
});
