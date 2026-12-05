import { currentSession, handle, readJson } from "@/server/auth";
import { getDeliveryContext } from "@/server/delivery/context";
import { TokenInput } from "@/server/delivery/http";

/** Recipient landing data. No account needed to read; the message is hidden once used by someone else or expired. */
export const POST = handle(async (req: Request) => {
  const { token } = await readJson(req, TokenInput);
  const { actor } = await currentSession();
  return Response.json(await (await getDeliveryContext()).delivery.viewInvite(token, actor));
});
