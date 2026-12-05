import { z } from "zod";
import { handle, readJson, requireProfile } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";
import { ForwardRefInput } from "@/server/delivery/http";

/** Declining costs nothing; the sender sees "declined" with no reason. */
export const POST = handle(async (req: Request) => {
  const actor = await requireProfile();
  const { ref } = await readJson(req, z.object({ ref: ForwardRefInput }));
  await (await getDeliveryContext()).delivery.decline(actor, ref);
  return Response.json({ ok: true });
});
