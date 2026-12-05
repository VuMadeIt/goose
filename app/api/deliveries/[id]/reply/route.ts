import { handle, readJson, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";
import { TextInput } from "@/server/delivery/http";

/** First reply: atomically opens the private conversation. Refused after expiry or withdrawal. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/deliveries/[id]/reply">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { text, clientNonce } = await readJson(req, TextInput);
  return Response.json(await (await getDeliveryContext()).delivery.reply(actor, id, text, clientNonce));
});
