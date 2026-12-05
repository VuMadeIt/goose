import { getAuthContext, handle, requireProfile } from "@/server/auth";

/** Creates my single-use personal invite code (shown once). */
export const POST = handle(async () => {
  const actor = await requireProfile();
  return Response.json(await (await getAuthContext()).friendshipService.createInvite(actor), { status: 201 });
});
