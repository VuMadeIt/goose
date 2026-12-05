import { createClient } from "@supabase/supabase-js";
import type { AuthContext } from "@/server/auth/context";
import type { Actor, Id } from "@/shared/contracts";
import { FIXTURE_NOW } from "@/shared/fixtures/graph";
import { providerFromEnv } from "@/server/providers";
import type { CacheStore } from "@/server/providers/cache";
import { FixtureProvider } from "@/server/providers/fixture";
import { EXTENDED_FIXTURE_NETWORK } from "@/server/providers/fixture-network";
import { SupabaseCacheStore } from "@/server/providers/supabase-cache";
import type { SocialProvider } from "@/server/providers/types";
import { createSwarmFallback } from "@/server/discovery/swarm/fallback";
import { fetchLinkedPage } from "@/server/discovery/swarm/link";
import { modelConfigFromEnv } from "@/server/discovery/swarm/model";
import { MemoryEventLog, type NewDiscoveryEvent } from "./events";
import { fixtureDiscoveryGraph } from "./fixture-graph";
import { j1DiscoveryGraph } from "./j1-graph";
import type { DiscoveryGraph } from "./graph";
import { SupabaseRunStore, type DiscoveryRunStore } from "./run-store";
import { GooseDiscoveryService } from "./service";
import { supabaseDiscoveryGraph } from "./supabase-graph";

export interface DiscoveryRuntime {
  service: GooseDiscoveryService;
  events: MemoryEventLog;
}

/** "shared": shared/fixtures graph. "extended": the sender links a labeled demo Instagram network. */
export const DISCOVERY_WORLDS = ["shared", "extended"] as const;
export type DiscoveryWorld = (typeof DISCOVERY_WORLDS)[number];

const g = globalThis as unknown as { __gooseDiscovery?: Map<DiscoveryWorld, DiscoveryRuntime> };

interface Backing {
  graph: DiscoveryGraph;
  provider: SocialProvider | null;
  store?: DiscoveryRunStore;
  cacheStore?: CacheStore;
}

/**
 * Goose tables whenever the service-role env is set (J1's storage mode). Research
 * then uses live HikerAPI when `HIKERAPI_ACCESS_KEY` is set and is otherwise reported unavailable;
 * it never mixes the fixture network into real data. Outside production `is_fixture` rows are read
 * too, so `pnpm db:seed:fixtures` works.
 */
function supabaseBacking(): Backing | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // Same storage mode as J1/J2/W2: Postgres whenever the service-role env is set (GOOSE_STORAGE=memory opts out in dev).
  if (process.env.GOOSE_STORAGE === "memory" || !url || !key) return null;
  const db = createClient(url, key, { auth: { persistSession: false } });
  return {
    graph: supabaseDiscoveryGraph(db, { includeFixtures: process.env.NODE_ENV !== "production" }),
    provider: providerFromEnv(),
    store: new SupabaseRunStore(db),
    cacheStore: new SupabaseCacheStore(db),
  };
}

function build(world: DiscoveryWorld): Backing {
  if (world === "shared") {
    // Without Supabase, read J1's live profile/friendship/block repos (seeded with the labeled fixtures in dev).
    const j1 = async () => (await (await import("@/server/auth/context")).getAuthContext()).repos;
    return supabaseBacking() ?? { graph: j1DiscoveryGraph(j1, fixtureDiscoveryGraph()), provider: new FixtureProvider() };
  }
  const graph = fixtureDiscoveryGraph({
    identities: { demo_sender: "ig_sender" },
    edges: [],
    externalProfiles: EXTENDED_FIXTURE_NETWORK.profiles.map((p) => ({ ...p, id: `instagram:${p.externalId}`, platform: "instagram", interestTags: [], fetchedAt: FIXTURE_NOW })),
  });
  return { graph, provider: new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, latencyMs: 120 }) };
}

/**
 * The run log, plus a copy of each event on J1's scoped bus so the world scene (and other
 * instances, via J1's Realtime relay) see real research progress. The copy gets its own id/seq.
 */
type J1Auth = Pick<AuthContext, "repos" | "bus">;
const processAuth = async (): Promise<J1Auth> => (await import("@/server/auth/context")).getAuthContext();

class SharedBusEventLog extends MemoryEventLog {
  constructor(private readonly auth: () => Promise<J1Auth>) {
    super();
  }
  override publish(event: NewDiscoveryEvent) {
    const full = super.publish(event);
    void this.auth()
      .then((ctx) => ctx.bus.publish(event))
      .catch(() => {});
    return full;
  }
}

function assemble({ graph, provider, store, cacheStore }: Backing, events: MemoryEventLog): DiscoveryRuntime {
  // research_link is opt-in (see server/discovery/swarm/link.ts for the residual SSRF risk).
  const fetchLink = process.env.GOOSE_RESEARCH_LINKS === "1" ? (url: string) => fetchLinkedPage(url) : null;
  const fallback = createSwarmFallback({ graph, provider, cacheStore, model: modelConfigFromEnv(), fetchLink, recordLedger: store ? (id, entries) => store.recordProviderRequests(id, entries) : undefined });
  return { service: new GooseDiscoveryService({ graph, events, fallback, store }), events };
}

const perAuth = new WeakMap<J1Auth, DiscoveryRuntime>();

/**
 * The "shared" runtime bound to a J1 auth context (the bottle runtime's). The process context
 * gets the process-wide runtime, so runs from /api/discovery can be released as bottles.
 */
export async function discoveryForAuth(auth: J1Auth): Promise<DiscoveryRuntime> {
  if (auth === (await processAuth())) return getDiscoveryRuntime("shared");
  let rt = perAuth.get(auth);
  if (!rt) {
    const backing = supabaseBacking() ?? { graph: j1DiscoveryGraph(async () => auth.repos, fixtureDiscoveryGraph()), provider: new FixtureProvider() };
    rt = assemble(backing, new SharedBusEventLog(async () => auth));
    perAuth.set(auth, rt);
  }
  return rt;
}

/**
 * Process-wide discovery runtime per world. "shared" runs on the labeled fixture graph with
 * in-memory runs, or on the Goose tables when the Supabase backing is configured.
 */
export function getDiscoveryRuntime(world: DiscoveryWorld = "shared"): DiscoveryRuntime {
  g.__gooseDiscovery ??= new Map();
  const hit = g.__gooseDiscovery.get(world);
  if (hit) return hit;
  const events = world === "shared" ? new SharedBusEventLog(processAuth) : new MemoryEventLog();
  const rt = assemble(build(world), events);
  g.__gooseDiscovery.set(world, rt);
  return rt;
}

export const parseWorld = (req: Request): DiscoveryWorld => (new URL(req.url).searchParams.get("world") === "extended" ? "extended" : "shared");

/** The runtime that owns this run, if the actor is its sender (live in this process or stored). */
export async function runtimeForRun(actor: Actor, runId: Id): Promise<DiscoveryRuntime | null> {
  for (const w of DISCOVERY_WORLDS) {
    const rt = getDiscoveryRuntime(w);
    if (await rt.service.find(actor, runId)) return rt;
  }
  return null;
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
