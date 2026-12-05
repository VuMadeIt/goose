import { z } from "zod";
import { getAuthContext, handle, readJson, requireProfile } from "@/server/auth";

export const POST = handle(async (req: Request) => {
  const actor = await requireProfile();
  const { profileId } = await readJson(req, z.object({ profileId: z.string().min(1) }));
  const f = await (await getAuthContext()).friendshipService.request(actor, profileId);
  return Response.json({ friendshipId: f.id, status: f.status });
});
