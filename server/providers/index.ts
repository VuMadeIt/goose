import { BudgetLedger } from "./budget";
import { MemoryCacheStore, ProviderCache, type CacheStore } from "./cache";
import { FixtureProvider } from "./fixture";
import { HikerApiProvider } from "./hikerapi";
import { BudgetedProvider } from "./service";
import { RecordingProvider, SnapshotProvider } from "./snapshot";
import type { SocialProvider } from "./types";

export { BudgetLedger, HARD_CAPS, resolveLimits } from "./budget";
export { BudgetedProvider } from "./service";
export { toContractProvider } from "./contract";

let sharedStore: CacheStore | null = null;
/** Process-wide 24h cache so runs reuse each other's lists (`provider_cache` stand-in). */
export const sharedCacheStore = () => (sharedStore ??= new MemoryCacheStore());

/**
 * HikerAPI when a key is configured, labeled fixtures when GOOSE_DISCOVERY_FIXTURES=1,
 * otherwise no provider (the run reports `provider_unavailable` instead of guessing).
 */
export function providerFromEnv(env: Record<string, string | undefined> = process.env): SocialProvider | null {
  if (env.HIKERAPI_ACCESS_KEY) {
    const live = new HikerApiProvider({ accessKey: env.HIKERAPI_ACCESS_KEY });
    // Rehearsal: keep every live response as the demo-day cached copy.
    return env.GOOSE_PROVIDER_RECORD ? new RecordingProvider(live, env.GOOSE_PROVIDER_RECORD) : live;
  }
  // No key at all (e.g. it was revoked): research runs on the cached copy, disclosed per run.
  const snapshot = snapshotFromEnv(env);
  if (snapshot) return snapshot;
  if (env.GOOSE_DISCOVERY_FIXTURES === "1") return new FixtureProvider();
  return null;
}

/** `GOOSE_PROVIDER_SNAPSHOT`: the labeled cached copy used when live HikerAPI is unreachable. */
export function snapshotFromEnv(env: Record<string, string | undefined> = process.env): SnapshotProvider | null {
  if (!env.GOOSE_PROVIDER_SNAPSHOT) return null;
  try {
    return SnapshotProvider.fromFile(env.GOOSE_PROVIDER_SNAPSHOT);
  } catch (e) {
    console.warn("GOOSE_PROVIDER_SNAPSHOT not loaded", (e as Error).message);
    return null;
  }
}

export function createProviderService(provider: SocialProvider, ledger: BudgetLedger, store: CacheStore = sharedCacheStore(), snapshot: SnapshotProvider | null = null) {
  return new BudgetedProvider(provider, ledger, new ProviderCache(store), { maxPagesPerList: 40, retries: 1, snapshot: provider === snapshot ? null : snapshot });
}
