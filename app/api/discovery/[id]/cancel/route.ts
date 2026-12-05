import { NextResponse } from "next/server";
import { devActor, getDiscoveryRuntime } from "@/server/discovery/local/runtime";


/** POST /api/discovery/[id]/cancel. Partial results are kept. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = devActor(req);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const { service } = getDiscoveryRuntime();
  if (!(await service.find(actor, id))) return NextResponse.json({ error: "not_found" }, { status: 404 });
  await service.cancel(actor, id);
  return NextResponse.json({ ok: true });
}
