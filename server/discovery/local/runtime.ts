import type { Actor } from "@/shared/contracts";
import { createClient } from "@supabase/supabase-js";
import { MemoryEventLog } from "./events";
import { fixtureDiscoveryGraph } from "./fixture-graph";
import { SupabaseRunStore } from "./run-store";
import { supabaseDiscoveryGraph } from "./supabase-graph";
import { GooseDiscoveryService, type DiscoveryFallback } from "./service";

export interface DiscoveryRuntime {
  service: GooseDiscoveryService;
  events: MemoryEventLog;
}

const g = globalThis as unknown as { __gooseDiscovery?: DiscoveryRuntime };

/** The research swarm (L2). Null until it is wired; local discovery then reports the gap honestly. */
function createFallback(): DiscoveryFallback | null {
  return null;
}

/**
 * Server-side Supabase backing, opt-in with `GOOSE_DISCOVERY_BACKEND=supabase` plus the service
 * role env. Outside production it also reads `is_fixture` rows so `pnpm db:seed:fixtures` works.
 */
function supabaseBacking() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (process.env.GOOSE_DISCOVERY_BACKEND !== "supabase" || !url || !key) return null;
  const db = createClient(url, key, { auth: { persistSession: false } });
  return { graph: supabaseDiscoveryGraph(db, { includeFixtures: process.env.NODE_ENV !== "production" }), store: new SupabaseRunStore(db) };
}

/**
 * Process-wide discovery runtime: the labeled shared fixture graph with in-memory runs by default,
 * or the Goose tables when the Supabase backing is configured.
 */
export function getDiscoveryRuntime(): DiscoveryRuntime {
  if (g.__gooseDiscovery) return g.__gooseDiscovery;
  const events = new MemoryEventLog();
  const backing = supabaseBacking();
  const service = new GooseDiscoveryService({ graph: backing?.graph ?? fixtureDiscoveryGraph(), store: backing?.store ?? null, events, fallback: createFallback() });
  return (g.__gooseDiscovery = { service, events });
}

/**
 * Dev-only actor until J1's auth/session helper lands. Production refuses every request, so this
 * can never become an auth bypass.
 */
export function devActor(req: Request): Actor | null {
  if (process.env.NODE_ENV === "production") return null;
  const id = req.headers.get("x-goose-dev-user") ?? new URL(req.url).searchParams.get("as") ?? "demo_sender";
  return { kind: "profile", profileId: id };
}
