import { discoveryActor } from "@/server/discovery/local/actor";
import { NextResponse } from "next/server";
import { runtimeForRun } from "@/server/discovery/local/runtime";

/** POST /api/discovery/[id]/cancel. Partial results are kept. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await discoveryActor(req);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const rt = await runtimeForRun(actor, id);
  if (!rt) return NextResponse.json({ error: "not_found" }, { status: 404 });
  await rt.service.cancel(actor, id);
  return NextResponse.json({ ok: true });
}
