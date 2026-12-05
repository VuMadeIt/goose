import { handle, readJson, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";
import { TextInput } from "@/server/delivery/http";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/conversations/[id]/messages">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return Response.json({ messages: await (await getDeliveryContext()).messaging.listMessages(actor, id) });
});

/** Idempotent per clientNonce, so the client can retry safely. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/conversations/[id]/messages">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { text, clientNonce } = await readJson(req, TextInput);
  return Response.json({ message: await (await getDeliveryContext()).messaging.send(actor, id, text, clientNonce) });
});
