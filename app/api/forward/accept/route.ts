import { z } from "zod";
import { handle, readJson, requireProfile } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";
import { ForwardRefInput, Recipients } from "@/server/delivery/http";

/** Intermediary confirms who they know; returns one single-use invite link + copyable text per person. */
export const POST = handle(async (req: Request) => {
  const actor = await requireProfile();
  const body = await readJson(req, z.object({ ref: ForwardRefInput, recipients: Recipients }));
  return Response.json({ invites: await (await getDeliveryContext()).delivery.accept(actor, body.ref, body.recipients) });
});
