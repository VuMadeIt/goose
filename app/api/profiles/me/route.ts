import { getAuthContext, handle, readJson, requireProfile } from "@/server/auth";
import { ProfilePatch } from "@/server/profiles/schemas";

export const GET = handle(async () => {
  const actor = await requireProfile();
  return Response.json({ profile: await (await getAuthContext()).profileService.getMine(actor) });
});

export const PATCH = handle(async (req: Request) => {
  const actor = await requireProfile();
  const patch = await readJson(req, ProfilePatch);
  return Response.json({ profile: await (await getAuthContext()).profileService.updateMine(actor, patch) });
});
