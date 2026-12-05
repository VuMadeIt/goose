import { z } from "zod";
import { handle, readJson, requireProfile } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

/** "Ask a friend to pass it on": a forward request with no suggestions, to one of my accepted friends. */
export const POST = handle(async (req: Request) => {
  const actor = await requireProfile();
  const { bottleId, friendProfileId } = await readJson(req, z.object({ bottleId: z.string().min(1), friendProfileId: z.string().min(1) }));
  const fr = await (await getDeliveryContext()).delivery.askFriendToForward(actor, bottleId, friendProfileId);
  return Response.json({ forwardRequestId: fr.id }, { status: 201 });
});
