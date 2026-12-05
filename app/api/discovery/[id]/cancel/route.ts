import { NextResponse } from "next/server";
import { devActor, runtimeForRun } from "@/server/discovery/local/runtime";

export const dynamic = "force-dynamic";

/** POST /api/discovery/[id]/cancel. Partial results are kept. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = devActor(req);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const rt = runtimeForRun(actor, id);
  if (!rt) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { service } = rt;
  await service.cancel(actor, id);
  return NextResponse.json({ ok: true });
}
