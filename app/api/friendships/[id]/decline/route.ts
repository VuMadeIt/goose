import { getAuthContext, handle, requireProfile } from "@/server/auth";

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/friendships/[id]/decline">) => {
  const actor = await requireProfile();
  const { id } = await ctx.params;
  await (await getAuthContext()).friendshipService.decline(actor, id);
  return Response.json({ ok: true });
});
