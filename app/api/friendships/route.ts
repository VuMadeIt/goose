import { getAuthContext, handle, requireProfile } from "@/server/auth";

/** My friends plus incoming and outgoing requests. */
export const GET = handle(async () => {
  const actor = await requireProfile();
  return Response.json(await (await getAuthContext()).friendshipService.list(actor));
});
