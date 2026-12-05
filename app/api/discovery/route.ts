import { discoveryActor } from "@/server/discovery/local/actor";
import { NextResponse } from "next/server";
import { DiscoveryGoal } from "@/shared/contracts";
import { getDiscoveryRuntime, parseWorld } from "@/server/discovery/local/runtime";
import { DiscoveryBusyError } from "@/server/discovery/local/service";

/** POST /api/discovery → { runId }. Progress streams from /api/discovery/[id]/events. */
export async function POST(req: Request) {
  const actor = await discoveryActor(req);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = DiscoveryGoal.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_goal", issues: parsed.error.issues }, { status: 400 });
  try {
    const { runId } = await getDiscoveryRuntime(parseWorld(req)).service.search(actor, parsed.data);
    return NextResponse.json({ runId }, { status: 202 });
  } catch (e) {
    if (e instanceof DiscoveryBusyError) return NextResponse.json({ error: "busy", message: e.message }, { status: 429 });
    throw e;
  }
}
