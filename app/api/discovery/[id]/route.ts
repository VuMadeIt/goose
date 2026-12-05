import { NextResponse } from "next/server";
import { devActor, runtimeForRun } from "@/server/discovery/local/runtime";

export const dynamic = "force-dynamic";

/** GET /api/discovery/[id] → DiscoveryResult plus `routeLabels` for the sender's own view (sender only). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = devActor(req);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const rt = runtimeForRun(actor, id);
  if (!rt) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { service } = rt;
  return NextResponse.json({ ...(await service.getResults(actor, id)), routeLabels: service.routeLabels(actor, id) });
}
