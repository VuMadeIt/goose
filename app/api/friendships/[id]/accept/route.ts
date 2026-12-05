import { getAuthContext, handle, requireProfile } from "@/server/auth";

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/friendships/[id]/accept">) => {
  const actor = await requireProfile();
  const { id } = await ctx.params;
  const f = await (await getAuthContext()).friendshipService.accept(actor, id);
  return Response.json({ friendshipId: f.id, status: f.status });
});
