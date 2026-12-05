import { discoveryActor } from "@/server/discovery/local/actor";
import { NextResponse } from "next/server";
import { runtimeForRun } from "@/server/discovery/local/runtime";

/** GET /api/discovery/[id] → DiscoveryResult plus `routeLabels` for the sender's own view (sender only). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await discoveryActor(req);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const found = await (await runtimeForRun(actor, id))?.service.find(actor, id);
  if (!found) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ...found.result, routeLabels: found.routeLabels });
}
