import { handle, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

export const GET = handle(async () => {
  const actor = await requireActor();
  return Response.json({ conversations: await (await getDeliveryContext()).messaging.listConversations(actor) });
});
