import { handle, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/deliveries/[id]/pass">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await (await getDeliveryContext()).delivery.pass(actor, id);
  return Response.json({ ok: true });
});
