import { z } from "zod";
import { handle, readJson, requireProfile } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";

/** Sender gets a fresh forward-request link to send to an intermediary who isn't on Goose yet. */
export const POST = handle(async (req: Request) => {
  const actor = await requireProfile();
  const { forwardRequestId } = await readJson(req, z.object({ forwardRequestId: z.string().min(1) }));
  return Response.json(await (await getDeliveryContext()).delivery.forwardLinkForSender(actor, forwardRequestId));
});
