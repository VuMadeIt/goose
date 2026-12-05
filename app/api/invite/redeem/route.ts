import { handle, readJson, requireActor } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";
import { TokenInput } from "@/server/delivery/http";

/** Claims the single-use link for a verified guest (or profile). Status → sent. */
export const POST = handle(async (req: Request) => {
  const actor = await requireActor();
  const { token } = await readJson(req, TokenInput);
  return Response.json(await (await getDeliveryContext()).delivery.redeemInvite(actor, token));
});
