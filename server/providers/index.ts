import { BudgetLedger } from "./budget";
import { MemoryCacheStore, ProviderCache, type CacheStore } from "./cache";
import { FixtureProvider } from "./fixture";
import { HikerApiProvider } from "./hikerapi";
import { BudgetedProvider } from "./service";
import type { SocialProvider } from "./types";

export { BudgetLedger, HARD_CAPS, resolveLimits } from "./budget";
export { BudgetedProvider } from "./service";
export { toContractProvider } from "./contract";
export { CaptApiProvider, captApiFromEnv, CAPTAPI_PLATFORMS } from "./captapi";

let sharedStore: CacheStore | null = null;
/** Process-wide 24h cache so runs reuse each other's lists (`provider_cache` stand-in). */
export const sharedCacheStore = () => (sharedStore ??= new MemoryCacheStore());

/**
 * HikerAPI when a key is configured, labeled fixtures when GOOSE_DISCOVERY_FIXTURES=1,
 * otherwise no provider (the run reports `provider_unavailable` instead of guessing).
 */
export function providerFromEnv(env: Record<string, string | undefined> = process.env): SocialProvider | null {
  if (env.HIKERAPI_ACCESS_KEY) return new HikerApiProvider({ accessKey: env.HIKERAPI_ACCESS_KEY });
  if (env.GOOSE_DISCOVERY_FIXTURES === "1") return new FixtureProvider();
  return null;
}

export function createProviderService(provider: SocialProvider, ledger: BudgetLedger, store: CacheStore = sharedCacheStore()) {
  return new BudgetedProvider(provider, ledger, new ProviderCache(store), { maxPagesPerList: 40, retries: 1 });
}
