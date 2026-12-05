import type { Actor, Id } from "@/shared/contracts";
import { FIXTURE_NOW } from "@/shared/fixtures/graph";
import { FixtureProvider } from "@/server/providers/fixture";
import { EXTENDED_FIXTURE_NETWORK } from "@/server/providers/fixture-network";
import { createSwarmFallback } from "@/server/discovery/swarm/fallback";
import { modelConfigFromEnv } from "@/server/discovery/swarm/model";
import { MemoryEventLog } from "./events";
import { fixtureDiscoveryGraph } from "./fixture-graph";
import type { DiscoveryGraph } from "./graph";
import { GooseDiscoveryService } from "./service";

export interface DiscoveryRuntime {
  service: GooseDiscoveryService;
  events: MemoryEventLog;
}

/** "shared": shared/fixtures graph. "extended": the sender links a labeled demo Instagram network. */
export const DISCOVERY_WORLDS = ["shared", "extended"] as const;
export type DiscoveryWorld = (typeof DISCOVERY_WORLDS)[number];

const g = globalThis as unknown as { __gooseDiscovery?: Map<DiscoveryWorld, DiscoveryRuntime> };

function build(world: DiscoveryWorld): { graph: DiscoveryGraph; provider: FixtureProvider } {
  if (world === "shared") return { graph: fixtureDiscoveryGraph(), provider: new FixtureProvider() };
  const graph = fixtureDiscoveryGraph({
    identities: { demo_sender: "ig_sender" },
    edges: [],
    externalProfiles: EXTENDED_FIXTURE_NETWORK.profiles.map((p) => ({ ...p, id: `instagram:${p.externalId}`, platform: "instagram", interestTags: [], fetchedAt: FIXTURE_NOW })),
  });
  return { graph, provider: new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, latencyMs: 120 }) };
}

/**
 * Process-wide discovery runtime. Until J1's profile/friendship repos and W2's tables land it
 * runs on the labeled shared fixture graph; swap the graph here at integration.
 */
export function getDiscoveryRuntime(world: DiscoveryWorld = "shared"): DiscoveryRuntime {
  g.__gooseDiscovery ??= new Map();
  const hit = g.__gooseDiscovery.get(world);
  if (hit) return hit;
  const events = new MemoryEventLog();
  const { graph, provider } = build(world);
  // Fixture graphs always use the labeled fixture provider, never live HikerAPI.
  const fallback = createSwarmFallback({ graph, provider, model: modelConfigFromEnv() });
  const rt = { service: new GooseDiscoveryService({ graph, events, fallback }), events };
  g.__gooseDiscovery.set(world, rt);
  return rt;
}

export const parseWorld = (req: Request): DiscoveryWorld => (new URL(req.url).searchParams.get("world") === "extended" ? "extended" : "shared");

/** The runtime that owns this run, if the actor is its sender. */
export function runtimeForRun(actor: Actor, runId: Id): DiscoveryRuntime | null {
  return DISCOVERY_WORLDS.map((w) => getDiscoveryRuntime(w)).find((rt) => rt.service.isAuthorized(actor, runId)) ?? null;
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
