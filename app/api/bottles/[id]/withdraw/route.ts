import { handleWithdraw } from "@/server/bottles/http";
import { getBottleRuntime, notConfigured } from "@/server/bottles/runtime";

/** POST /api/bottles/:id/withdraw: sender-only; revokes future deliveries and first replies. */
export async function POST(req: Request, ctx: RouteContext<"/api/bottles/[id]/withdraw">) {
  const rt = await getBottleRuntime();
  if (!rt) return notConfigured();
  const { id } = await ctx.params;
  return handleWithdraw(req, id, rt);
}
