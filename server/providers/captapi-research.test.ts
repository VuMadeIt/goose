import { describe, expect, it } from "vitest";
import { isLinktreeUrl, linktreeLinks, platformFromUrl } from "./captapi";
import { otherAccountsFromEnv, otherAccountsReader } from "./captapi-research";
import { summarizePage } from "@/server/discovery/swarm/link";

type Route = { status?: number; body: unknown; delayMs?: number };
function fake(routes: Record<string, Route | ((u: URL) => Route)>) {
  const calls: URL[] = [];
  const fetchImpl = (async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    calls.push(url);
    const r0 = routes[url.pathname];
    const r = typeof r0 === "function" ? r0(url) : r0;
    if (!r) return new Response(JSON.stringify({ success: false, error: { code: "not_found" } }), { status: 404 });
    if (r.delayMs) await new Promise((res) => setTimeout(res, r.delayMs));
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "x-captapi-credits": "1" } });
  }) as typeof fetch;
  return { fetchImpl, calls };
}
const ok = (data: unknown): Route => ({ body: { success: true, data } });

describe("platformFromUrl", () => {
  it("recognizes profile URLs and ignores site pages", () => {
    expect(platformFromUrl("https://www.tiktok.com/@dana.edits")).toEqual({ platform: "tiktok", handle: "dana.edits" });
    expect(platformFromUrl("youtube.com/@Maker")).toEqual({ platform: "youtube", handle: "Maker" });
    expect(platformFromUrl("https://twitter.com/someone")).toEqual({ platform: "x", handle: "someone" });
    expect(platformFromUrl("https://www.linkedin.com/in/jane-doe/")).toEqual({ platform: "linkedin", handle: "jane-doe" });
    expect(platformFromUrl("https://bsky.app/profile/a.bsky.social")).toEqual({ platform: "bluesky", handle: "a.bsky.social" });
    expect(platformFromUrl("https://github.com/octo")).toEqual({ platform: "github", handle: "octo" });
    expect(platformFromUrl("https://www.youtube.com/watch?v=abc")).toBeNull();
    expect(platformFromUrl("https://x.com/home")).toBeNull();
    expect(platformFromUrl("https://github.com/octo/repo")).toBeNull();
    expect(platformFromUrl("https://example.com/me")).toBeNull();
    expect(isLinktreeUrl("https://linktr.ee/dana")).toBe(true);
    expect(isLinktreeUrl("https://linktr.ee/dana/extra")).toBe(false);
  });
});

describe("linktreeLinks", () => {
  it("returns the listed accounts and links, never the email", async () => {
    const { fetchImpl } = fake({
      "/v1/linktree/page": ok({ email: "dana@example.com", socials: [{ url: "https://tiktok.com/@dana" }], socialAccounts: { youtube: "https://youtube.com/@dana" }, links: [{ url: "https://tiktok.com/@dana" }, { url: "https://shop.example" }] }),
    });
    const urls = await linktreeLinks("https://linktr.ee/dana", { apiKey: "k", fetchImpl });
    expect(urls).toEqual(["https://tiktok.com/@dana", "https://youtube.com/@dana", "https://shop.example"]);
    expect(JSON.stringify(urls)).not.toContain("@example.com");
  });
});

describe("otherAccountsReader", () => {
  it("follows the bio's own links (via Linktree), one account per platform, skipping Instagram and private accounts", async () => {
    const { fetchImpl, calls } = fake({
      "/v1/linktree/page": ok({ socials: [{ url: "https://instagram.com/dana" }, { url: "https://tiktok.com/@dana" }, { url: "https://tiktok.com/@dana_alt" }, { url: "https://x.com/dana" }, { url: "https://youtube.com/@dana" }] }),
      "/v1/tiktok/channel-details": ok({ username: "dana", bio: "edits" }),
      "/v1/tiktok/channel-posts": ok({ posts: [{ id: "1", caption: "split screen" }, { id: "2", caption: "" }] }),
      "/v1/twitter/profile": ok({ username: "dana", private: true }),
    });
    const read = otherAccountsReader({ apiKey: "k", fetchImpl, maxAccounts: 2, fetchPage: null });
    const out = await read({ bio: "film + edits", externalUrl: "https://linktr.ee/dana" });
    expect(out).toEqual([{ platform: "tiktok", handle: "dana", url: "https://www.tiktok.com/@dana", bio: "edits", captions: ["split screen"] }]);
    const paths = calls.map((c) => c.pathname);
    expect(paths).not.toContain("/v1/instagram/channel-details");
    expect(paths).not.toContain("/v1/youtube/channel-details"); // max 2 accounts: TikTok and X
    expect(paths).not.toContain("/v1/twitter/user-tweets"); // private: no posts read
  });

  it("finds profile URLs written in the bio, and gives up quietly at the deadline", async () => {
    const slow = fake({ "/v1/youtube/channel-details": { ...ok({ username: "maker", bio: "builds" }), delayMs: 200 } });
    const read = otherAccountsReader({ apiKey: "k", fetchImpl: slow.fetchImpl, timeoutMs: 50, fetchPage: null });
    expect(await read({ bio: "videos at youtube.com/@maker", externalUrl: null })).toEqual([]);
    expect(slow.calls[0].pathname).toBe("/v1/youtube/channel-details");

    const none = fake({});
    expect(await otherAccountsReader({ apiKey: "k", fetchImpl: none.fetchImpl, fetchPage: null })({ bio: null, externalUrl: "https://example.com" })).toEqual([]);
    expect(none.calls).toHaveLength(0);
  });

  it("reads a personal site's links to find their profiles", async () => {
    const { fetchImpl, calls } = fake({ "/v1/youtube/channel-details": ok({ username: "maker", bio: "builds robots" }), "/v1/youtube/channel-videos": ok({ videos: [{ url: "u1", title: "Robot arm v2" }] }) });
    const fetchPage = async (url: string) => summarizePage(url, '<a href="https://www.youtube.com/@maker">YouTube</a> <a href="https://shop.example/x">Shop</a> <a href="/about">About</a>', "text/html");
    const out = await otherAccountsReader({ apiKey: "k", fetchImpl, fetchPage })({ bio: null, externalUrl: "https://maker.dev" });
    expect(out).toEqual([{ platform: "youtube", handle: "maker", url: "https://www.youtube.com/@maker", bio: "builds robots", captions: ["Robot arm v2"] }]);
    expect(calls.map((c) => c.pathname)).toEqual(["/v1/youtube/channel-details", "/v1/youtube/channel-videos"]);
    expect(summarizePage("https://a.dev", '<a href="https://x.com/a">x</a><a href="http://insecure.dev">no</a>', "text/html").links).toEqual(["https://x.com/a"]);
  });

  it("is off unless both the key and GOOSE_CAPTAPI_RESEARCH=1 are set", () => {
    expect(otherAccountsFromEnv({ CAPTAPI_KEY: "k" })).toBeNull();
    expect(otherAccountsFromEnv({ GOOSE_CAPTAPI_RESEARCH: "1" })).toBeNull();
    expect(otherAccountsFromEnv({ CAPTAPI_KEY: "k", GOOSE_CAPTAPI_RESEARCH: "1" })).toBeTypeOf("function");
  });
});
