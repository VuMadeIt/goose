import { z } from "zod";
import { fail, getAuthContext, handle, readJson, setDevActorCookie } from "@/server/auth";
import { isProduction } from "@/server/auth/session";

/** Dev only: act as a fixture profile (or clear with null). 404 in production. */
export const POST = handle(async (req: Request) => {
  if (isProduction()) fail("not_found", "not found");
  const { profileId } = await readJson(req, z.object({ profileId: z.string().nullable() }));
  if (profileId && !(await (await getAuthContext()).profileService.get(profileId))) fail("not_found", "unknown profile");
  await setDevActorCookie(profileId);
  return Response.json({ ok: true });
});
