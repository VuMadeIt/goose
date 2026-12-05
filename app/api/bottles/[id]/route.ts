import { handleGet } from "@/server/bottles/http";
import { getBottleRuntime, notConfigured } from "@/server/bottles/runtime";

/** GET /api/bottles/:id: sender-only. */
export async function GET(req: Request, ctx: RouteContext<"/api/bottles/[id]">) {
  const rt = await getBottleRuntime();
  if (!rt) return notConfigured();
  const { id } = await ctx.params;
  return handleGet(req, id, rt);
}
