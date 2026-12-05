import { EXTENDED_FIXTURE_NETWORK } from "./fixture-network";
import { describe, expect, it } from "vitest";
import { BudgetLedger, HARD_CAPS, isReservation, resolveLimits } from "./budget";
import { MemoryCacheStore, ProviderCache } from "./cache";
import { FixtureProvider } from "./fixture";
import { HikerApiProvider } from "./hikerapi";
import { BudgetDenied, BudgetedProvider } from "./service";
import { RecordingProvider, SnapshotProvider } from "./snapshot";
import { ProviderError } from "./types";

const svc = (provider = new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK }), limits = resolveLimits(), store = new MemoryCacheStore()) =>
  new BudgetedProvider(provider, new BudgetLedger(limits), new ProviderCache(store));

describe("budget", () => {
  it("never raises hard caps", () => {
    const l = resolveLimits({ providerRequests: 9999, intermediaries: 10, mediaPages: 10 });
    expect(l.providerRequests).toBe(HARD_CAPS.providerRequests);
    expect(l.intermediaries).toBe(3);
    expect(l.mediaPages).toBe(10);
  });

  it("reserves atomically under concurrent pressure", async () => {
    const ledger = new BudgetLedger(resolveLimits({ providerRequests: 5 }));
    const results = await Promise.all(Array.from({ length: 20 }, async () => ledger.reserve({ endpoint: "x" })));
    expect(results.filter(isReservation)).toHaveLength(5);
    expect(ledger.usage().providerRequests).toBe(5);
  });

  it("splits enrichment quotas across workers", () => {
    const ledger = new BudgetLedger(resolveLimits({ secondDegreeBios: 7 }));
    ledger.allocate(["w0", "w1", "w2"], "secondDegreeBios");
    const take = (w: string) => Array.from({ length: 10 }, () => ledger.reserve({ endpoint: "p", workerId: w, counter: "secondDegreeBios" })).filter(isReservation).length;
    expect([take("w0"), take("w1"), take("w2")]).toEqual([3, 2, 2]);
  });

  it("denies after the deadline", () => {
    let t = 0;
    const ledger = new BudgetLedger(resolveLimits({ deadlineMs: 100 }), () => t);
    t = 100;
    expect(ledger.reserve({ endpoint: "x" })).toEqual({ denied: "deadline" });
  });
});

describe("BudgetedProvider", () => {
  it("intersects followers and following across pages", async () => {
    const s = svc();
    const m = await s.getMutuals("ig_cleo");
    expect(m.ids.sort()).toEqual(["ig_avery", "ig_sender", "ig_t4", "ig_t5", "ig_t6"]);
    expect(m.complete).toBe(true);
    expect(m.pagesFetched).toBe(6);
    expect(s.ledger.usage().providerRequests).toBe(6);
  });

  it("reuses cache on the next run and shares in-flight requests", async () => {
    const store = new MemoryCacheStore();
    const provider = new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK });
    const a = svc(provider, resolveLimits(), store);
    await Promise.all([a.getMutuals("ig_eli"), a.getProfile("ig_t7", { counter: "secondDegreeBios" }), a.getProfile("ig_t7", { counter: "secondDegreeBios" })]);
    const callsAfterFirst = provider.calls.length;
    const b = svc(provider, resolveLimits(), store);
    await b.getMutuals("ig_eli");
    expect(provider.calls.length).toBe(callsAfterFirst);
    expect(b.ledger.usage()).toMatchObject({ providerRequests: 0, cacheHits: 1 });
    expect(provider.calls.filter((c) => c === "profile:ig_t7")).toHaveLength(1);
  });

  it("reports private and failed networks without throwing", async () => {
    const priv = await svc(new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, privateIds: ["ig_dev"] })).getMutuals("ig_dev");
    expect(priv).toMatchObject({ ids: [], limitation: "private_network", complete: false });
    const down = await svc(new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, down: true })).getMutuals("ig_dev");
    expect(down.limitation).toBe("provider_failed");
  });

  it("marks partial lists and does not cache them", async () => {
    const store = new MemoryCacheStore();
    const m = await svc(new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, partialIds: ["ig_eli"] }), resolveLimits(), store).getMutuals("ig_eli");
    expect(m).toMatchObject({ complete: false, limitation: "partial_network" });
    const again = svc(new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK }), resolveLimits(), store);
    await again.getMutuals("ig_eli");
    expect(again.ledger.usage().providerRequests).toBeGreaterThan(0);
  });

  it("stops at the request ceiling and labels it", async () => {
    const m = await svc(new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK }), resolveLimits({ providerRequests: 2 })).getMutuals("ig_cleo");
    expect(m.limitation).toBe("budget_exhausted");
    await expect(svc(new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK }), resolveLimits({ secondDegreeBios: 0 })).getProfile("ig_t4", { counter: "secondDegreeBios" })).rejects.toBeInstanceOf(BudgetDenied);
  });

  it("counts retries against the request budget", async () => {
    const s = svc(new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, failingIds: ["ig_t4"] }));
    await expect(s.getProfile("ig_t4", { counter: "secondDegreeBios" })).rejects.toBeInstanceOf(ProviderError);
    expect(s.ledger.usage().providerRequests).toBe(2);
  });
});

describe("HikerApiProvider", () => {
  const fake = (routes: Record<string, unknown>, status = 200) =>
    (async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = new URL(String(input));
      expect((init?.headers as Record<string, string>)["x-access-key"]).toBe("k");
      const body = routes[url.pathname];
      return new Response(JSON.stringify(body ?? {}), { status: body ? status : 404 });
    }) as typeof fetch;

  it("normalizes users, pages and captions", async () => {
    const p = new HikerApiProvider({
      accessKey: "k",
      fetchImpl: fake({
        "/v1/user/by/username": { pk: 42, username: "cleo", full_name: "Cleo", biography: "game jams", is_private: false },
        "/g2/user/followers": { response: { users: [{ pk: "1", username: "a" }, { bad: true }], should_limit_list_of_followers: true }, next_page_id: "c2" },
        "/g2/user/medias": { response: { items: [{ id: "m1", caption: { text: " hi " }, taken_at: 1764547200 }] }, next_page_id: null },
      }),
    });
    expect(await p.resolveProfile("@Cleo")).toMatchObject({ externalId: "42", bio: "game jams", isPrivate: false });
    const page = await p.getFollowersPage("42", null);
    expect(page).toMatchObject({ nextCursor: "c2", complete: false });
    expect(page.items).toHaveLength(1);
    const posts = await p.getRecentPostsPage("42", null);
    expect(posts.items[0]).toMatchObject({ id: "m1", caption: "hi" });
  });

  it("maps HTTP errors to provider errors", async () => {
    const p = new HikerApiProvider({ accessKey: "k", fetchImpl: fake({ "/v1/user/by/id": {} }, 429) });
    await expect(p.getProfile("1")).rejects.toMatchObject({ kind: "rate_limited" });
    await expect(p.resolveProfile("bad handle!")).rejects.toMatchObject({ kind: "not_found" });
    expect(() => new HikerApiProvider({ accessKey: "" })).toThrow(ProviderError);
  });
});

describe("forgetting a run", () => {
  it("deletes everything the run fetched once the search ends, and caches nothing after", async () => {
    const store = new MemoryCacheStore();
    const p = svc(undefined, undefined, store);
    const mutuals = await p.getMutuals("ig_eli");
    await p.getProfile(mutuals.ids[0]!, { counter: "firstDegreeBios" });
    expect(store.size).toBeGreaterThan(0);
    await p.forgetRun();
    expect(store.size).toBe(0);
    // a late reply after the run closed is still returned, but not stored
    await p.getProfile(mutuals.ids[1]!, { counter: "firstDegreeBios" });
    expect(store.size).toBe(0);
  });
});

describe("demo-day cached copy", () => {
  const record = async () => {
    const rec = new RecordingProvider(new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK }), null, () => new Date("2026-12-05T20:00:00Z"));
    const live = await new BudgetedProvider(rec, new BudgetLedger(resolveLimits()), new ProviderCache(new MemoryCacheStore())).getMutuals("ig_eli");
    return { live, snapshot: new SnapshotProvider(rec.toSnapshot()) };
  };

  it("replays a recorded run exactly", async () => {
    const { live, snapshot } = await record();
    const replay = await svc(snapshot as never).getMutuals("ig_eli");
    expect(replay.ids).toEqual(live.ids);
    expect(replay.complete).toBe(true);
  });

  it("is used only when live research is down, labeled, never cached, and stops retrying live", async () => {
    const { live, snapshot } = await record();
    const down = new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, down: true });
    const store = new MemoryCacheStore();
    const p = new BudgetedProvider(down, new BudgetLedger(resolveLimits()), new ProviderCache(store), { retries: 1, snapshot });
    expect(p.cachedCopyFrom).toBeNull();
    const m = await p.getMutuals("ig_eli");
    expect(m.ids).toEqual(live.ids);
    expect(p.cachedCopyFrom).toBe("2026-12-05T20:00:00.000Z");
    expect(store.size).toBe(0);
    // one live attempt plus its retry, then the rest of the run goes straight to the copy
    expect(down.calls.length).toBe(2);
  });

  it("does not hide per-account answers like a private list", async () => {
    const { snapshot } = await record();
    const priv = new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, privateIds: ["ig_eli"] });
    const p = new BudgetedProvider(priv, new BudgetLedger(resolveLimits()), new ProviderCache(new MemoryCacheStore()), { snapshot });
    expect((await p.getMutuals("ig_eli")).limitation).toBe("private_network");
    expect(p.cachedCopyFrom).toBeNull();
  });

  it("says nothing when the copy lacks the data", async () => {
    const down = new FixtureProvider({ network: EXTENDED_FIXTURE_NETWORK, down: true });
    const empty = new SnapshotProvider({ version: 1, capturedAt: "2026-12-05T20:00:00Z", responses: {} });
    const p = new BudgetedProvider(down, new BudgetLedger(resolveLimits()), new ProviderCache(new MemoryCacheStore()), { snapshot: empty });
    expect((await p.getMutuals("ig_eli")).limitation).toBe("provider_failed");
    expect(p.cachedCopyFrom).toBeNull();
  });
});
