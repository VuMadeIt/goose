import { DISCOVERY_LIMITS } from "@/shared/contracts";

export interface LocalDiscoveryConfig {
  /** Strong matches needed to skip the swarm entirely. */
  sufficiencyThreshold: number;
  /** Minimum heuristic relevance for a strong match (it also needs evidence and a route). */
  strongRelevance: number;
  /** Below this a reachable person is not shown at all. */
  minRelevance: number;
  maxResults: number;
  /** Cached external evidence older than this is stale and ignored. */
  cacheTtlMs: number;
}

export const DEFAULT_LOCAL_CONFIG: LocalDiscoveryConfig = {
  sufficiencyThreshold: DISCOVERY_LIMITS.strongMatchThreshold,
  strongRelevance: 0.55,
  minRelevance: 0.15,
  maxResults: DISCOVERY_LIMITS.maxResults,
  cacheTtlMs: DISCOVERY_LIMITS.cacheTtlMs,
};
