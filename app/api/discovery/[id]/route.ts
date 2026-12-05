import { NextResponse } from "next/server";
import { devActor, getDiscoveryRuntime } from "@/server/discovery/local/runtime";

export const dynamic = "force-dynamic";

/** GET /api/discovery/[id] → DiscoveryResult plus `routeLabels` for the sender's own view (sender only). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = devActor(req);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const { service } = getDiscoveryRuntime();
  if (!service.isAuthorized(actor, id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ...(await service.getResults(actor, id)), routeLabels: service.routeLabels(actor, id) });
}
