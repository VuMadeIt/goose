import type { Actor } from "@/shared/contracts";
import { MemoryEventLog } from "./events";
import { fixtureDiscoveryGraph } from "./fixture-graph";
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
 * Process-wide discovery runtime. Until J1's profile/friendship repos and W2's tables land it
 * runs on the labeled shared fixture graph; swap the graph here at integration.
 */
export function getDiscoveryRuntime(): DiscoveryRuntime {
  if (g.__gooseDiscovery) return g.__gooseDiscovery;
  const events = new MemoryEventLog();
  const service = new GooseDiscoveryService({ graph: fixtureDiscoveryGraph(), events, fallback: createFallback() });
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
