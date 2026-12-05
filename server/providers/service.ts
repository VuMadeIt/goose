import { BudgetLedger, isReservation, type BudgetCounter } from "./budget";
import { cacheKey, ProviderCache } from "./cache";
import { ProviderError, type ProviderPage, type ProviderPost, type ProviderProfile, type SocialProvider } from "./types";

export class BudgetDenied extends Error {
  constructor(readonly limit: BudgetCounter | "deadline") {
    super(`Budget denied: ${limit}`);
    this.name = "BudgetDenied";
  }
}

export interface MutualsResult {
  accountId: string;
  ids: string[];
  /** Short profiles seen in the lists (no bios; bios need enrichment). */
  profiles: ProviderProfile[];
  complete: boolean;
  pagesFetched: number;
  limitation: "private_network" | "partial_network" | "provider_failed" | "budget_exhausted" | null;
}

export interface ProviderServiceOptions {
  /** Upper bound on pages per list per account; keeps one big account from draining the run. */
  maxPagesPerList?: number;
  /** One retry on rate limit / unavailable, then give up. Retries also reserve budget. */
  retries?: number;
}

/**
 * Budgeted, cached view over a SocialProvider for one discovery run. Every real call reserves
 * a ledger row first; cache hits are free and logged.
 */
export class BudgetedProvider {
  constructor(
    readonly provider: SocialProvider,
    readonly ledger: BudgetLedger,
    private readonly cache: ProviderCache,
    private readonly opts: ProviderServiceOptions = {},
  ) {}

  get isFixture() {
    return this.provider.isFixture;
  }

  resolveProfile(handle: string, workerId: string | null = null) {
    const h = handle.replace(/^@/, "").toLowerCase();
    return this.call(cacheKey("instagram", h, "resolve"), "resolve", workerId, null, () => this.provider.resolveProfile(h));
  }

  getProfile(id: string, opts: { workerId?: string | null; counter: "firstDegreeBios" | "secondDegreeBios" }) {
    return this.call(cacheKey("instagram", id, "profile"), "profile", opts.workerId ?? null, opts.counter, () =>
      this.provider.getProfile(id),
    );
  }

  getRecentPosts(id: string, workerId: string | null = null): Promise<ProviderPost[]> {
    return this.call(cacheKey("instagram", id, "posts"), "posts", workerId, "mediaPages", async () => {
      const page = await this.provider.getRecentPostsPage(id, null);
      return page.items.slice(0, 5);
    });
  }

  /**
   * One page of accounts a shortlisted candidate follows: weak interest evidence only. Never a
   * source of new candidates or hops. Capped run-wide by `interestSignalPages`.
   */
  getFollowingSample(id: string, workerId: string | null = null): Promise<ProviderProfile[]> {
    return this.call(cacheKey("instagram", id, "following_sample"), "following_sample", workerId, "interestSignalPages", async () => {
      const page = await this.provider.getFollowingPage(id, null);
      return page.items.slice(0, 50);
    });
  }

  /** followers ∩ following for one account, paginated within budget. */
  async getMutuals(accountId: string, workerId: string | null = null): Promise<MutualsResult> {
    const cached = await this.cache.getFresh<MutualsResult>(cacheKey("instagram", accountId, "mutuals"));
    if (cached) {
      this.ledger.recordCacheHit("mutuals", workerId);
      return cached;
    }
    const followers = await this.collect("followers", accountId, workerId);
    if (followers.limitation === "private_network" || followers.limitation === "provider_failed") {
      return { accountId, ids: [], profiles: [], complete: false, pagesFetched: followers.pages, limitation: followers.limitation };
    }
    const following = await this.collect("following", accountId, workerId);
    const followingIds = new Set(following.items.map((p) => p.externalId));
    const profiles = dedupe(followers.items.filter((p) => followingIds.has(p.externalId)));
    const complete = followers.complete && following.complete;
    const result: MutualsResult = {
      accountId,
      ids: profiles.map((p) => p.externalId),
      profiles,
      complete,
      pagesFetched: followers.pages + following.pages,
      limitation: followers.limitation ?? following.limitation ?? (complete ? null : "partial_network"),
    };
    // Only cache complete lists; partial ones would hide coverage gaps on the next run.
    if (complete) await this.cache.put(cacheKey("instagram", accountId, "mutuals"), result);
    return result;
  }

  private async collect(kind: "followers" | "following", id: string, workerId: string | null) {
    const items: ProviderProfile[] = [];
    let cursor: string | null = null;
    let pages = 0;
    let complete = true;
    let limitation: MutualsResult["limitation"] = null;
    const maxPages = this.opts.maxPagesPerList ?? 40;
    do {
      if (pages >= maxPages) {
        complete = false;
        limitation = "partial_network";
        break;
      }
      try {
        const page: ProviderPage<ProviderProfile> = await this.call(
          cacheKey("instagram", id, kind, cursor),
          kind,
          workerId,
          null,
          () => (kind === "followers" ? this.provider.getFollowersPage(id, cursor) : this.provider.getFollowingPage(id, cursor)),
          // Truncated pages are not cached, so a later run can get the full list.
          (p) => p.complete,
        );
        pages++;
        items.push(...page.items);
        complete &&= page.complete;
        cursor = page.nextCursor;
      } catch (e) {
        complete = false;
        if (e instanceof BudgetDenied) limitation = "budget_exhausted";
        else if (e instanceof ProviderError && e.kind === "private") limitation = "private_network";
        else limitation = pages > 0 ? "partial_network" : "provider_failed";
        break;
      }
    } while (cursor);
    if (!complete && !limitation) limitation = "partial_network";
    return { items, pages, complete, limitation };
  }

  private async call<T>(
    key: string,
    endpoint: string,
    workerId: string | null,
    counter: BudgetCounter | null,
    fn: () => Promise<T>,
    shouldStore?: (v: T) => boolean,
  ): Promise<T> {
    return this.cache.getOrFetch(
      key,
      async () => {
        const attempts = 1 + (this.opts.retries ?? 1);
        let last: unknown;
        for (let i = 0; i < attempts; i++) {
          // Only the first attempt consumes an enrichment unit; retries still cost a request.
          const r = this.ledger.reserve({ endpoint, workerId, counter: i === 0 ? counter : null });
          if (!isReservation(r)) throw new BudgetDenied(r.denied);
          try {
            const value = await fn();
            this.ledger.complete(r, { statusCode: 200, billable: true });
            return value;
          } catch (e) {
            const pe = e instanceof ProviderError ? e : null;
            this.ledger.complete(r, { statusCode: pe?.statusCode ?? null, billable: pe?.billable ?? false });
            last = e;
            if (!pe || !(pe.kind === "rate_limited" || pe.kind === "unavailable")) break;
          }
        }
        throw last;
      },
      () => this.ledger.recordCacheHit(endpoint, workerId),
      shouldStore,
    );
  }
}

function dedupe(ps: ProviderProfile[]): ProviderProfile[] {
  const seen = new Map<string, ProviderProfile>();
  for (const p of ps) if (!seen.has(p.externalId)) seen.set(p.externalId, p);
  return [...seen.values()];
}
