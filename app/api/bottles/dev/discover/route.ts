import { DiscoveryGoal } from "@/shared/contracts";
import { errorResponse } from "@/server/bottles/http";
import { getBottleRuntime } from "@/server/bottles/runtime";

/**
 * DEV ONLY stand-in for L1's POST /api/discovery: runs the labeled fixture DiscoveryService for
 * the signed-in sender and returns the finished result. 404 in production.
 */
export async function POST(req: Request) {
  const rt = process.env.NODE_ENV === "production" ? null : await getBottleRuntime();
  if (!rt) return Response.json({ error: "not_found", message: "not found" }, { status: 404 });
  try {
    const actor = await rt.resolveActor(req);
    if (!actor) return Response.json({ error: "unauthorized", message: "sign in to continue" }, { status: 401 });
    const goal = DiscoveryGoal.parse(await req.json());
    const { runId } = await rt.discovery.search(actor, goal);
    return Response.json(await rt.discovery.getResults(actor, runId));
  } catch (e) {
    return errorResponse(e);
  }
}
