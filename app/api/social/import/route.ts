import { discoveryActor } from "@/server/discovery/local/actor";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

import { HikerApiProvider } from "@/server/providers/hikerapi";
import { IMPORT_LIMITS, importFromExport, importFromProvider, importManual, MemoryImportStore, SupabaseImportStore, type ImportStore } from "@/server/providers/import";
import { ProviderError } from "@/server/providers/types";

const Body = z.discriminatedUnion("source", [
  z.object({ source: z.literal("export"), handle: z.string().max(40), followers: z.unknown(), following: z.unknown() }),
  z.object({ source: z.literal("manual"), handle: z.string().max(40), usernames: z.array(z.string().max(40)).max(IMPORT_LIMITS.maxManual) }),
  z.object({ source: z.literal("instagram"), handle: z.string().max(40) }),
]);

const g = globalThis as unknown as { __gooseImports?: MemoryImportStore };

function importStore(): ImportStore {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (process.env.GOOSE_DISCOVERY_BACKEND === "supabase" && url && key) return new SupabaseImportStore(createClient(url, key, { auth: { persistSession: false } }));
  return (g.__gooseImports ??= new MemoryImportStore());
}

/**
 * POST /api/social/import: the sender's own permitted Instagram relationships (export, manual
 * list, or public lists via HikerAPI). Never asks for passwords or cookies.
 */
export async function POST(req: Request) {
  const actor = await discoveryActor(req);
  if (!actor || actor.kind !== "profile") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_import", issues: parsed.error.issues }, { status: 400 });
  const body = parsed.data;
  try {
    let result;
    if (body.source === "export") result = importFromExport(body.handle, body.followers, body.following);
    else if (body.source === "manual") result = importManual(body.handle, body.usernames);
    else {
      const key = process.env.HIKERAPI_ACCESS_KEY;
      if (!key) return NextResponse.json({ error: "provider_unavailable", message: "Instagram import is not configured. Upload an export instead." }, { status: 503 });
      result = await importFromProvider(new HikerApiProvider({ accessKey: key }), body.handle);
    }
    const store = importStore();
    await store.save(actor.profileId, result);
    const limitations = store.persistent ? result.limitations : [...result.limitations, "Saved for this server session only; discovery reads imports once Supabase is configured."];
    return NextResponse.json({ handle: result.self.username, firstDegree: result.firstDegree.length, complete: result.complete, requests: result.requests, persisted: store.persistent, limitations });
  } catch (e) {
    if (e instanceof ProviderError) {
      const status = e.kind === "invalid_response" ? 400 : e.kind === "private" || e.kind === "not_found" ? 422 : 502;
      return NextResponse.json({ error: e.kind, message: e.message }, { status });
    }
    return NextResponse.json({ error: "import_failed" }, { status: 500 });
  }
}
