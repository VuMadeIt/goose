import { z } from "zod";
import { getAuthContext, handle, readJson, requireProfile } from "@/server/auth";

export const POST = handle(async (req: Request) => {
  const actor = await requireProfile();
  const { code } = await readJson(req, z.object({ code: z.string().min(1).max(200) }));
  const { friendship, inviterName } = await (await getAuthContext()).friendshipService.redeemInvite(actor, code);
  return Response.json({ friendshipId: friendship.id, status: friendship.status, inviterName });
});
