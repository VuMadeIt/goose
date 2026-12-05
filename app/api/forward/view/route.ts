import { handle, readJson, requireProfile } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";
import { ForwardRefInput } from "@/server/delivery/http";

/** View a forward request by link token or (from the inbox) by id. Intermediary only; needs an account. */
export const POST = handle(async (req: Request) => {
  const actor = await requireProfile();
  const ref = await readJson(req, ForwardRefInput);
  return Response.json(await (await getDeliveryContext()).delivery.viewForward(actor, ref));
});
