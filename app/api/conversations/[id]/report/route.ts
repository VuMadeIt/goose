import { z } from "zod";
import { handle, readJson, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/conversations/[id]/report">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { reason } = await readJson(req, z.object({ reason: z.string().min(1).max(500) }));
  await (await getDeliveryContext()).messaging.report(actor, id, reason);
  return Response.json({ ok: true });
});
