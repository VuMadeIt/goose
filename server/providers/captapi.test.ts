import { describe, expect, it } from "vitest";
import { CaptApiProvider, captApiFromEnv, type CaptApiUsage } from "./captapi";
import { toContractProvider } from "./contract";
import { ProviderError, type Platform } from "./types";

type Route = { status?: number; body: unknown; headers?: Record<string, string> };

/** Fake CaptAPI: answers by path and records every request URL. */
function fake(routes: Record<string, Route>) {
  const calls: URL[] = [];
  const fetchImpl = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url);
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer k");
    const r = routes[url.pathname];
    if (!r) return new Response(JSON.stringify({ success: false, error: { code: "not_found" } }), { status: 404 });
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: r.headers });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const ok = (data: unknown, headers?: Record<string, string>): Route => ({ body: { success: true, data }, headers });
const provider = (platform: Platform, routes: Record<string, Route>, extra: { onUsage?: (u: CaptApiUsage) => void; useCache?: boolean } = {}) => {
  const f = fake(routes);
  return { p: new CaptApiProvider({ apiKey: "k", platform, fetchImpl: f.fetchImpl, ...extra }), calls: f.calls };
};

describe("CaptApiProvider", () => {
  it("reads a TikTok profile, follower pages and posts", async () => {
    const usage: CaptApiUsage[] = [];
    const { p, calls } = provider(
      "tiktok",
      {
        "/v1/tiktok/channel-details": ok({ displayName: "Dana", bio: " edits & shorts ", private: false }, { "x-captapi-credits": "1", "x-captapi-cache": "0" }),
        "/v1/tiktok/user-followings": ok({ followings: [{ username: "kofi", displayName: "Kofi", bio: "beats" }, { nope: 1 }], nextCursor: "c2", totalIsApproximate: true }),
        "/v1/tiktok/channel-posts": ok({ posts: [{ id: "v1", caption: " day 1 ", publishedAt: "2026-12-01T00:00:00Z" }, { caption: "no id" }], nextCursor: "" }),
      },
      { onUsage: (u) => usage.push(u) },
    );

    expect(await p.resolveProfile("@dana.edits")).toEqual({
      platform: "tiktok", externalId: "dana.edits", username: "dana.edits", fullName: "Dana", bio: "edits & shorts", externalUrl: null, isPrivate: false,
    });
    expect(calls[0].searchParams.get("url")).toBe("https://www.tiktok.com/@dana.edits");
    expect(calls[0].searchParams.get("cache")).toBe("true");
    expect(usage[0]).toEqual({ path: "/v1/tiktok/channel-details", credits: 1, cacheHit: false });

    const following = await p.getFollowingPage("dana.edits", null);
    expect(following).toMatchObject({ nextCursor: "c2", complete: false });
    expect(following.items.map((u) => [u.externalId, u.bio])).toEqual([["kofi", "beats"]]);

    await p.getFollowingPage("dana.edits", "c2");
    expect(calls.at(-1)?.searchParams.get("cursor")).toBe("c2");

    const posts = await p.getRecentPostsPage("dana.edits", null);
    expect(posts).toEqual({ items: [{ id: "v1", caption: "day 1", takenAt: "2026-12-01T00:00:00Z" }], nextCursor: null, complete: true });
  });

  it("maps each platform's profile fields onto one shape", async () => {
    const yt = provider("youtube", { "/v1/youtube/channel-details": ok({ username: "maker", displayName: "Maker", bio: "builds", links: [{ text: "site", url: "https://maker.dev" }] }) });
    expect(await yt.p.resolveProfile("https://www.youtube.com/@maker")).toMatchObject({ username: "maker", externalUrl: "https://maker.dev" });

    const li = provider("linkedin", { "/v1/linkedin/profile": ok({ username: "jane-doe", name: "Jane Doe", headline: "Founder at X", about: "I build tools" }) });
    expect((await li.p.resolveProfile("jane-doe")).bio).toBe("Founder at X\nI build tools");

    const gh = provider("github", { "/v1/github/user": ok({ login: "octo", name: "Octo", bio: null, blog: "https://octo.dev" }) });
    expect(await gh.p.resolveProfile("octo")).toMatchObject({ username: "octo", bio: null, externalUrl: "https://octo.dev" });
    expect(gh.calls[0].searchParams.get("username")).toBe("octo");
    expect(gh.calls[0].searchParams.has("url")).toBe(false);

    const th = provider("threads", { "/v1/threads/profile": ok({ username: "zed", isPrivate: true, bioLinks: [{ url: "https://linktr.ee/zed" }] }) });
    expect(await th.p.resolveProfile("zed")).toMatchObject({ isPrivate: true, externalUrl: "https://linktr.ee/zed" });

    const x = provider("x", { "/v1/twitter/user-tweets": ok({ tweets: [{ id: "t1", text: "shipping" }] }) });
    expect((await x.p.getRecentPostsPage("someone", null)).items).toEqual([{ id: "t1", caption: "shipping", takenAt: null }]);
  });

  it("says plainly when a platform has no follower lists or posts", async () => {
    const ig = provider("instagram", {});
    await expect(ig.p.getFollowersPage("cleo", null)).rejects.toMatchObject({ kind: "unavailable" });
    const li = provider("linkedin", {});
    await expect(li.p.getRecentPostsPage("jane-doe", null)).rejects.toMatchObject({ kind: "unavailable" });
    expect(ig.calls).toHaveLength(0);
    expect(li.calls).toHaveLength(0);
  });

  it("rejects bad handles before spending a credit", async () => {
    const { p, calls } = provider("tiktok", {});
    await expect(p.resolveProfile("not a handle!")).rejects.toMatchObject({ kind: "not_found" });
    expect(calls).toHaveLength(0);
  });

  it("maps HTTP errors, and never bills them", async () => {
    const cases: [number, unknown, string][] = [
      [401, { success: false, error: { code: "invalid_key" } }, "unauthorized"],
      [402, { success: false, error: { code: "insufficient_credits" } }, "unauthorized"],
      [404, { success: false, error: { code: "not_found" } }, "not_found"],
      [422, { success: false, error: { code: "login_wall" } }, "private"],
      [429, { success: false }, "rate_limited"],
      [502, { success: false, error: { code: "scrape_failed" } }, "unavailable"],
    ];
    for (const [status, body, kind] of cases) {
      const { p } = provider("x", { "/v1/twitter/profile": { status, body } });
      const err = await p.resolveProfile("someone").catch((e) => e);
      expect(err).toBeInstanceOf(ProviderError);
      expect(err).toMatchObject({ kind, billable: false });
    }
    const bad = provider("x", { "/v1/twitter/profile": { body: { success: true } } });
    await expect(bad.p.resolveProfile("someone")).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("can skip CaptAPI's cache, and is off without a key", async () => {
    const { p, calls } = provider("bluesky", { "/v1/bluesky/profile": ok({ handle: "a.bsky.social" }) }, { useCache: false });
    await p.resolveProfile("a.bsky.social");
    expect(calls[0].searchParams.has("cache")).toBe(false);
    expect(captApiFromEnv("tiktok", {})).toBeNull();
    expect(captApiFromEnv("tiktok", { CAPTAPI_KEY: "k" })?.platform).toBe("tiktok");
    expect(() => new CaptApiProvider({ apiKey: "", platform: "tiktok" })).toThrow(ProviderError);
  });

  it("stays out of the shared Instagram-only contract until it is widened", async () => {
    const tt = provider("tiktok", { "/v1/tiktok/channel-details": ok({ displayName: "Dana" }) });
    await expect(toContractProvider(tt.p).resolveProfile("dana.edits")).rejects.toMatchObject({ kind: "unavailable" });
    const ig = provider("instagram", { "/v1/instagram/channel-details": ok({ username: "cleo", bio: "jams" }) });
    expect(await toContractProvider(ig.p).resolveProfile("cleo")).toMatchObject({ id: "instagram:cleo", platform: "instagram", publicBio: "jams" });
  });
});
