import type { LedgerEntry } from "@/server/providers/budget";
import type { LinkedPage } from "./link";
import type { DiscoveryFallback } from "@/server/discovery/local/service";
import type { DiscoveryGraph } from "@/server/discovery/local/graph";
import { createProviderService, sharedCacheStore } from "@/server/providers";
import { BudgetLedger, resolveLimits, type BudgetLimits } from "@/server/providers/budget";
import type { CacheStore } from "@/server/providers/cache";
import type { SocialProvider } from "@/server/providers/types";
import { MeteredModelClient, type ModelConfig } from "./model";
import { runSwarm, type Emit } from "./orchestrator";

export interface SwarmFallbackDeps {
  graph: DiscoveryGraph;
  /** HikerAPI or the labeled fixture provider; null means research is unavailable. */
  provider: SocialProvider | null;
  model: ModelConfig | null;
  limits?: Partial<BudgetLimits>;
  cacheStore?: CacheStore;
  now?: () => Date;
  /** SSRF-guarded page reader for `research_link`; omit to keep it off. */
  fetchLink?: ((url: string) => Promise<LinkedPage>) | null;
  /** Add "Fixture data: not real people." when the provider is the fixture one. Default true; false on the hosted demo network. */
  labelFixture?: boolean;
  /** Persists the run's provider ledger (`provider_requests`). Failures never fail the run. */
  recordLedger?: (runId: string, entries: readonly LedgerEntry[]) => Promise<void>;
}

/** The research swarm as the local service's fallback: fills only the shortfall. */
export function createSwarmFallback(deps: SwarmFallbackDeps): DiscoveryFallback {
  return async (input) => {
    if (!deps.provider) {
      return { candidates: [], limitations: ["Research is unavailable right now; showing friends-of-friends only."], providerRequests: 0, modelCalls: 0, workers: 0, partial: true };
    }
    const ledger = new BudgetLedger(resolveLimits(deps.limits));
    const metered = deps.model ? new MeteredModelClient(deps.model.client) : null;
    const providers = createProviderService(deps.provider, ledger, deps.cacheStore ?? sharedCacheStore());
    const emit: Emit = (type, payload) => input.emit({ type, payload, runId: input.runId, scope: [input.senderId] } as Parameters<typeof input.emit>[0]);
    const out = await runSwarm({
      senderId: input.senderId,
      audience: input.audience,
      shortfall: input.shortfall,
      local: input.local,
      graph: deps.graph,
      providers,
      model: deps.model && metered ? { ...deps.model, client: metered } : null,
      emit,
      signal: input.signal,
      now: deps.now ?? (() => new Date()),
      fetchLink: deps.fetchLink ?? null,
    }).finally(async () => {
      // Nothing about people who didn't match outlives the search (the results keep the matches).
      await providers.forgetRun();
      await deps.recordLedger?.(input.runId, ledger.snapshot()).catch((e) => console.warn("provider ledger not saved", e));
    });
    const limitations = out.limitations.map((l) => l.message);
    if (deps.provider.isFixture && deps.labelFixture !== false) limitations.push("Fixture data: not real people.");
    return {
      candidates: out.candidates,
      limitations,
      providerRequests: ledger.usage().providerRequests,
      modelCalls: metered?.calls ?? 0,
      workers: out.workersLaunched,
      partial: out.partial,
      routeLabels: out.routeLabels,
    };
  };
}
